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
