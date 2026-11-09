/**
 * 统一错误类型、错误码与恢复策略，供入口层输出结构化诊断。
 * 所有核心流程错误均携带字段、阈值与恢复建议，避免静默失败。
 */

import { RECOVERY_STRATEGIES } from './constants.mjs';

export const ERROR_CODES = Object.freeze({
  invalidInput: 'INVALID_INPUT',
  emptyInput: 'EMPTY_INPUT',
  fieldTooLong: 'FIELD_TOO_LONG',
  valueOutOfRange: 'VALUE_OUT_OF_RANGE',
  invalidState: 'INVALID_STATE',
  missingDependency: 'MISSING_DEPENDENCY',
  documentTooLarge: 'DOCUMENT_TOO_LARGE',
  pathEscape: 'PATH_ESCAPE',
  fileNotFound: 'FILE_NOT_FOUND',
  parseFailed: 'PARSE_FAILED',
  operationTimeout: 'OPERATION_TIMEOUT',
  retryExhausted: 'RETRY_EXHAUSTED',
  conflict: 'CONFLICT',
  partialFailure: 'PARTIAL_FAILURE',
  cleanupFailed: 'CLEANUP_FAILED',
  layerViolation: 'LAYER_VIOLATION',
  cycleDetected: 'CYCLE_DETECTED',
  duplicateDeclaration: 'DUPLICATE_DECLARATION',
  unknownCommand: 'UNKNOWN_COMMAND',
  runtime: 'RUNTIME_ERROR',
});

export class UtadError extends Error {
  constructor(code, message, detail = null, recovery = null) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.detail = detail;
    this.recovery = recovery ?? RECOVERY_STRATEGIES[code] ?? null;
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      detail: this.detail,
      recovery: this.recovery,
    };
  }
}

export class InvalidInputError extends UtadError {
  constructor(message, detail = null) {
    super(ERROR_CODES.invalidInput, message, detail);
  }
}

export class EmptyInputError extends UtadError {
  constructor(field, context = {}) {
    super(ERROR_CODES.emptyInput, `${field} 不能为空`, { field, ...context });
  }
}

export class FieldTooLongError extends UtadError {
  constructor(field, actual, maxLength, context = {}) {
    super(
      ERROR_CODES.fieldTooLong,
      `${field} 长度 ${actual} 超过上限 ${maxLength}`,
      { field, actual, maxLength, ...context },
    );
  }
}

export class ValueOutOfRangeError extends UtadError {
  constructor(field, value, min, max, context = {}) {
    super(
      ERROR_CODES.valueOutOfRange,
      `${field} 取值 ${value} 超出允许区间 [${min}, ${max}]`,
      { field, value, min, max, ...context },
    );
  }
}

export class InvalidStateError extends UtadError {
  constructor(message, detail = null) {
    super(ERROR_CODES.invalidState, message, detail);
  }
}

export class MissingDependencyError extends UtadError {
  constructor(dependency, context = {}) {
    super(ERROR_CODES.missingDependency, `缺失依赖：${dependency}`, { dependency, ...context });
  }
}

export class DocumentTooLargeError extends UtadError {
  constructor(target, bytes, maxBytes) {
    super(
      ERROR_CODES.documentTooLarge,
      `文档体积 ${bytes} 字节超过上限 ${maxBytes} 字节：${target}`,
      { target, bytes, maxBytes },
    );
  }
}

export class PathEscapeError extends UtadError {
  constructor(target, root) {
    super(ERROR_CODES.pathEscape, `路径越界：${target} 不在 ${root} 内`, { target, root });
  }
}

export class FileNotFoundError extends UtadError {
  constructor(target) {
    super(ERROR_CODES.fileNotFound, `文件不存在：${target}`, { target });
  }
}

export class ParseError extends UtadError {
  constructor(message, detail = null) {
    super(ERROR_CODES.parseFailed, message, detail);
  }
}

export class OperationTimeoutError extends UtadError {
  constructor(operation, timeoutMs, context = {}) {
    super(ERROR_CODES.operationTimeout, `操作超时：${operation}（${timeoutMs} ms）`, {
      operation,
      timeoutMs,
      ...context,
    });
  }
}

export class RetryExhaustedError extends UtadError {
  constructor(operation, attempts, cause, context = {}) {
    super(ERROR_CODES.retryExhausted, `重试已达上限：${operation}（${attempts} 次尝试）`, {
      operation,
      attempts,
      cause: toErrorPayload(cause),
      ...context,
    });
  }
}

export class ConflictError extends UtadError {
  constructor(message, detail = null) {
    super(ERROR_CODES.conflict, message, detail);
  }
}

export class PartialFailureError extends UtadError {
  constructor(operation, succeeded, errors, context = {}) {
    super(
      ERROR_CODES.partialFailure,
      `部分失败：${operation}（成功 ${succeeded} 项，失败 ${errors.length} 项）`,
      { operation, succeeded, errors: errors.map(toErrorPayload), ...context },
    );
  }
}

export class CleanupFailedError extends UtadError {
  constructor(operation, errors, context = {}) {
    super(ERROR_CODES.cleanupFailed, `清理失败：${operation}（${errors.length} 个钩子异常）`, {
      operation,
      errors: errors.map(toErrorPayload),
      ...context,
    });
  }
}

export class LayerViolationError extends UtadError {
  constructor(message, detail = null) {
    super(ERROR_CODES.layerViolation, message, detail);
  }
}

export class CycleDetectedError extends UtadError {
  constructor(cycle) {
    super(ERROR_CODES.cycleDetected, `检测到循环引用：${cycle.join(' -> ')}`, { cycle });
  }
}

export class DuplicateDeclarationError extends UtadError {
  constructor(message, detail = null) {
    super(ERROR_CODES.duplicateDeclaration, message, detail);
  }
}

export class UnknownCommandError extends UtadError {
  constructor(command) {
    super(ERROR_CODES.unknownCommand, `未知命令：${command}`, { command });
  }
}

export function toErrorPayload(error) {
  if (error instanceof UtadError) return error.toJSON();
  return {
    name: error?.name ?? 'Error',
    code: ERROR_CODES.runtime,
    message: error instanceof Error ? error.message : String(error),
    detail: null,
    recovery: RECOVERY_STRATEGIES[ERROR_CODES.runtime],
  };
}
