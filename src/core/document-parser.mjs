/**
 * 核心流程：单篇语料文档解析。
 * 只依赖 src/common，不接触文件系统，便于纯函数测试。
 */

import { MARKERS } from '../common/constants.mjs';
import { InvalidInputError, ParseError } from '../common/errors.mjs';
import {
  extractHost,
  extractSourceUrl,
  isSectionHeading,
  isSourceLine,
  normalizeLineEndings,
  parseUpdatedAt,
  sha256,
  splitLines,
} from '../common/text-utils.mjs';

function parseColumnLine(line) {
  const text = line.trim();
  if (!text.startsWith(MARKERS.column)) return { column: null, topic: null };
  const rest = text.slice(MARKERS.column.length).trim();
  const topicIndex = rest.indexOf('主题：');
  if (topicIndex === -1) return { column: rest, topic: null };
  return {
    column: rest.slice(0, topicIndex).trim(),
    topic: rest.slice(topicIndex + '主题：'.length).trim(),
  };
}

/** 从 GitHub 链接中提取 owner/repo，非 GitHub 链接返回 null */
export function extractRepo(url) {
  if (!url) return null;
  const match = /^https?:\/\/github\.com\/([^/]+)\/([^/]+)/i.exec(url);
  if (!match) return null;
  return `${match[1]}/${match[2]}`;
}

/**
 * 解析单篇 Markdown 语料。
 * @param {string} text 文档全文
 * @param {string} fileName 文档文件名（用于诊断）
 * @param {{ strict?: boolean }} options strict=true 时结构异常直接抛 ParseError
 */
