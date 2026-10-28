/**
 * 通用文本工具：归一化、指纹、章节与来源行识别。
 * 对空输入、超长行与非法日期返回 null 或抛出带上下文的 UtadError。
 */

import { createHash } from 'node:crypto';
import { LIMITS, MARKERS } from './constants.mjs';
import { EmptyInputError, FieldTooLongError, InvalidInputError } from './errors.mjs';

export function normalizeLineEndings(text) {
  if (typeof text !== 'string') {
    throw new InvalidInputError('text 必须为字符串', { type: typeof text });
  }
  return text.replace(/\r\n?/g, '\n');
}

export function normalizeWhitespace(text) {
  return normalizeLineEndings(text).replace(/\s+/g, ' ').trim();
}

export function sha256(text) {
  if (typeof text !== 'string') {
    throw new InvalidInputError('text 必须为字符串', { type: typeof text });
  }
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function assertLineWithinLimit(line, label = 'line') {
  if (typeof line !== 'string') {
    throw new InvalidInputError(`${label} 必须为字符串`, { type: typeof line });
  }
  if (line.length > LIMITS.maxLineLength) {
    throw new FieldTooLongError(label, line.length, LIMITS.maxLineLength);
  }
}

export function isSectionHeading(line) {
  assertLineWithinLimit(line);
  return MARKERS.section.test(line.trim());
}

export function isSourceLine(line) {
  assertLineWithinLimit(line);
  return line.trim().startsWith(MARKERS.sourcePrefix);
}

/** 从来源行提取 URL；空行、超长行或格式错误时返回 null */
export function extractSourceUrl(line) {
  if (typeof line !== 'string' || !isSourceLine(line)) return null;
  const raw = line.trim().slice(MARKERS.sourcePrefix.length).trim();
  if (!raw || raw.length > LIMITS.maxFieldLength) return null;
  try {
    const url = new URL(raw);
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function extractHost(url) {
  if (typeof url !== 'string' || url.length > LIMITS.maxFieldLength) return null;
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/** 解析 "更新时间：YYYY-MM-DD HH:mm"，校验真实日历日期与数值区间 */
export function parseUpdatedAt(line) {
  if (typeof line !== 'string') return null;
  const match = /^更新时间：\s*(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})\s*$/.exec(line.trim());
  if (!match) return null;
  const [, y, m, d, hh, mm] = match;
  const year = Number(y);
  const month = Number(m);
  const day = Number(d);
  const hour = Number(hh);
  const minute = Number(mm);
  if (year < 1970 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31
      || hour > 23 || minute > 59) {
    return null;
  }
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1
      || date.getUTCDate() !== day) {
    return null;
  }
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

export function splitLines(text) {
  return normalizeLineEndings(text).split('\n');
}

/** 校验非空文本并限制总长度与行数，供核心流程统一调用 */
export function assertTextWithinLimits(text, label = 'text', context = {}) {
  if (typeof text !== 'string' || text.trim() === '') {
    throw new EmptyInputError(label, context);
  }
  if (Buffer.byteLength(text, 'utf8') > LIMITS.maxDocumentBytes) {
    throw new FieldTooLongError(
      label,
      Buffer.byteLength(text, 'utf8'),
      LIMITS.maxDocumentBytes,
      { ...context, unit: 'bytes' },
    );
  }
  const lineCount = normalizeLineEndings(text).split('\n').length;
  if (lineCount > LIMITS.maxDocumentLines) {
    throw new FieldTooLongError(label, lineCount, LIMITS.maxDocumentLines, {
      ...context,
      unit: 'lines',
    });
  }
  return text;
}
