/**
 * 边界矩阵：通用文本与文件系统工具。
 * 表驱动覆盖空集合、空值、超长字段、越界数值、路径逃逸与非法日期。
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { LIMITS } from '../../src/common/constants.mjs';
import {
  EmptyInputError,
  FieldTooLongError,
  FileNotFoundError,
  InvalidInputError,
  MissingDependencyError,
  PathEscapeError,
} from '../../src/common/errors.mjs';
import {
  assertTextWithinLimits,
  extractHost,
  extractSourceUrl,
  isSectionHeading,
  isSourceLine,
  normalizeLineEndings,
  normalizeWhitespace,
  parseUpdatedAt,
  sha256,
  splitLines,
} from '../../src/common/text-utils.mjs';
import {
  listCorpusFiles,
  listSourceFiles,
  readDocument,
  readTextFile,
  resolveWithin,
  writeTextFile,
} from '../../src/common/fs-utils.mjs';
import { FIXTURE_CORPUS_NAME, makeDocument, withTempProject } from '../helpers/fixtures.mjs';

describe('text-utils 边界矩阵', () => {
  const lineCases = [
    { input: '一、国内时政', heading: true, source: false },
    { input: '  十、附录  ', heading: true, source: false },
    { input: '一、', heading: false, source: false },
    { input: '', heading: false, source: false },
    { input: '｜来源：https://github.com/a/b', heading: false, source: true },
    { input: '｜来源：', heading: false, source: true },
    { input: '无关正文', heading: false, source: false },
  ];
  for (const { input, heading, source } of lineCases) {
    it(`行识别 ${JSON.stringify(input)}`, () => {
      assert.equal(isSectionHeading(input), heading);
      assert.equal(isSourceLine(input), source);
    });
  }

  const sourceUrlCases = [
    { input: '｜来源：https://github.com/owner/repo/blob/main/a.md?/x=1', expected: 'https://github.com/owner/repo/blob/main/a.md?/x=1' },
    { input: '｜来源：http://example.com', expected: 'http://example.com/' },
    { input: '｜来源：', expected: null },
    { input: '｜来源：not-a-url', expected: null },
    { input: '｜来源：ftp://example.com/a', expected: null },
    { input: '｜来源：javascript:alert(1)', expected: null },
    { input: '｜来源：https://', expected: null },
    { input: '普通文本', expected: null },
    { input: null, expected: null },
    { input: `｜来源：https://example.com/${'a'.repeat(LIMITS.maxFieldLength)}`, expected: null },
  ];
  for (const { input, expected } of sourceUrlCases) {
    it(`extractSourceUrl ${String(input).slice(0, 36)}`, () => {
      assert.equal(extractSourceUrl(input), expected);
    });
  }

  it('超长行与非法行类型抛 FieldTooLongError / InvalidInputError', () => {
    assert.throws(() => isSectionHeading('a'.repeat(LIMITS.maxLineLength + 1)), FieldTooLongError);
    assert.throws(() => isSourceLine(123), InvalidInputError);
    assert.throws(() => extractSourceUrl('｜来源：' + 'a'.repeat(LIMITS.maxLineLength + 1)), FieldTooLongError);
  });

  const hostCases = [
    { url: 'https://GitHub.COM/a/b', expected: 'github.com' },
    { url: 'http://EXAMPLE.org:8080/x', expected: 'example.org' },
    { url: 'ftp://example.org', expected: 'example.org' },
    { url: 'not-a-url', expected: null },
    { url: '', expected: null },
    { url: null, expected: null },
    { url: `https://${'a'.repeat(LIMITS.maxFieldLength)}.com`, expected: null },
  ];
  for (const { url, expected } of hostCases) {
    it(`extractHost ${String(url).slice(0, 36)}`, () => {
      assert.equal(extractHost(url), expected);
    });
  }

  const dateCases = [
    { line: '更新时间：2026-09-24 15:14', expected: '2026-09-24 15:14' },
    { line: '  更新时间：2026-02-29 00:00  ', expected: null },
    { line: '更新时间：2024-02-29 23:59', expected: '2024-02-29 23:59' },
    { line: '更新时间：2026-13-01 10:00', expected: null },
    { line: '更新时间：2026-09-24 24:00', expected: null },
    { line: '更新时间：1969-12-31 23:59', expected: null },
    { line: '更新时间：2101-01-01 00:00', expected: null },
    { line: '更新时间：2026-9-24 15:14', expected: null },
    { line: '更新时间：', expected: null },
    { line: null, expected: null },
  ];
  for (const { line, expected } of dateCases) {
    it(`parseUpdatedAt ${JSON.stringify(line)}`, () => {
      assert.equal(parseUpdatedAt(line), expected);
    });
  }

  it('归一化与指纹对等价输入稳定', () => {
    assert.equal(normalizeLineEndings('a\r\nb\rc'), 'a\nb\nc');
    assert.equal(normalizeWhitespace(' \r\n a\t b \n '), 'a b');
    assert.deepEqual(splitLines('a\r\nb'), ['a', 'b']);
    assert.equal(sha256('abc'), sha256('abc'));
    assert.notEqual(sha256('abc'), sha256('abd'));
    assert.throws(() => normalizeLineEndings(null), InvalidInputError);
    assert.throws(() => sha256(123), InvalidInputError);
    assert.throws(() => splitLines({}), InvalidInputError);
  });

  const limitsCases = [
    { text: '', error: EmptyInputError },
    { text: '   \n\t ', error: EmptyInputError },
    { text: null, error: EmptyInputError },
    { text: 'a'.repeat(LIMITS.maxDocumentBytes + 1), error: FieldTooLongError },
    { text: Array(LIMITS.maxDocumentLines + 2).join('\n'), error: FieldTooLongError },
  ];
  for (const { text, error } of limitsCases) {
    it(`assertTextWithinLimits 拒绝 ${error.name}`, () => {
      assert.throws(() => assertTextWithinLimits(text, 'text'), error);
    });
  }
});

describe('fs-utils 边界矩阵', () => {
  it('resolveWithin 处理空路径、越界、超长与空字符', async () => {
    await withTempProject({ [FIXTURE_CORPUS_NAME]: makeDocument() }, (root) => {
      assert.equal(resolveWithin(root, ''), root);
      assert.equal(resolveWithin(root, 'sub/../' + FIXTURE_CORPUS_NAME),
        resolveWithin(root, FIXTURE_CORPUS_NAME));
      assert.throws(() => resolveWithin(root, '../escape.md'), PathEscapeError);
      assert.throws(() => resolveWithin('', FIXTURE_CORPUS_NAME), EmptyInputError);
      assert.throws(() => resolveWithin(root, 'a'.repeat(LIMITS.maxPathLength + 1)), FieldTooLongError);
      assert.throws(() => resolveWithin(root, 'a\0b'), InvalidInputError);
      assert.throws(() => resolveWithin(root, 123), InvalidInputError);
    });
  });

  it('readTextFile / writeTextFile 拒绝目录、空路径与缺失文件', async () => {
    await withTempProject({ [FIXTURE_CORPUS_NAME]: makeDocument() }, async (root) => {
      assert.equal(typeof await readTextFile(root, FIXTURE_CORPUS_NAME), 'string');
      await assert.rejects(() => readTextFile(root, 'missing.md'), FileNotFoundError);
      await assert.rejects(() => readTextFile(root, '.'), InvalidInputError);
      await assert.rejects(() => readTextFile(root, ''), InvalidInputError);
      await assert.rejects(() => writeTextFile(root, 'nested/report.md', 42), InvalidInputError);
      await assert.rejects(() => writeTextFile(root, '../escape.md', 'x'), PathEscapeError);
      const target = await writeTextFile(root, 'nested/report.md', 'ok');
      assert.equal(await readTextFile(root, 'nested/report.md'), 'ok');
      assert.ok(target.endsWith('nested/report.md'));
    });
  });

  const fileNameCases = [
    { name: FIXTURE_CORPUS_NAME, error: null },
    { name: '', error: EmptyInputError },
    { name: 'a'.repeat(LIMITS.maxFileNameLength + 1), error: FieldTooLongError },
    { name: '../' + FIXTURE_CORPUS_NAME, error: InvalidInputError },
    { name: 'sub/' + FIXTURE_CORPUS_NAME, error: InvalidInputError },
    { name: 'README.md', error: InvalidInputError },
    { name: 'AAAAA-00001.md', error: InvalidInputError },
    { name: 'aaaaa-00001.md\0', error: InvalidInputError },
  ];
  for (const { name, error } of fileNameCases) {
    it(`readDocument 文件名边界 ${JSON.stringify(name.slice(0, 30))}`, async () => {
      await withTempProject({ [FIXTURE_CORPUS_NAME]: makeDocument() }, async (root) => {
        if (error) {
          await assert.rejects(() => readDocument(root, name), error);
        } else {
          assert.match(await readDocument(root, name), /2026/);
        }
      });
    });
  }

  it('空集合与缺失目录抛出 EmptyInputError / MissingDependencyError', async () => {
    await withTempProject({ 'README.md': 'no corpus' }, async (root) => {
      await assert.rejects(() => listCorpusFiles(root), EmptyInputError);
      await assert.rejects(() => listSourceFiles(root), MissingDependencyError);
    });
    await withTempProject({}, async (root) => {
      await assert.rejects(() => listCorpusFiles(root), EmptyInputError);
    });
  });

  it('列举语料与源码按名称排序并忽略非法文件', async () => {
    await withTempProject({
      'bbbbb-00002.md': makeDocument(),
      'aaaaa-00001.md': makeDocument(),
      'README.md': 'ignored',
      'src/common/z.mjs': 'export const z = 1;',
      'src/core/a.mjs': 'export const a = 1;',
      'src/common/ignore.txt': 'ignored',
    }, async (root) => {
      assert.deepEqual(await listCorpusFiles(root), ['aaaaa-00001.md', 'bbbbb-00002.md']);
      assert.deepEqual(await listSourceFiles(root), ['src/common/z.mjs', 'src/core/a.mjs']);
    });
  });
});
