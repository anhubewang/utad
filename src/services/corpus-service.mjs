/**
 * 服务层：全量语料盘点复用流程。
 * 将“列举文件 -> 逐篇读取解析 -> 汇总统计”编排为可注入依赖的服务，
 * 核心层 inventoryCorpus 委托本服务，保持原有导出与返回结构不变。
 */

import { LIMITS, SERVICE_TOKENS } from '../common/constants.mjs';
import {
  EmptyInputError,
  FieldTooLongError,
  InvalidInputError,
  InvalidStateError,
} from '../common/errors.mjs';
import { validateInventoryOptions } from '../core/corpus-inventory.mjs';
import {
  createDocumentReaderAdapter,
  createFilesystemAdapter,
} from './external-adapters.mjs';

function topN(map, n, maxTop) {
  return [...map]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, Math.min(n, maxTop))
    .map(([name, count]) => ({ name, count }));
}

/**
 * 创建语料盘点服务。
 * @param {object} [deps] { corpusLoader?, documentReader?, options? }
 */
