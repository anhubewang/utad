/**
 * 核心流程：全量语料盘点与源码分层/依赖/重复声明分析。
 * 只依赖 src/common 与同层 document-parser。
 */

import path from 'node:path';
import { LAYER_ALLOWED_DEPS, LAYER_ORDER, SOURCE_FILE_PATTERN } from '../common/constants.mjs';
import {
  CycleDetectedError,
  DuplicateDeclarationError,
  InvalidInputError,
  LayerViolationError,
} from '../common/errors.mjs';
import { listCorpusFiles, listSourceFiles, readDocument, readTextFile } from '../common/fs-utils.mjs';
import { parseDocument } from './document-parser.mjs';

/** 盘点根目录语料文档 */
