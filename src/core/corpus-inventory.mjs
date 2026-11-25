/**
 * 核心流程：全量语料盘点与源码分层/依赖/重复声明分析。
 * 只依赖 src/common 与同层 document-parser。
 * 边界校验覆盖空输入、超长字段、越界数值、非法状态与缺失依赖。
 */

import path from 'node:path';
import {
  LAYER_ALLOWED_DEPS,
  LAYER_ORDER,
  LIMITS,
  SOURCE_FILE_PATTERN,
  SOURCE_LAYERS,
} from '../common/constants.mjs';
import {
  CycleDetectedError,
  DuplicateDeclarationError,
  EmptyInputError,
  FieldTooLongError,
  InvalidInputError,
  InvalidStateError,
  LayerViolationError,
  ValueOutOfRangeError,
} from '../common/errors.mjs';
import { listCorpusFiles, listSourceFiles, readDocument, readTextFile } from '../common/fs-utils.mjs';
import { assertDocumentParsed, parseDocument } from './document-parser.mjs';

/** 校验盘点选项：limit 越界、strict 类型与选项对象缺失均报错 */
export function validateInventoryOptions(options = {}) {
  if (typeof options !== 'object' || options === null || Array.isArray(options)) {
    throw new InvalidInputError('options 必须为对象');
  }
  const { limit, strict, topN } = options;
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 0 || limit > LIMITS.maxInventoryLimit)) {
    throw new ValueOutOfRangeError('limit', limit, 0, LIMITS.maxInventoryLimit);
  }
  if (strict !== undefined && typeof strict !== 'boolean') {
    throw new InvalidInputError('strict 必须为布尔值', { strict });
  }
  if (topN !== undefined && (!Number.isInteger(topN) || topN < 1 || topN > LIMITS.maxReportCount)) {
    throw new ValueOutOfRangeError('topN', topN, 1, LIMITS.maxReportCount);
  }
  return { limit, strict: strict === true, topN };
}

/** 盘点根目录语料文档 */
export async function inventoryCorpus(root, options = {}) {
  if (typeof root !== 'string' || root.trim() === '') {
    throw new EmptyInputError('root');
  }
  const normalized = validateInventoryOptions(options);
  const files = await listCorpusFiles(root);
  if (normalized.limit === 0) {
    throw new EmptyInputError('盘点范围（limit=0）', { root, corpusFileCount: files.length });
  }
  if (files.length > LIMITS.maxInventoryLimit) {
    throw new FieldTooLongError('corpusFiles', files.length, LIMITS.maxInventoryLimit, { root });
  }
  const selected = normalized.limit === undefined ? files : files.slice(0, normalized.limit);

  const documents = [];
  const templateGroups = new Map();
  const hostCounts = new Map();
  const repoCounts = new Map();
  const sectionCounts = new Map();
  const updatedAtCounts = new Map();
  let itemCount = 0;
  let sourceLineCount = 0;
  let invalidSourceCount = 0;

  for (const fileName of selected) {
    const text = await readDocument(root, fileName);
    const doc = assertDocumentParsed(
      parseDocument(text, fileName, { strict: normalized.strict }),
      'inventoryCorpus',
    );
    documents.push({
      fileName,
      title: doc.title,
      updatedAt: doc.updatedAt,
      topic: doc.topic,
      itemCount: doc.itemCount,
      sourceLineCount: doc.sourceLineCount,
      sourceHosts: doc.sourceHosts,
      repos: doc.repos,
      templateHash: doc.templateHash,
      invalidSourceCount: doc.invalidSources.length,
      diagnostics: doc.diagnostics,
    });

    if (!templateGroups.has(doc.templateHash)) templateGroups.set(doc.templateHash, []);
    templateGroups.get(doc.templateHash).push(fileName);
    if (doc.updatedAt) updatedAtCounts.set(doc.updatedAt, (updatedAtCounts.get(doc.updatedAt) ?? 0) + 1);
    for (const host of doc.sourceHosts) hostCounts.set(host, (hostCounts.get(host) ?? 0) + 1);
    for (const repo of doc.repos) repoCounts.set(repo, (repoCounts.get(repo) ?? 0) + 1);
    for (const section of doc.sections) {
      sectionCounts.set(section.heading, (sectionCounts.get(section.heading) ?? 0) + 1);
    }
    itemCount += doc.itemCount;
    sourceLineCount += doc.sourceLineCount;
    invalidSourceCount += doc.invalidSources.length;
  }

  const maxTop = normalized.topN ?? LIMITS.maxReportCount;
  const topN = (map, n = 10) => [...map]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, Math.min(n, maxTop))
    .map(([name, count]) => ({ name, count }));

  return {
    root,
    generatedAt: [...updatedAtCounts.keys()].sort().pop() ?? null,
    corpusFileCount: files.length,
    analyzedFileCount: selected.length,
    itemCount,
    sourceLineCount,
    invalidSourceCount,
    distinctTemplates: templateGroups.size,
    templateHashes: [...templateGroups.keys()].sort(),
    updatedAtCounts: topN(updatedAtCounts, 20),
    topSourceHosts: topN(hostCounts, 15),
    topRepos: topN(repoCounts, 15),
    sectionCounts: topN(sectionCounts, 50),
    documents,
  };
}

