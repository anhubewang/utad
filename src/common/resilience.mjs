/**
 * 通用资源与异常路径治理原语：敏感信息脱敏、超时、有限重试、
 * 幂等保护与清理钩子注册。仅依赖同层 constants/errors，可被 services/core 复用。
 */

import { GOVERNANCE_LIMITS, LIMITS } from './constants.mjs';
import {
  CleanupFailedError,
  ConflictError,
  InvalidInputError,
  InvalidStateError,
  OperationTimeoutError,
  RetryExhaustedError,
  ValueOutOfRangeError,
} from './errors.mjs';

const DEFAULT_SENSITIVE_KEYS = Object.freeze([
  'authorization', 'cookie', 'set-cookie', 'password', 'passwd', 'secret',
  'token', 'accesstoken', 'refreshtoken', 'apikey', 'privatekey', 'credential',
]);

const REDACTED = '[REDACTED]';

function sensitiveKeySet(extraKeys = []) {
  const keys = new Set(DEFAULT_SENSITIVE_KEYS);
  for (const key of extraKeys) {
    if (typeof key === 'string') keys.add(key.toLowerCase());
  }
  return keys;
}

/** 递归脱敏对象/数组中的敏感字段与文本中的令牌、密钥串；不修改原始输入 */
export function redactSensitive(value, extraKeys = []) {
  const keys = sensitiveKeySet(extraKeys);
  const seen = new WeakSet();

  function walk(node, keyName = '') {
    if (typeof keyName === 'string' && keys.has(keyName.toLowerCase())) return REDACTED;
    if (typeof node === 'string') return redactString(node);
    if (node === null || typeof node !== 'object') return node;
    if (seen.has(node)) return '[CIRCULAR]';
    seen.add(node);
    if (Array.isArray(node)) return node.map((item) => walk(item));
    const out = {};
    for (const [key, item] of Object.entries(node)) out[key] = walk(item, key);
    return out;
  }

  return walk(value);
}

function redactString(text) {
  return text
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/-]+=*/gi, `$1${REDACTED}`)
    .replace(/\b(api[_-]?key|token|secret|password|passwd)\s*[:=]\s*[^\s&;"']+/gi, `$1=${REDACTED}`)
    .replace(/\b(ghp|gho|ghu|ghs|ghr|sk-[A-Za-z0-9])[A-Za-z0-9._-]{8,}\b/g, REDACTED);
}

function assertPositiveInt(value, label, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new ValueOutOfRangeError(label, value, min, max);
  }
}

function assertOperation(operation) {
  if (typeof operation !== 'string' || operation.trim() === '') {
    throw new InvalidInputError('operation 必须为非空字符串');
  }
  if (operation.length > LIMITS.maxFieldLength) {
    throw new InvalidInputError('operation 过长', { length: operation.length });
  }
}

function assertSignal(signal) {
  if (signal !== undefined && !(signal instanceof AbortSignal)) {
    throw new InvalidInputError('signal 必须为 AbortSignal');
  }
}

function abortError(signal) {
  return signal?.reason instanceof Error
    ? signal.reason
    : new OperationTimeoutError('aborted', 0, { reason: String(signal?.reason ?? 'aborted') });
}

/** 在 timeoutMs 内执行任务；超时或外部 signal 中止时抛 OperationTimeoutError */
export async function withTimeout(operation, task, options = {}) {
  assertOperation(operation);
  if (typeof task !== 'function') throw new InvalidInputError('task 必须为函数');
  const timeoutMs = options.timeoutMs ?? GOVERNANCE_LIMITS.defaultTimeoutMs;
  assertPositiveInt(timeoutMs, 'timeoutMs', 1, GOVERNANCE_LIMITS.maxTimeoutMs);
  assertSignal(options.signal);

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort(options.signal.reason);
  if (options.signal) {
    if (options.signal.aborted) throw abortError(options.signal);
    options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(() => task({ signal: controller.signal })),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller.abort(new OperationTimeoutError(operation, timeoutMs));
          reject(new OperationTimeoutError(operation, timeoutMs));
        }, timeoutMs);
      }),
    ]);
  } catch (error) {
    if (options.signal?.aborted) throw abortError(options.signal);
    if (controller.signal.aborted && error?.code !== 'OPERATION_TIMEOUT') {
      throw new OperationTimeoutError(operation, timeoutMs, { cause: redactSensitive(error?.message ?? String(error)) });
    }
    throw error;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onExternalAbort);
  }
}

/** 仅对可恢复的瞬态错误重试；上限到达后抛 RetryExhaustedError，错误详情脱敏 */
export async function runWithRetry(operation, task, options = {}) {
  assertOperation(operation);
  if (typeof task !== 'function') throw new InvalidInputError('task 必须为函数');
  const maxRetries = options.maxRetries ?? GOVERNANCE_LIMITS.defaultMaxRetries;
  assertPositiveInt(maxRetries, 'maxRetries', 0, GOVERNANCE_LIMITS.maxRetries);
  assertSignal(options.signal);
  const timeoutMs = options.timeoutMs ?? GOVERNANCE_LIMITS.defaultTimeoutMs;
  assertPositiveInt(timeoutMs, 'timeoutMs', 1, GOVERNANCE_LIMITS.maxTimeoutMs);
  const shouldRetry = options.shouldRetry ?? isTransientError;
  if (typeof shouldRetry !== 'function') throw new InvalidInputError('shouldRetry 必须为函数');
  const sleep = options.sleep ?? defaultSleep;
  if (typeof sleep !== 'function') throw new InvalidInputError('sleep 必须为函数');

  const attempts = maxRetries + 1;
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    if (options.signal?.aborted) throw abortError(options.signal);
    try {
      return await withTimeout(operation, (ctx) => task({ ...ctx, attempt }), {
        timeoutMs,
        signal: options.signal,
      });
    } catch (error) {
      lastError = error;
      if (attempt === attempts || !shouldRetry(error, attempt)) break;
      const delay = Math.min(
        GOVERNANCE_LIMITS.retryBaseDelayMs * 2 ** (attempt - 1),
        GOVERNANCE_LIMITS.retryMaxDelayMs,
      );
      await sleep(delay, attempt);
    }
  }
  throw new RetryExhaustedError(operation, attempts, redactSensitive(lastError));
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 默认瞬态错误判定：超时、重试耗尽与常见 I/O 临时故障 */
export function isTransientError(error) {
  if (['OPERATION_TIMEOUT', 'RETRY_EXHAUSTED'].includes(error?.code)) return true;
  return ['ETIMEDOUT', 'EAGAIN', 'ECONNRESET', 'EPIPE', 'EBUSY'].includes(error?.code);
}
