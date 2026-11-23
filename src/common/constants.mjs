/**
 * 项目唯一常量声明：路径、分层规则、文档标记与边界校验阈值。
 * 仅可被 src/core 与 src/entry 引用，禁止反向依赖。
 */

export const PROJECT_ROOT = 'utad';

export const LAYER_ORDER = Object.freeze(['entry', 'services', 'core', 'common']);

/** 异常路径与资源治理边界：超时、重试、并发、幂等与清理上限 */
export const GOVERNANCE_LIMITS = Object.freeze({
  defaultTimeoutMs: 15000,
  maxTimeoutMs: 120000,
  defaultMaxRetries: 2,
  maxRetries: 5,
  defaultConcurrency: 4,
  maxConcurrency: 16,
  retryBaseDelayMs: 20,
  retryMaxDelayMs: 1000,
  maxCleanupHooks: 128,
  maxIdempotencyEntries: 1024,
  maxPartialFailures: 1000,
});

export const LAYER_DESCRIPTIONS = Object.freeze({
  entry: '命令行与程序入口，负责参数校验与结果呈现',
  services: '服务层：复用流程编排、依赖注入与外部调用适配',
  core: '核心流程：文档解析、语料盘点、报告生成与结构分析',
  common: '通用工具：常量、错误类型、依赖容器、文件与文本处理',
});

/** 每一层允许依赖的层（同层依赖始终允许） */
export const LAYER_ALLOWED_DEPS = Object.freeze({
  entry: Object.freeze(['services', 'core', 'common']),
  services: Object.freeze(['core', 'common']),
  core: Object.freeze(['common']),
  common: Object.freeze([]),
});

/** 分层校验与目录列举使用的源码目录白名单 */
export const SOURCE_LAYERS = Object.freeze(['entry', 'services', 'core', 'common']);

/** 依赖注入令牌：服务层以令牌解耦具体实现，便于测试替换外部调用 */
export const SERVICE_TOKENS = Object.freeze({
  filesystem: 'filesystem',
  corpusLoader: 'corpusLoader',
  documentReader: 'documentReader',
  reportWriter: 'reportWriter',
  inventoryOptions: 'inventoryOptions',
  structureOptions: 'structureOptions',
});

export const SOURCE_ROOT = 'src';
export const DOCS_DIR = 'docs';
export const TEST_DIR = 'tests';
export const MODULE_MAP_PATH = 'docs/module-map.md';

export const CORPUS_FILE_PATTERN = /^[a-z]{5}-\d{5}\.md$/;
export const SOURCE_FILE_PATTERN = /\.mjs$/;

/** 核心流程输入边界上限，超限一律返回带上下文的错误（不截断、不静默忽略） */
export const LIMITS = Object.freeze({
  maxPathLength: 4096,
  maxFileNameLength: 128,
  maxDocumentBytes: 2 * 1024 * 1024,
  maxLineLength: 4096,
  maxTitleLength: 200,
  maxFieldLength: 512,
  maxItemTitleLength: 300,
  maxDocumentLines: 20000,
  maxItemsPerDocument: 10000,
  maxSectionCount: 500,
  maxInventoryLimit: 100000,
  maxReportCount: 500,
});

export const COMMANDS = Object.freeze(['inventory', 'map', 'check', 'help']);

export const COMMAND_OPTIONS = Object.freeze({
  inventory: Object.freeze(['--json', '--limit', '--root', '--strict']),
  map: Object.freeze(['--out', '--root', '--strict']),
  check: Object.freeze(['--root']),
  help: Object.freeze([]),
});

/** 每类错误的推荐恢复策略，随错误载荷一并返回给调用方 */
export const RECOVERY_STRATEGIES = Object.freeze({
  EMPTY_INPUT: '补充必填输入后重试；批量场景可跳过该条目并记录诊断。',
  FIELD_TOO_LONG: '缩短超长字段或拆分文档后重试；不得直接截断原始语料。',
  VALUE_OUT_OF_RANGE: '将数值调整到允许区间后重试。',
  INVALID_STATE: '检查输入顺序与结构完整性，修复非法状态后重试。',
  MISSING_DEPENDENCY: '确认依赖文件/目录存在且路径正确后重试。',
  DOCUMENT_TOO_LARGE: '缩小文档体积或使用 --limit 分批处理后重试。',
  PATH_ESCAPE: '使用项目根目录内的相对路径，或显式指定可信的 --root。',
  FILE_NOT_FOUND: '核对文件名与 --root 后重试。',
  PARSE_FAILED: '使用非 strict 模式收集诊断，或修复报告中标注的行号后重试。',
  OPERATION_TIMEOUT: '增大 timeoutMs（不超过上限）或缩小单次处理范围后重试。',
  RETRY_EXHAUSTED: '检查外部依赖可用性或放宽重试上限后重试；幂等键可安全复用。',
  CONFLICT: '等待当前写入完成后重试，或改用独立幂等键。',
  PARTIAL_FAILURE: '根据 errors 列表修复失败条目后，以相同幂等键重试可补全剩余条目。',
  CLEANUP_FAILED: '检查清理钩子与资源释放状态，手动关闭残留资源后重试。',
  LAYER_VIOLATION: '调整导入方向，保持 entry -> core -> common 单向依赖。',
  CYCLE_DETECTED: '移除循环依赖边后重试。',
  DUPLICATE_DECLARATION: '重命名重复的顶层导出符号后重试。',
  UNKNOWN_COMMAND: '运行 --help 查看支持的命令与参数。',
  INVALID_INPUT: '按照错误信息修正参数后重试。',
  RUNTIME_ERROR: '检查错误详情与输入环境，必要时以 --json 输出完整诊断。',
});

export const MARKERS = Object.freeze({
  updatedAt: '更新时间：',
  column: '栏目：',
  abstract: '摘要',
  body: '正文',
  digest: 'AI Builders Digest 今日热点快报',
  section: /^[一二三四五六七八九十]+、.+$/,
  sourcePrefix: '｜来源：',
});

export const EXIT_CODES = Object.freeze({
  ok: 0,
  usage: 2,
  runtime: 1,
});
