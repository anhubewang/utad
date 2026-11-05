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

/**
 * 创建统一编排服务，将盘点、结构分析与报告生成串联为一个可测试流程。
 * @param {object} [deps] { corpusService?, structureService?, reportWriter?, inventoryOptions? }
 */
export function createWorkflowService(deps = {}) {
  if (!deps || typeof deps !== 'object') {
    throw new InvalidInputError('deps 必须为对象');
  }
  const fs = createFilesystemAdapter();
  const corpusService = deps.corpusService ?? createCorpusInventoryService({
    corpusLoader: fs,
    documentReader: deps.documentReader,
  });
  const structureService = deps.structureService ?? createSourceStructureService();
  const reportWriter = deps.reportWriter ?? createReportWriterAdapter(fs);
  if (typeof reportWriter !== 'function') {
    throw new InvalidStateError('reportWriter 必须为函数', { service: 'createWorkflowService' });
  }

  return {
    async getInventory(root, options = {}) {
      const normalized = validateInventoryOptions(options);
      return corpusService.inventory(root, {
        ...(deps.inventoryOptions ?? {}),
        ...normalized,
      });
    },

    async getStructure(root, options = {}) {
      const normalized = { ...(deps.structureOptions ?? {}), ...options };
      return structureService.analyze(root, normalized);
    },

    getSummary(inventory) {
      return buildInventorySummary(inventory);
    },

    /** 生成并写入模块地图，返回写入路径与报告全文 */
    async writeModuleMap(root, options = {}) {
      const target = options.out ?? MODULE_MAP_PATH;
      const inventory = await this.getInventory(root, options);
      const structure = assertStructureAnalyzed(await this.getStructure(root), 'writeModuleMap');
      const content = buildModuleMap(inventory, structure);
      await reportWriter(root, target, content);
      return { target, content, inventory, structure };
    },
  };
}
