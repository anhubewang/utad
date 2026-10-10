/**
 * 通用文本工具：归一化、指纹、章节与来源行识别。
 */

import { createHash } from 'node:crypto';
import { MARKERS } from './constants.mjs';
import { InvalidInputError } from './errors.mjs';

export function normalizeLineEndings(text) {
  if (typeof text !== 'string') {
    throw new InvalidInputError('text 必须为字符串');
  }
  return text.replace(/\r\n?/g, '\n');
}

export function normalizeWhitespace(text) {
  return normalizeLineEndings(text).replace(/\s+/g, ' ').trim();
}

export function sha256(text) {
  if (typeof text !== 'string') {
    throw new InvalidInputError('text 必须为字符串');
  }
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function isSectionHeading(line) {
  return MARKERS.section.test(line.trim());
}

export function isSourceLine(line) {
  return line.trim().startsWith(MARKERS.sourcePrefix);
}

/** 从来源行提取 URL；格式错误时返回 null */
export function extractSourceUrl(line) {
  if (!isSourceLine(line)) return null;
  const raw = line.trim().slice(MARKERS.sourcePrefix.length).trim();
  try {
    const url = new URL(raw);
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function extractHost(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}
