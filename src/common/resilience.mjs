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

/**
 * 幂等保护：相同键并发调用复用同一个在途 Promise；完成后缓存结果/失败，
 * 避免部分失败后重复执行造成状态不一致。带 TTL 与容量上限防止内存无限增长。
 */
export function createIdempotencyGuard(options = {}) {
  const ttlMs = options.ttlMs ?? 60000;
  assertPositiveInt(ttlMs, 'ttlMs', 1, GOVERNANCE_LIMITS.maxTimeoutMs);
  const maxEntries = options.maxEntries ?? GOVERNANCE_LIMITS.maxIdempotencyEntries;
  assertPositiveInt(maxEntries, 'maxEntries', 1, GOVERNANCE_LIMITS.maxIdempotencyEntries);
  const now = options.now ?? (() => Date.now());
  if (typeof now !== 'function') throw new InvalidInputError('now 必须为函数');

  const entries = new Map();

  function prune() {
    const current = now();
    for (const [key, entry] of entries) {
      if (!entry.inFlight && current >= entry.expiresAt) entries.delete(key);
    }
    while (entries.size > maxEntries) {
      const oldest = entries.keys().next().value;
      entries.delete(oldest);
    }
  }

  return {
    /** 相同键携带不同参数时拒绝，避免静默复用错误结果 */
    async run(key, fingerprint, task) {
      if (typeof key !== 'string' || key.trim() === '') throw new InvalidInputError('幂等键不能为空');
      if (key.length > LIMITS.maxFieldLength) throw new InvalidInputError('幂等键过长');
      if (typeof task !== 'function') throw new InvalidInputError('task 必须为函数');
      const fp = typeof fingerprint === 'string' ? fingerprint : JSON.stringify(fingerprint ?? null);
      prune();
      const existing = entries.get(key);
      if (existing) {
        if (existing.inFlight) throw new ConflictError(`幂等键正在执行：${key}`, { key });
        if (existing.fingerprint !== fp) {
          throw new ConflictError(`幂等键参数冲突：${key}`, { key });
        }
        if (now() < existing.expiresAt) {
          if (existing.error) throw existing.error;
          return existing.value;
        }
        entries.delete(key);
      }
      const entry = { inFlight: true, fingerprint: fp, expiresAt: 0, value: undefined, error: null };
      entries.set(key, entry);
      try {
        entry.value = await task();
        entry.error = null;
        return entry.value;
      } catch (error) {
        entry.error = error;
        throw error;
      } finally {
        entry.inFlight = false;
        entry.expiresAt = now() + ttlMs;
        prune();
      }
    },

    size() {
      prune();
      return entries.size;
    },

    clear() {
      entries.clear();
    },
  };
}

/** 清理钩子注册表：按 LIFO 执行全部钩子，单个钩子失败不阻断其余钩子 */
export function createCleanupRegistry(options = {}) {
  const maxHooks = options.maxHooks ?? GOVERNANCE_LIMITS.maxCleanupHooks;
  assertPositiveInt(maxHooks, 'maxHooks', 1, GOVERNANCE_LIMITS.maxCleanupHooks);
  const hooks = [];
  let closed = false;

  return {
    add(name, hook) {
      if (typeof name !== 'string' || name.trim() === '') throw new InvalidInputError('钩子名称不能为空');
      if (typeof hook !== 'function') throw new InvalidInputError(`清理钩子必须为函数：${name}`);
      if (closed || hooks.length >= maxHooks) {
        throw new InvalidStateError(`无法注册清理钩子：${name}`, { name, closed, maxHooks });
      }
      hooks.push({ name, hook });
      return this;
    },

    /** 逆序执行所有钩子；聚合失败并以 CleanupFailedError 抛出（脱敏后） */
    async cleanup(operation = 'resource') {
      assertOperation(operation);
      const failures = [];
      while (hooks.length > 0) {
        const { name, hook } = hooks.pop();
        try {
          await hook();
        } catch (error) {
          failures.push({ hook: name, error: redactSensitive(error?.message ?? String(error)) });
        }
      }
      closed = true;
      if (failures.length > 0) throw new CleanupFailedError(operation, failures);
    },

    size() {
      return hooks.length;
    },
  };
}
