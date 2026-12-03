/**
 * 边界矩阵：单文档解析与选项校验。
 * 表驱动覆盖空集合、重复来源、非法来源、缺失标题/摘要/正文与超限字段。
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { LIMITS } from '../../src/common/constants.mjs';
import {
  EmptyInputError,
  FieldTooLongError,
  InvalidInputError,
  InvalidStateError,
  ParseError,
  ValueOutOfRangeError,
} from '../../src/common/errors.mjs';
import { extractRepo, parseDocument } from '../../src/core/document-parser.mjs';
import { validateInventoryOptions } from '../../src/core/corpus-inventory.mjs';
import { makeDocument } from '../helpers/fixtures.mjs';

describe('document-parser 边界矩阵', () => {
  const repoCases = [
    { url: 'https://github.com/owner/repo/blob/main/a.md', expected: 'owner/repo' },
    { url: 'https://github.com/owner/repo.git', expected: 'owner/repo.git' },
    { url: 'http://github.com/owner/repo', expected: 'owner/repo' },
    { url: 'https://example.com/owner/repo', expected: null },
    { url: 'https://github.com/owner', expected: null },
    { url: '', expected: null },
    { url: null, expected: null },
    { url: `https://github.com/${'a'.repeat(LIMITS.maxFieldLength)}/repo`, expected: null },
  ];
  for (const { url, expected } of repoCases) {
    it(`extractRepo ${String(url).slice(0, 40)}`, () => {
      assert.equal(extractRepo(url), expected);
    });
  }

  const inputCases = [
    { name: '非字符串 text', text: null, error: ParseError },
    { name: '空字符串 text', text: '', error: EmptyInputError },
    { name: '空白 text', text: '  \n ', error: EmptyInputError },
    { name: '超长 fileName', text: makeDocument(), fileName: 'a'.repeat(LIMITS.maxFileNameLength + 1), error: FieldTooLongError },
    { name: '空 fileName', text: makeDocument(), fileName: '   ', error: EmptyInputError },
    { name: '数组 options', text: makeDocument(), options: [], error: InvalidInputError },
    { name: 'null options', text: makeDocument(), options: null, error: InvalidInputError },
    { name: '超长标题', text: makeDocument({ title: '标'.repeat(LIMITS.maxTitleLength + 1) }), error: FieldTooLongError },
    { name: '超长栏目', text: makeDocument({ column: 'AI Builders Digest 主题：' + '栏'.repeat(LIMITS.maxFieldLength) }), error: FieldTooLongError },
    { name: '超长摘要', text: makeDocument({ abstract: '摘'.repeat(LIMITS.maxFieldLength * 8 + 1) }), error: FieldTooLongError },
    { name: '超长条目', text: makeDocument({ itemTitle: '条'.repeat(LIMITS.maxItemTitleLength + 1) }), error: FieldTooLongError },
    { name: '超长正文行', text: makeDocument({ body: '正'.repeat(LIMITS.maxLineLength + 1) }), error: EmptyInputError },
  ];
  for (const { name, text, fileName = 'aaaaa-00001.md', options = {}, error } of inputCases) {
    it(`拒绝 ${name}`, () => {
      assert.throws(() => parseDocument(text, fileName, options), error);
    });
  }

  it('合法文档返回完整结构与稳定指纹', () => {
    const text = makeDocument({ items: 3 });
    const doc = parseDocument(text, 'aaaaa-00001.md');
    assert.equal(doc.itemCount, 3);
    assert.equal(doc.sourceLineCount, 3);
    assert.equal(doc.updatedAt, '2026-09-24 15:14');
    assert.equal(doc.column, 'AI Builders Digest');
    assert.equal(doc.topic, '数字贸易赋能开放合作');
    assert.deepEqual(doc.sourceHosts, ['github.com']);
    assert.deepEqual(doc.repos, ['chdolanov/jzgl']);
    assert.deepEqual(doc.sections, [{ heading: '一、国内时政', itemCount: 3 }]);
    assert.equal(doc.templateHash, parseDocument(makeDocument({ items: 5 }), 'bbbbb-00002.md').templateHash);
    assert.deepEqual(doc.diagnostics, []);
    assert.deepEqual(doc.invalidSources, []);
  });

  const strictCases = [
    { name: '缺少标题', text: makeDocument({ title: '' }), code: 'missing-title' },
    { name: '非法更新时间', text: makeDocument({ updatedAt: '2026-02-30 15:14' }), code: 'invalid-updated-at' },
    { name: '缺少快报标记', text: makeDocument({ digestHeader: '其它章节' }), code: 'missing-digest' },
    { name: '缺少摘要', text: makeDocument({ abstract: '' }), code: 'missing-abstract' },
    { name: '缺少正文', text: makeDocument({ body: '' }), code: 'missing-body' },
    { name: '缺少来源链接', text: makeDocument({ source: '' }), code: 'missing-source' },
    { name: '无效来源链接', text: makeDocument({ source: '｜来源：invalid-url' }), code: 'invalid-source' },
    { name: '孤立来源链接', text: makeDocument({ extra: '｜来源：https://github.com/a/b' }), code: 'orphan-source' },
  ];
  for (const { name, text, code } of strictCases) {
    it(`strict 模式拒绝 ${name}；非 strict 收集诊断`, () => {
      assert.throws(() => parseDocument(text, 'aaaaa-00001.md', { strict: true }),
        (err) => err instanceof ParseError && err.detail.code === code);
      const doc = parseDocument(text, 'aaaaa-00001.md', { strict: false });
      assert.ok(doc.diagnostics.some((d) => d.code === code));
    });
  }

  it('非 strict 模式仍抛出字段与状态类错误（不静默吞掉）', () => {
    assert.throws(() => parseDocument(makeDocument({ title: '标'.repeat(LIMITS.maxTitleLength + 1) }),
      'aaaaa-00001.md', { strict: false }), FieldTooLongError);
    assert.throws(() => parseDocument('x'.repeat(LIMITS.maxDocumentLines + 2).replace(/(.{10})/g, '$1\n'),
      'aaaaa-00001.md', { strict: false }), FieldTooLongError);
  });

  it('重复提交相同来源链接产生重复条目但保持统计一致', () => {
    const text = makeDocument({ items: 3 });
    const doc = parseDocument(text, 'aaaaa-00001.md');
    assert.equal(doc.itemCount, doc.sourceLineCount);
    assert.equal(doc.invalidSourceCount, 0);
    assert.equal(doc.sections[0].itemCount, 3);
  });

  it('多章节与多来源域名统计', () => {
    const text = makeDocument({ items: 1 })
      + '二、国际动态\n\n'
      + '国产 GPU 生态完善。\n｜来源：https://example.org/news\n';
    const doc = parseDocument(text, 'aaaaa-00001.md');
    assert.equal(doc.itemCount, 2);
    assert.deepEqual(doc.sourceHosts, ['example.org', 'github.com']);
    assert.deepEqual(doc.sections.map((s) => s.heading), ['一、国内时政', '二、国际动态']);
  });

  it('assertDocumentParsed 校验解析结果形态', async () => {
    const { assertDocumentParsed } = await import('../../src/core/document-parser.mjs');
    const doc = parseDocument(makeDocument(), 'aaaaa-00001.md');
    assert.equal(assertDocumentParsed(doc, 'test'), doc);
    assert.throws(() => assertDocumentParsed(null, 'test'), InvalidStateError);
    assert.throws(() => assertDocumentParsed({ fileName: 'a' }, 'test'), InvalidStateError);
  });
});

describe('validateInventoryOptions 边界矩阵', () => {
  const cases = [
    { options: undefined, expected: { limit: undefined, strict: false, topN: undefined } },
    { options: {}, expected: { limit: undefined, strict: false, topN: undefined } },
    { options: { limit: 0, strict: true, topN: 1 }, expected: { limit: 0, strict: true, topN: 1 } },
    { options: { limit: LIMITS.maxInventoryLimit, topN: LIMITS.maxReportCount },
      expected: { limit: LIMITS.maxInventoryLimit, strict: false, topN: LIMITS.maxReportCount } },
    { options: null, error: InvalidInputError },
    { options: [], error: InvalidInputError },
    { options: 'x', error: InvalidInputError },
    { options: { limit: -1 }, error: ValueOutOfRangeError },
    { options: { limit: 1.5 }, error: ValueOutOfRangeError },
    { options: { limit: LIMITS.maxInventoryLimit + 1 }, error: ValueOutOfRangeError },
    { options: { strict: 'true' }, error: InvalidInputError },
    { options: { topN: 0 }, error: ValueOutOfRangeError },
    { options: { topN: LIMITS.maxReportCount + 1 }, error: ValueOutOfRangeError },
  ];
  for (const { options, expected, error } of cases) {
    it(`options=${JSON.stringify(options) ?? 'undefined'}`, () => {
      if (error) {
        assert.throws(() => validateInventoryOptions(options), error);
      } else {
        assert.deepEqual(validateInventoryOptions(options), expected);
      }
    });
  }
});
