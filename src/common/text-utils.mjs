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
