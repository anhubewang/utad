/**
 * 项目唯一常量声明：路径、分层规则与文档标记。
 * 仅可被 src/core 与 src/entry 引用，禁止反向依赖。
 */

export const PROJECT_ROOT = 'utad';

export const LAYER_ORDER = Object.freeze(['entry', 'core', 'common']);

