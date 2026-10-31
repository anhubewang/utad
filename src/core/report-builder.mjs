/**
 * 核心流程：根据盘点与结构分析结果构建报告文档。
 * 校验必需字段、数组形态与数量上限，缺失依赖时抛带上下文的错误。
 */

import { LAYER_DESCRIPTIONS, LAYER_ORDER, LIMITS } from '../common/constants.mjs';
import {
  FieldTooLongError,
  InvalidStateError,
  MissingDependencyError,
} from '../common/errors.mjs';
import { assertStructureAnalyzed } from './corpus-inventory.mjs';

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

function assertInventoryResult(inventory, stage) {
  if (!inventory || typeof inventory !== 'object') {
    throw new MissingDependencyError(`${stage} 的 inventory 结果对象`, { stage });
  }
  if (!Array.isArray(inventory.documents)) {
    throw new InvalidStateError(`${stage}: inventory.documents 必须为数组`, { stage });
  }
  if (inventory.documents.length > LIMITS.maxReportCount) {
    throw new FieldTooLongError(
      'inventory.documents',
      inventory.documents.length,
      LIMITS.maxReportCount,
      { stage },
    );
  }
  for (const [index, doc] of inventory.documents.entries()) {
    if (!doc || typeof doc.fileName !== 'string' || typeof doc.templateHash !== 'string') {
      throw new InvalidStateError(`${stage}: 文档记录缺少 fileName/templateHash`, {
        stage,
        index,
      });
    }
  }
  for (const field of ['templateHashes', 'updatedAtCounts', 'topSourceHosts', 'topRepos', 'sectionCounts']) {
    if (!Array.isArray(inventory[field])) {
      throw new InvalidStateError(`${stage}: inventory.${field} 必须为数组`, { stage, field });
    }
  }
  return inventory;
}

/** 生成 docs/module-map.md 全文 */
export function buildModuleMap(inventory, structure) {
  assertInventoryResult(inventory, 'buildModuleMap');
  assertStructureAnalyzed(structure, 'buildModuleMap');
  if (structure.modules.length > LIMITS.maxReportCount) {
    throw new FieldTooLongError('structure.modules', structure.modules.length, LIMITS.maxReportCount);
  }
  for (const [index, module] of structure.modules.entries()) {
    if (!module || typeof module.file !== 'string' || !Array.isArray(module.imports)) {
      throw new InvalidStateError('buildModuleMap: 模块记录缺少 file/imports', { index });
    }
  }

  const layerRows = LAYER_ORDER.map((layer) => [
    `src/${layer}/`,
    layer,
    LAYER_DESCRIPTIONS[layer],
    structure.modules.filter((m) => m.layer === layer).length,
  ]);

  const moduleRows = structure.modules.map((m) => [
    `\`${m.file}\``,
    m.layer ?? '未分层',
    m.imports.length ? m.imports.map((dep) => `\`${dep}\``).join(', ') : '无',
  ]);

  const templateRows = inventory.templateHashes.map((hash, index) => [
    `模板 ${index + 1}`,
    hash.slice(0, 16),
  ]);

  const lines = [
    '# 模块地图与语料盘点',
    '',
    `语料更新时间：${inventory.generatedAt ?? '未标注'}（由 \`node src/entry/cli.mjs map\` 自动生成）`,
    '',
    '## 1. 分层架构',
    '',
    '依赖方向单向：`src/entry` → `src/core` → `src/common`。禁止反向依赖、跨层循环与重复导出声明。',
    '',
    table(['目录', '层级', '职责', '模块数'], layerRows),
    '',
    '## 2. 模块职责与依赖',
    '',
    table(['模块', '层级', '相对导入'], moduleRows),
    '',
    '## 3. 结构校验结果',
    '',
    `- 分层违规：${structure.violations.length}`,
    `- 循环引用：${structure.cycles.length}`,
    `- 重复导出声明：${structure.duplicateDeclarations.length}`,
    `- 校验状态：${structure.ok ? '通过' : '存在待修复项'}`,
    '',
    '## 4. 根目录语料盘点',
    '',
    `共发现 ${inventory.corpusFileCount} 份根目录语料文档，本次分析 ${inventory.analyzedFileCount} 份；`
      + `热点条目 ${inventory.itemCount} 条，有效来源链接 ${inventory.sourceLineCount} 条，`
      + `异常来源 ${inventory.invalidSourceCount} 条；不同专题正文模板 ${inventory.distinctTemplates} 种。`,
    '',
    '### 4.1 专题正文模板分组',
    '',
    table(['分组', 'SHA-256 前缀'], templateRows),
    '',
    '### 4.2 更新时间分布（Top 20）',
    '',
    countList(inventory.updatedAtCounts),
    '',
    '### 4.3 热点来源域名（Top 15）',
    '',
    countList(inventory.topSourceHosts),
    '',
    '### 4.4 来源仓库（Top 15）',
    '',
    countList(inventory.topRepos),
    '',
    '### 4.5 快报章节分布',
    '',
    countList(inventory.sectionCounts),
    '',
    '## 5. 根目录文件清单',
    '',
    '根目录仅保留原始语料 `*.md` 与本项目的 `README.md`、`CHANGELOG.md`；无可执行入口或重复声明的模块。',
    '',
    table(['文件', '更新时间', '热点条目', '来源链接', '模板哈希（前 16 位）'],
      inventory.documents.map((doc) => [
        doc.fileName,
        doc.updatedAt ?? '-',
        doc.itemCount,
        doc.sourceLineCount,
        doc.templateHash.slice(0, 16),
      ])),
    '',
  ];
  return lines.join('\n');
}

export function buildInventorySummary(inventory) {
  if (!inventory) throw new InvalidInputError('buildInventorySummary 需要 inventory 结果对象');
  return {
    corpusFileCount: inventory.corpusFileCount,
    analyzedFileCount: inventory.analyzedFileCount,
    itemCount: inventory.itemCount,
    sourceLineCount: inventory.sourceLineCount,
    invalidSourceCount: inventory.invalidSourceCount,
    distinctTemplates: inventory.distinctTemplates,
    topSourceHosts: inventory.topSourceHosts,
    topRepos: inventory.topRepos,
    updatedAtCounts: inventory.updatedAtCounts,
  };
}
