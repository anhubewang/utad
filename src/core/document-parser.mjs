/**
 * 核心流程：单篇语料文档解析。
 * 只依赖 src/common，不接触文件系统，便于纯函数测试。
 * 空输入、超长字段、越界数值与非法状态均返回带上下文的 ParseError/InvalidInputError。
 */

import { LIMITS, MARKERS } from '../common/constants.mjs';
import {
  EmptyInputError,
  FieldTooLongError,
  InvalidInputError,
  InvalidStateError,
  ParseError,
} from '../common/errors.mjs';
import {
  assertTextWithinLimits,
  extractHost,
  extractSourceUrl,
  isSectionHeading,
  isSourceLine,
  normalizeLineEndings,
  parseUpdatedAt,
  sha256,
  splitLines,
} from '../common/text-utils.mjs';

function parseColumnLine(line, lineNumber) {
  const text = line.trim();
  if (!text.startsWith(MARKERS.column)) return { column: null, topic: null };
  const rest = text.slice(MARKERS.column.length).trim();
  const topicIndex = rest.indexOf('主题：');
  const column = topicIndex === -1 ? rest : rest.slice(0, topicIndex).trim();
  const topic = topicIndex === -1 ? null : rest.slice(topicIndex + '主题：'.length).trim();
  if (column.length > LIMITS.maxFieldLength) {
    throw new FieldTooLongError('column', column.length, LIMITS.maxFieldLength, { lineNumber });
  }
  if (topic && topic.length > LIMITS.maxFieldLength) {
    throw new FieldTooLongError('topic', topic.length, LIMITS.maxFieldLength, { lineNumber });
  }
  return { column: column || null, topic: topic || null };
}

