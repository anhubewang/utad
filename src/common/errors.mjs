/**
 * 统一错误类型与错误码，供入口层输出结构化诊断。
 */

export const ERROR_CODES = Object.freeze({
  invalidInput: 'INVALID_INPUT',
  pathEscape: 'PATH_ESCAPE',
  fileNotFound: 'FILE_NOT_FOUND',
  parseFailed: 'PARSE_FAILED',
  layerViolation: 'LAYER_VIOLATION',
  cycleDetected: 'CYCLE_DETECTED',
  duplicateDeclaration: 'DUPLICATE_DECLARATION',
  unknownCommand: 'UNKNOWN_COMMAND',
  runtime: 'RUNTIME_ERROR',
});

