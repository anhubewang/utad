/**
 * 受控文件系统工具：路径边界校验、语料与源码列举、文本读写。
 */

import { readFile, readdir, stat, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CORPUS_FILE_PATTERN, SOURCE_FILE_PATTERN } from './constants.mjs';
import { FileNotFoundError, InvalidInputError, PathEscapeError, UtadError } from './errors.mjs';

const CURRENT_FILE = fileURLToPath(import.meta.url);

/** 以当前模块位置推导项目根目录（src/common -> 上两级） */
export function getDefaultRoot() {
  return path.resolve(path.dirname(CURRENT_FILE), '..', '..');
}

function assertNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new InvalidInputError(`${label} 必须为非空字符串`, { value });
  }
}