/** 从 GitHub 链接中提取 owner/repo，非法 URL 或非 GitHub 链接返回 null */
export function extractRepo(url) {
  if (typeof url !== 'string' || !url) return null;
  if (url.length > LIMITS.maxFieldLength) return null;
  const match = /^https?:\/\/github\.com\/([^/]+)\/([^/?#]+)/i.exec(url);
  if (!match) return null;
  return `${match[1]}/${match[2]}`;
}

/**
 * 解析单篇 Markdown 语料。
 * @param {string} text 文档全文
 * @param {string} fileName 文档文件名（用于诊断）
 * @param {{ strict?: boolean }} options strict=true 时结构异常直接抛 ParseError；
 *        strict=false 时将异常记入 diagnostics，不吞掉字段/状态类错误。
 */
export function parseDocument(text, fileName = '<memory>', options = {}) {
  if (typeof fileName !== 'string' || fileName.trim() === '') {
    throw new EmptyInputError('fileName');
  }
  if (fileName.length > LIMITS.maxFileNameLength) {
    throw new FieldTooLongError('fileName', fileName.length, LIMITS.maxFileNameLength);
  }
  if (typeof options !== 'object' || options === null) {
    throw new InvalidInputError('options 必须为对象');
  }
  const strict = options.strict !== false;
  if (typeof text !== 'string') {
    throw new ParseError(`文档内容必须为字符串：${fileName}`, { fileName, type: typeof text });
  }
  assertTextWithinLimits(text, 'text', { fileName });

  const normalized = normalizeLineEndings(text);
  const lines = splitLines(normalized);
  const diagnostics = [];

  const report = (code, message, lineNumber, ErrorType = ParseError) => {
    diagnostics.push({ code, message, lineNumber });
    if (strict) {
      throw new ErrorType(`${fileName}:${lineNumber} ${message}`, { fileName, lineNumber, code });
    }
  };

  const title = lines.find((line) => line.trim() !== '')?.trim() ?? '';
  if (!title) report('missing-title', '缺少文档标题', 1);
  if (title.length > LIMITS.maxTitleLength) {
    throw new FieldTooLongError('title', title.length, LIMITS.maxTitleLength, { fileName });
  }

  const updatedAtLineIndex = lines.findIndex((line) => line.trim().startsWith(MARKERS.updatedAt));
  const updatedAt = updatedAtLineIndex === -1 ? null : parseUpdatedAt(lines[updatedAtLineIndex]);
  if (updatedAtLineIndex !== -1 && !updatedAt) {
    report('invalid-updated-at', '更新时间格式无效或数值越界', updatedAtLineIndex + 1);
  }

  const columnLineIndex = lines.findIndex((line) => line.trim().startsWith(MARKERS.column));
  const { column, topic } = columnLineIndex === -1
    ? { column: null, topic: null }
    : parseColumnLine(lines[columnLineIndex], columnLineIndex + 1);

  const digestIndex = lines.findIndex((line) => line.trim() === MARKERS.digest);
  if (digestIndex === -1) {
    report('missing-digest', `缺少热点快报标记「${MARKERS.digest}」`, lines.length);
  }

  const headerLines = digestIndex === -1 ? lines : lines.slice(0, digestIndex);
  const abstract = extractBlock(headerLines, MARKERS.abstract);
  const body = extractParagraphs(headerLines, MARKERS.body);
  if (!abstract) report('missing-abstract', '缺少摘要内容', 1);
  if (body.length === 0) report('missing-body', '缺少正文内容', 1);
  if (abstract.length > LIMITS.maxFieldLength * 8) {
    throw new FieldTooLongError('abstract', abstract.length, LIMITS.maxFieldLength * 8, { fileName });
  }

  const templateHash = sha256(`${abstract}\n${body.join('\n')}`);

  const items = [];
  const sections = [];
  const invalidSources = [];
  let currentSection = null;
  let pendingTitle = null;
  let pendingLine = 0;

  const digestLines = digestIndex === -1 ? [] : lines.slice(digestIndex + 1);
  for (let i = 0; i < digestLines.length; i += 1) {
    const line = digestLines[i];
    const lineNumber = digestIndex + 2 + i;
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.length > LIMITS.maxLineLength) {
      throw new FieldTooLongError('digestLine', trimmed.length, LIMITS.maxLineLength, {
        fileName,
        lineNumber,
      });
    }

    if (isSectionHeading(trimmed)) {
      if (sections.length >= LIMITS.maxSectionCount) {
        throw new FieldTooLongError('sections', sections.length + 1, LIMITS.maxSectionCount, {
          fileName,
          lineNumber,
        });
      }
      if (pendingTitle) {
        report('missing-source', `热点条目「${pendingTitle}」缺少来源链接`, pendingLine);
        items.push({
          title: pendingTitle, section: currentSection, sourceUrl: null,
          sourceHost: null, repo: null, lineNumber: pendingLine,
        });
        pendingTitle = null;
      }
      currentSection = trimmed;
      sections.push({ heading: trimmed, itemCount: 0 });
      continue;
    }

    if (isSourceLine(trimmed)) {
      const url = extractSourceUrl(trimmed);
      if (!url) {
        invalidSources.push({ lineNumber, text: trimmed });
        report('invalid-source', `来源链接格式无效：${trimmed.slice(0, 80)}`, lineNumber);
        continue;
      }
      const item = {
        title: pendingTitle,
        section: currentSection,
        sourceUrl: url,
        sourceHost: extractHost(url),
        repo: extractRepo(url),
        lineNumber: pendingLine || lineNumber,
      };
      if (!item.title) {
        report('orphan-source', `来源链接缺少对应热点条目：${url}`, lineNumber);
      }
      if (items.length >= LIMITS.maxItemsPerDocument) {
        throw new FieldTooLongError('items', items.length + 1, LIMITS.maxItemsPerDocument, {
          fileName,
          lineNumber,
        });
      }
      items.push(item);
      if (currentSection) {
        const section = sections[sections.length - 1];
        if (section) section.itemCount += 1;
      }
      pendingTitle = null;
      continue;
    }

    if (trimmed.length > LIMITS.maxItemTitleLength) {
      throw new FieldTooLongError('itemTitle', trimmed.length, LIMITS.maxItemTitleLength, {
        fileName,
        lineNumber,
      });
    }
    if (pendingTitle) {
      report('missing-source', `热点条目「${pendingTitle}」缺少来源链接`, pendingLine);
      items.push({
        title: pendingTitle, section: currentSection, sourceUrl: null,
        sourceHost: null, repo: null, lineNumber: pendingLine,
      });
    }
    pendingTitle = trimmed;
    pendingLine = lineNumber;
  }

  if (pendingTitle) {
    report('missing-source', `热点条目「${pendingTitle}」缺少来源链接`, pendingLine);
    items.push({
      title: pendingTitle, section: currentSection, sourceUrl: null,
      sourceHost: null, repo: null, lineNumber: pendingLine,
    });
  }

  const sourceHosts = [...new Set(items.map((item) => item.sourceHost).filter(Boolean))].sort();
  const repos = [...new Set(items.map((item) => item.repo).filter(Boolean))].sort();

  return {
    fileName,
    title,
    updatedAt,
    column,
    topic,
    abstract,
    body,
    templateHash,
    sections,
    items,
    invalidSources,
    sourceHosts,
    repos,
    itemCount: items.length,
    sourceLineCount: items.filter((item) => item.sourceUrl).length,
    diagnostics,
  };
}

function findHeadingIndex(lines, heading) {
  return lines.findIndex((line) => line.trim() === heading);
}

function extractBlock(lines, heading) {
  const start = findHeadingIndex(lines, heading);
  if (start === -1) return '';
  const paragraphs = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (trimmed === MARKERS.body || trimmed === MARKERS.digest) break;
    if (trimmed.length > LIMITS.maxLineLength) {
      throw new FieldTooLongError('abstractLine', trimmed.length, LIMITS.maxLineLength);
    }
    if (trimmed) paragraphs.push(trimmed);
  }
  return paragraphs.join('\n');
}

function extractParagraphs(lines, heading) {
  const start = findHeadingIndex(lines, heading);
  if (start === -1) return [];
  const paragraphs = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (trimmed === MARKERS.digest) break;
    if (trimmed.length > LIMITS.maxLineLength) {
      throw new FieldTooLongError('bodyLine', trimmed.length, LIMITS.maxLineLength, {
        lineNumber: i + 1,
      });
    }
    if (trimmed) paragraphs.push(trimmed);
  }
  return paragraphs;
}

/** 校验解析结果对象是否完整，供报告构建与批量流程检测非法状态 */
export function assertDocumentParsed(doc, stage = 'parseDocument') {
  if (!doc || typeof doc !== 'object') {
    throw new InvalidStateError(`${stage}: 缺少解析结果对象`, { stage });
  }
  if (typeof doc.templateHash !== 'string' || !doc.templateHash) {
    throw new InvalidStateError(`${stage}: 解析结果缺少 templateHash`, { stage, fileName: doc.fileName });
  }
  if (!Array.isArray(doc.items) || !Array.isArray(doc.sections)) {
    throw new InvalidStateError(`${stage}: 解析结果缺少 items/sections 数组`, {
      stage,
      fileName: doc.fileName,
    });
  }
  return doc;
}
