/**
 * 受控文件系统工具：路径边界校验、语料与源码列举、文本读写。
 * 所有失败均抛出带上下文与恢复策略的 UtadError，不静默返回空集合。
 */

import { readFile, readdir, stat, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CORPUS_FILE_PATTERN,
  LIMITS,
  SOURCE_FILE_PATTERN,
  SOURCE_ROOT,
} from './constants.mjs';
import {
  DocumentTooLargeError,
  EmptyInputError,
  FieldTooLongError,
  FileNotFoundError,
  InvalidInputError,
  MissingDependencyError,
  PathEscapeError,
  UtadError,
} from './errors.mjs';

const CURRENT_FILE = fileURLToPath(import.meta.url);

/** 以当前模块位置推导项目根目录（src/common -> 上两级） */
export function getDefaultRoot() {
  return path.resolve(path.dirname(CURRENT_FILE), '..', '..');
}

function assertNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new EmptyInputError(label, { value });
  }
  if (value.length > LIMITS.maxPathLength) {
    throw new FieldTooLongError(label, value.length, LIMITS.maxPathLength);
  }
}

/** 将相对路径解析到 root 内，拒绝越界、空值与超长路径 */
export function resolveWithin(root, relativePath = '') {
  assertNonEmptyString(root, 'root');
  if (typeof relativePath !== 'string') {
    throw new InvalidInputError('relativePath 必须为字符串', { relativePath });
  }
  if (relativePath.length > LIMITS.maxPathLength) {
    throw new FieldTooLongError('relativePath', relativePath.length, LIMITS.maxPathLength);
  }
  if (relativePath.includes('\0')) {
    throw new InvalidInputError('relativePath 包含非法空字符', { relativePath });
  }
  const base = path.resolve(root);
  const target = path.resolve(base, relativePath);
  const rel = path.relative(base, target);
  if (rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
    throw new PathEscapeError(relativePath, base);
  }
  return target;
}

async function assertReadableFile(target, relativePath) {
  let info;
  try {
    info = await stat(target);
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') {
      throw new FileNotFoundError(relativePath);
    }
    throw error;
  }
  if (!info.isFile()) {
    throw new InvalidInputError(`目标不是文件：${relativePath}`, { target: relativePath });
  }
  if (info.size > LIMITS.maxDocumentBytes) {
    throw new DocumentTooLargeError(relativePath, info.size, LIMITS.maxDocumentBytes);
  }
  return info;
}

export async function readTextFile(root, relativePath, encoding = 'utf8') {
  const target = resolveWithin(root, relativePath);
  if (relativePath === '' || relativePath === '.') {
    throw new InvalidInputError('relativePath 必须指向文件', { relativePath });
  }
  await assertReadableFile(target, relativePath);
  try {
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
  if (relativePath === '' || relativePath === '.') {
    throw new InvalidInputError('relativePath 必须指向文件', { relativePath });
  }
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, content, 'utf8');
  return target;
}

/** 列举根目录下符合语料命名规范的 Markdown 文件（按文件名排序） */
export async function listCorpusFiles(root) {
  const dir = resolveWithin(root);
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') {
      throw new MissingDependencyError(`语料目录 ${dir}`, { root });
    }
    throw error;
  }
  const matched = entries
    .filter((entry) => entry.isFile() && CORPUS_FILE_PATTERN.test(entry.name))
    .map((entry) => entry.name)
    .sort();
  if (matched.length === 0) {
    throw new EmptyInputError('根目录语料文档', { root });
  }
  return matched;
}

/** 递归列举 src/ 下所有 .mjs 模块（相对路径，POSIX 分隔符） */
export async function listSourceFiles(root) {
  const srcDir = resolveWithin(root, SOURCE_ROOT);
  const collected = [];

  async function walk(dir) {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (error) {
      if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') {
        throw new MissingDependencyError(`源码目录 ${dir}`, { root });
      }
      throw error;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const absolute = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(absolute);
      } else if (entry.isFile() && SOURCE_FILE_PATTERN.test(entry.name)) {
        collected.push(path.relative(path.resolve(root), absolute).split(path.sep).join('/'));
      }
    }
  }

  await walk(srcDir);
  if (collected.length === 0) {
    throw new EmptyInputError(`源码模块（${SOURCE_ROOT}/**/*.mjs）`, { root });
  }
  return collected;
}

/** 读取根目录单篇语料文档；校验文件名边界与语料命名规范 */
export async function readDocument(root, fileName) {
  assertNonEmptyString(fileName, 'fileName');
  if (fileName.length > LIMITS.maxFileNameLength) {
    throw new FieldTooLongError('fileName', fileName.length, LIMITS.maxFileNameLength);
  }
  if (fileName.includes('/') || fileName.includes('\\') || fileName.includes('\0')) {
    throw new InvalidInputError('fileName 必须为根目录文件名', { fileName });
  }
  if (!CORPUS_FILE_PATTERN.test(fileName)) {
    throw new InvalidInputError(`fileName 不符合语料命名规范：${fileName}`, { fileName });
  }
  return readTextFile(root, fileName);
}
