/**
 * 核心流程：全量语料盘点与源码分层/依赖/重复声明分析。
 * 只依赖 src/common 与同层 document-parser。
 */

import path from 'node:path';
import { LAYER_ALLOWED_DEPS, LAYER_ORDER, SOURCE_FILE_PATTERN } from '../common/constants.mjs';
import {
  CycleDetectedError,
  DuplicateDeclarationError,
  InvalidInputError,
  LayerViolationError,
} from '../common/errors.mjs';
import { listCorpusFiles, listSourceFiles, readDocument, readTextFile } from '../common/fs-utils.mjs';
import { parseDocument } from './document-parser.mjs';

/** 盘点根目录语料文档 */
export async function inventoryCorpus(root, options = {}) {
  if (typeof root !== 'string' || root.trim() === '') {
    throw new InvalidInputError('root 必须为非空字符串');
  }
  const files = await listCorpusFiles(root);
  const limit = options.limit;
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 0)) {
    throw new InvalidInputError('limit 必须为非负整数', { limit });
  }
  const selected = limit === undefined ? files : files.slice(0, limit);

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
    const doc = parseDocument(text, fileName, { strict: options.strict === true });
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

  const topN = (map, n = 10) => [...map]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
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
  const normalized = relativePath.replace(/\\/g, '/');
  const match = /^src\/(entry|core|common)\/[^/]+$/.exec(normalized);
  return match ? match[1] : null;
}
