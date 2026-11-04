/**
 * 服务层：报告生成与落盘复用流程。
 * 统一盘点与结构分析结果的校验、文档构建与写入适配，供 CLI 与程序化调用共用。
 */

import { MODULE_MAP_PATH } from '../common/constants.mjs';
import { InvalidInputError, InvalidStateError } from '../common/errors.mjs';
import {
  assertStructureAnalyzed,
  validateInventoryOptions,
} from '../core/corpus-inventory.mjs';
import {
  buildInventorySummary,
  buildModuleMap,
} from '../core/report-builder.mjs';
import { createCorpusInventoryService } from './corpus-service.mjs';
import { createReportWriterAdapter, createFilesystemAdapter } from './external-adapters.mjs';
import { createSourceStructureService } from './structure-service.mjs';
