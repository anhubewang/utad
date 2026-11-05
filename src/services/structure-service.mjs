/**
 * 服务层：源码结构分析复用流程。
 * 统一“列举源码 -> 读取模块 -> 委托核心分析 -> 断言结果”的流程与依赖注入。
 */

import { SERVICE_TOKENS } from '../common/constants.mjs';
import { InvalidInputError, MissingDependencyError } from '../common/errors.mjs';
import {
  analyzeSourceStructure,
  assertStructureAnalyzed,
} from '../core/corpus-inventory.mjs';
import { createFilesystemAdapter } from './external-adapters.mjs';
