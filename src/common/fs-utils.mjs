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

/** 将相对路径解析到 root 内，拒绝任何越界路径 */
export function resolveWithin(root, relativePath = '') {
  assertNonEmptyString(root, 'root');
  if (typeof relativePath !== 'string') {
    throw new InvalidInputError('relativePath 必须为字符串', { relativePath });
  }
  const base = path.resolve(root);
  const target = path.resolve(base, relativePath);
  const rel = path.relative(base, target);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new PathEscapeError(relativePath, base);
  }
  return target;
}

export async function readTextFile(root, relativePath, encoding = 'utf8') {
  const target = resolveWithin(root, relativePath);
  try {
    const info = await stat(target);
    if (!info.isFile()) {
      throw new InvalidInputError(`目标不是文件：${relativePath}`);
    }
    return await readFile(target, encoding);
  } catch (error) {
    if (error instanceof UtadError) throw error;
    if (error?.code === 'ENOENT') throw new FileNotFoundError(relativePath);
    throw error;
  }
}

export async function writeTextFile(root, relativePath, content) {
  if (typeof content !== 'string') {
    throw new InvalidInputError('content 必须为字符串');
  }
  const target = resolveWithin(root, relativePath);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, content, 'utf8');
  return target;
}

/** 列举根目录下符合语料命名规范的 Markdown 文件（按文件名排序） */
