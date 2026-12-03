/**
 * 测试共享夹具：合成语料文档、源码映射与临时根目录，避免依赖真实 500 份语料。
 * 仅用于 tests/ 下，不参与 src/ 分层依赖校验。
 */

import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const FIXTURE_CORPUS_NAME = 'aaaaa-00001.md';

/** 构造结构合法的语料文档；可选参数用于注入边界/异常场景 */
export function makeDocument(options = {}) {
  const {
    title = '2026 中国国际数字贸易博览会：创新驱动数实融合',
    updatedAt = '2026-09-24 15:14',
    column = 'AI Builders Digest 主题：数字贸易赋能开放合作',
    abstract = '摘要内容：数字技术推动贸易高质量发展。',
    body = '正文内容：数字技术与实体经济深度融合。',
    itemTitle = 'AI 算力中心建设持续推进，高性能服务器采购需求稳步增长。',
    source = '｜来源：https://github.com/chdolanov/jzgl/blob/main/report.md',
    section = '一、国内时政',
    items = 1,
    digestHeader = 'AI Builders Digest 今日热点快报',
    extra = '',
  } = options;

  const lines = [
    title,
    '',
    `更新时间：${updatedAt}`,
    '',
    column,
    '',
    '摘要',
    '',
    abstract,
    '',
    '正文',
    '',
    body,
    '',
    digestHeader,
    '',
    section,
    '',
  ];
  for (let i = 0; i < items; i += 1) {
    lines.push(itemTitle, source, '');
  }
  if (extra) lines.push(extra, '');
  return `${lines.join('\n')}\n`;
}

export function makeInventoryResult(overrides = {}) {
  return {
    root: '/fixture',
    generatedAt: '2026-09-24 15:14',
    corpusFileCount: 1,
    analyzedFileCount: 1,
    itemCount: 2,
    sourceLineCount: 2,
    invalidSourceCount: 0,
    distinctTemplates: 1,
    templateHashes: ['abcdef0123456789'],
    updatedAtCounts: [{ name: '2026-09-24 15:14', count: 1 }],
    topSourceHosts: [{ name: 'github.com', count: 2 }],
    topRepos: [{ name: 'chdolanov/jzgl', count: 2 }],
    sectionCounts: [{ name: '一、国内时政', count: 1 }],
    documents: [{
      fileName: FIXTURE_CORPUS_NAME,
      title: '测试标题',
      updatedAt: '2026-09-24 15:14',
      topic: '主题',
      itemCount: 2,
      sourceLineCount: 2,
      sourceHosts: ['github.com'],
      repos: ['chdolanov/jzgl'],
      templateHash: 'abcdef0123456789',
      invalidSourceCount: 0,
      diagnostics: [],
    }],
    ...overrides,
  };
}

export function makeStructureResult(overrides = {}) {
  return {
    root: '/fixture',
    moduleCount: 2,
    layerOrder: ['entry', 'services', 'core', 'common'],
    modules: [
      { file: 'src/entry/cli.mjs', layer: 'entry', imports: ['../core/corpus-inventory.mjs'] },
      { file: 'src/core/corpus-inventory.mjs', layer: 'core', imports: ['../common/constants.mjs'] },
    ],
    violations: [],
    cycles: [],
    duplicateDeclarations: [],
    ok: true,
    ...overrides,
  };
}

/** 在临时目录创建隔离项目根，内容由 files 映射指定 */
export async function withTempProject(files = {}, fn) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'utad-test-'));
  try {
    for (const [rel, content] of Object.entries(files)) {
      const target = path.join(root, rel);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, content, 'utf8');
    }
    return await fn(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

export function fixtureRoot() {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
}
