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
