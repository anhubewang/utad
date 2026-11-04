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
export function createCorpusInventoryService(deps = {}) {
  if (!deps || typeof deps !== 'object') {
    throw new InvalidInputError('deps 必须为对象');
  }
  const defaultFs = createFilesystemAdapter();
  const loader = deps.corpusLoader ?? defaultFs;
  const reader = deps.documentReader ?? createDocumentReaderAdapter(defaultFs);
  if (typeof loader.listCorpusFiles !== 'function' || typeof reader !== 'function') {
    throw new InvalidStateError('语料盘点服务缺少 listCorpusFiles 或 documentReader 依赖', {
      service: 'createCorpusInventoryService',
    });
  }

  return {
    /**
     * 执行盘点；返回与 core.inventoryCorpus 完全一致的摘要结构。
     * @param {string} root 项目根目录
     * @param {object} [options] { limit?, strict?, topN? }
     */
    async inventory(root, options = {}) {
      if (typeof root !== 'string' || root.trim() === '') {
        throw new EmptyInputError('root');
      }
      const normalized = validateInventoryOptions(options);
      const files = await loader.listCorpusFiles(root);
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
        const doc = await reader(root, fileName, { strict: normalized.strict });
        if (!doc || typeof doc.templateHash !== 'string') {
          throw new InvalidStateError('语料盘点服务收到未解析的文档结果', { fileName });
        }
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
        if (doc.updatedAt) {
          updatedAtCounts.set(doc.updatedAt, (updatedAtCounts.get(doc.updatedAt) ?? 0) + 1);
        }
        for (const host of doc.sourceHosts) {
          hostCounts.set(host, (hostCounts.get(host) ?? 0) + 1);
        }
        for (const repo of doc.repos) {
          repoCounts.set(repo, (repoCounts.get(repo) ?? 0) + 1);
        }
        for (const section of doc.sections) {
          sectionCounts.set(section.heading, (sectionCounts.get(section.heading) ?? 0) + 1);
        }
        itemCount += doc.itemCount;
        sourceLineCount += doc.sourceLineCount;
        invalidSourceCount += doc.invalidSources.length;
      }

      const maxTop = normalized.topN ?? LIMITS.maxReportCount;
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
        updatedAtCounts: topN(updatedAtCounts, 20, maxTop),
        topSourceHosts: topN(hostCounts, 15, maxTop),
        topRepos: topN(repoCounts, 15, maxTop),
        sectionCounts: topN(sectionCounts, 50, maxTop),
        documents,
      };
    },
  };
}

/** 从 DI 容器解析盘点服务，避免调用方手工拼装依赖 */
export function resolveCorpusInventoryService(container) {
  if (!container || typeof container.resolve !== 'function') {
    throw new InvalidInputError('container 必须提供 resolve 方法');
  }
  return createCorpusInventoryService({
    corpusLoader: container.resolve(SERVICE_TOKENS.corpusLoader),
    documentReader: container.resolve(SERVICE_TOKENS.documentReader),
    options: container.resolve(SERVICE_TOKENS.inventoryOptions),
  });
}

/** 兼容入口：使用默认依赖执行盘点，便于迁移期直接替换调用 */
export async function runCorpusInventory(root, options = {}, container = null) {
  const service = container
    ? resolveCorpusInventoryService(container)
    : createCorpusInventoryService();
  return service.inventory(root, options);
}
