/**
 * 外部调用适配层：收敛文件系统与文档读取的外部边界。
 * 所有适配对象实现统一契约，可由 DI 容器替换以适配其它存储或测试替身。
 */

import {
  listCorpusFiles,
  listSourceFiles,
  readDocument,
  readTextFile,
  writeTextFile,
} from '../common/fs-utils.mjs';
import { assertDocumentParsed, parseDocument } from '../core/document-parser.mjs';
import { InvalidInputError } from '../common/errors.mjs';

/**
 * 创建基于 node:fs/promises 的默认文件系统适配器。
 * 契约：{ listCorpusFiles, listSourceFiles, readTextFile, readDocument, writeTextFile }
 */
export function createFilesystemAdapter() {
  return {
    listCorpusFiles,
    listSourceFiles,
    readTextFile,
    readDocument,
    writeTextFile,
  };
}

/** 校验自定义适配器是否满足服务层所需的最小契约 */
export function assertFilesystemAdapter(adapter, label = 'filesystemAdapter') {
  if (!adapter || typeof adapter !== 'object') {
    throw new InvalidInputError(`${label} 必须为对象`, { label });
  }
  const required = ['listCorpusFiles', 'listSourceFiles', 'readTextFile', 'readDocument', 'writeTextFile'];
  for (const method of required) {
    if (typeof adapter[method] !== 'function') {
      throw new InvalidInputError(`${label} 缺少方法 ${method}`, { label, method });
    }
  }
  return adapter;
}

/**
 * 创建语料文档读取器适配器：统一“读取 + 解析 + 结果断言”的重复流程。
 * @param {{ readDocument: Function }} fsAdapter 文件系统适配器
 * @returns {(root: string, fileName: string, options?: object) => Promise<object>}
 */
export function createDocumentReaderAdapter(fsAdapter = createFilesystemAdapter()) {
  assertFilesystemAdapter(fsAdapter);
  return async function readParsedDocument(root, fileName, options = {}) {
    const text = await fsAdapter.readDocument(root, fileName);
    return assertDocumentParsed(parseDocument(text, fileName, options), 'readParsedDocument');
  };
}

/** 创建报告写入适配器，统一写入接口与返回路径语义 */
export function createReportWriterAdapter(fsAdapter = createFilesystemAdapter()) {
  assertFilesystemAdapter(fsAdapter);
  return function writeReport(root, target, content) {
    return fsAdapter.writeTextFile(root, target, content);
  };
}