export function getLayerOf(relativePath) {
  if (typeof relativePath !== 'string') {
    throw new InvalidInputError('relativePath 必须为字符串', { relativePath });
  }
  const normalized = relativePath.replace(/\\/g, '/');
  const match = /^src\/([^/]+)\/[^/]+$/.exec(normalized);
  return match && SOURCE_LAYERS.includes(match[1]) ? match[1] : null;
}

/** 提取 ESM import 语句中的相对模块路径 */
export function extractImports(source) {
  if (typeof source !== 'string') {
    throw new InvalidInputError('source 必须为字符串', { type: typeof source });
  }
  if (source.length > LIMITS.maxDocumentBytes) {
    throw new FieldTooLongError('source', source.length, LIMITS.maxDocumentBytes);
  }
  const pattern = /(?:^|\n)\s*import\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  const imports = [];
  for (const match of source.matchAll(pattern)) {
    const specifier = match[1];
    if (specifier.startsWith('.')) imports.push(specifier);
  }
  return imports;
}

/** 提取顶层导出声明名，用于检测重复声明 */
export function extractExportNames(source) {
  if (typeof source !== 'string') {
    throw new InvalidInputError('source 必须为字符串', { type: typeof source });
  }
  const names = new Set();
  const declarationPattern = /^export\s+(?:async\s+)?(?:function|class|const|let|var)\s+([A-Za-z_$][\w$]*)/gm;
  for (const match of source.matchAll(declarationPattern)) names.add(match[1]);
  const listPattern = /^export\s*\{([^}]+)\}/gm;
  for (const match of source.matchAll(listPattern)) {
    for (const part of match[1].split(',')) {
      const cleaned = part.trim().split(/\s+as\s+/)[0].trim();
      if (cleaned) names.add(cleaned);
    }
  }
  return [...names].sort();
}

/**
 * 分析 src/ 的分层依赖、循环引用与重复导出声明。
 * @param {string} root 项目根目录
 * @param {{ throwOnViolation?: boolean }} options 默认只收集诊断，不抛出
 */
