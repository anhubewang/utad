/**
 * 项目唯一常量声明：路径、分层规则与文档标记。
 * 仅可被 src/core 与 src/entry 引用，禁止反向依赖。
 */

export const PROJECT_ROOT = 'utad';

export const LAYER_ORDER = Object.freeze(['entry', 'core', 'common']);

export const LAYER_DESCRIPTIONS = Object.freeze({
  entry: '命令行与程序入口，负责参数校验与流程编排',
  core: '核心流程：文档解析、语料盘点、报告生成与结构分析',
  common: '通用工具：常量、错误类型、文件与文本处理',
});

/** 每一层允许依赖的层（同层依赖始终允许） */
export const LAYER_ALLOWED_DEPS = Object.freeze({
  entry: Object.freeze(['core', 'common']),
  core: Object.freeze(['common']),
  common: Object.freeze([]),
});

export const SOURCE_ROOT = 'src';
export const DOCS_DIR = 'docs';
export const TEST_DIR = 'test';
export const MODULE_MAP_PATH = 'docs/module-map.md';

export const CORPUS_FILE_PATTERN = /^[a-z]{5}-\d{5}\.md$/;
export const SOURCE_FILE_PATTERN = /\.mjs$/;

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
