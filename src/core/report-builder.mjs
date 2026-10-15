/**
 * 核心流程：根据盘点与结构分析结果构建报告文档。
 */

import { LAYER_DESCRIPTIONS, LAYER_ORDER } from '../common/constants.mjs';
import { InvalidInputError } from '../common/errors.mjs';

function table(headers, rows) {
  const escape = (value) => String(value ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  const head = `| ${headers.map(escape).join(' | ')} |`;
  const divider = `| ${headers.map(() => '---').join(' | ')} |`;
  const body = rows.map((row) => `| ${row.map(escape).join(' | ')} |`);
  return [head, divider, ...body].join('\n');
}

function countList(items, fallback = '暂无') {
  if (!items || items.length === 0) return fallback;
  return table(['名称', '数量'], items.map(({ name, count }) => [name, count]));
}

/** 生成 docs/module-map.md 全文 */