export async function analyzeSourceStructure(root, options = {}) {
  if (typeof root !== 'string' || root.trim() === '') {
    throw new EmptyInputError('root');
  }
  if (typeof options !== 'object' || options === null || Array.isArray(options)) {
    throw new InvalidInputError('options 必须为对象');
  }
  if (options.throwOnViolation !== undefined && typeof options.throwOnViolation !== 'boolean') {
    throw new InvalidInputError('throwOnViolation 必须为布尔值', { throwOnViolation: options.throwOnViolation });
  }
  const files = await listSourceFiles(root);
  const sources = new Map();
  if (options.sources instanceof Map) {
    for (const file of files) {
      const source = options.sources.get(file);
      if (typeof source !== 'string') {
        throw new InvalidStateError(`注入的源码内容缺失或非法：${file}`, { file });
      }
      sources.set(file, source);
    }
  } else {
    for (const file of files) {
      sources.set(file, await readTextFile(root, file));
    }
  }

  const edges = new Map();
  const violations = [];
  const declarations = new Map();
  const duplicates = [];

  for (const file of files) {
    const layer = getLayerOf(file);
    if (!layer) {
      violations.push({ from: file, to: null, reason: '文件未归入 entry/core/common 分层' });
    }
    const source = sources.get(file);
    const imports = extractImports(source);
    edges.set(file, []);

    for (const specifier of imports) {
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), specifier));
      if (!SOURCE_FILE_PATTERN.test(target)) {
        violations.push({ from: file, to: specifier, reason: '仅允许导入 .mjs 模块' });
        continue;
      }
      if (!sources.has(target)) {
        violations.push({ from: file, to: target, reason: '导入目标不存在' });
        continue;
      }
      edges.get(file).push(target);
      const targetLayer = getLayerOf(target);
      const allowed = LAYER_ALLOWED_DEPS[layer] ?? [];
      if (layer && targetLayer !== layer && !allowed.includes(targetLayer)) {
        violations.push({
          from: file,
          to: target,
          reason: `分层依赖违规：${layer} 不得依赖 ${targetLayer ?? '未分层模块'}`,
        });
      }
    }

    for (const name of extractExportNames(source)) {
      if (!declarations.has(name)) declarations.set(name, []);
      declarations.get(name).push(file);
    }
  }

  for (const [name, owners] of declarations) {
    if (owners.length > 1) {
      duplicates.push({ name, files: owners.sort() });
    }
  }

  const cycles = findCycles(edges);
  const result = {
    root,
    moduleCount: files.length,
    layerOrder: LAYER_ORDER,
    modules: files.map((file) => ({ file, layer: getLayerOf(file), imports: edges.get(file) ?? [] })),
    violations,
    cycles,
    duplicateDeclarations: duplicates,
    ok: violations.length === 0 && cycles.length === 0 && duplicates.length === 0,
  };

  if (options.throwOnViolation) {
    if (violations.length > 0) {
      const first = violations[0];
      throw new LayerViolationError(`${first.from} -> ${first.to}: ${first.reason}`, first);
    }
    if (cycles.length > 0) throw new CycleDetectedError(cycles[0]);
    if (duplicates.length > 0) {
      throw new DuplicateDeclarationError(
        `重复导出声明：${duplicates[0].name}（${duplicates[0].files.join(', ')}）`,
        duplicates[0],
      );
    }
  }
  return result;
}

/** 断言结构分析结果已就绪，避免对 undefined 结果构建报告 */
export function assertStructureAnalyzed(structure, stage = 'analyzeSourceStructure') {
  if (!structure || typeof structure !== 'object') {
    throw new InvalidStateError(`${stage}: 缺少结构分析结果`, { stage });
  }
  if (!Array.isArray(structure.modules)
      || !Array.isArray(structure.violations)
      || !Array.isArray(structure.cycles)
      || !Array.isArray(structure.duplicateDeclarations)) {
    throw new InvalidStateError(`${stage}: 结构分析结果字段不完整`, { stage });
  }
  return structure;
}

/** 使用 DFS 检测有向图中的唯一简单环 */
function findCycles(edges) {
  const state = new Map();
  const stack = [];
  const cycles = [];
  const seen = new Set();

  function visit(node) {
    state.set(node, 1);
    stack.push(node);
    for (const next of edges.get(node) ?? []) {
      if (state.get(next) === 1) {
        const start = stack.indexOf(next);
        const cycle = [...stack.slice(start), next];
        const key = [...cycle.slice(0, -1)].sort().join('|');
        if (!seen.has(key)) {
          seen.add(key);
          cycles.push(cycle);
        }
      } else if (!state.get(next)) {
        visit(next);
      }
    }
    stack.pop();
    state.set(node, 2);
  }

  for (const node of edges.keys()) {
    if (!state.get(node)) visit(node);
  }
  return cycles;
}
