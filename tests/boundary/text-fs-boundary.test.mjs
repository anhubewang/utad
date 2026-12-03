/**
 * 边界矩阵：通用文本与文件系统工具。
 * 表驱动覆盖空集合、空值、超长字段、越界数值、路径逃逸与非法日期。
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { LIMITS } from '../../src/common/constants.mjs';
import {
  EmptyInputError,
  FieldTooLongError,
  FileNotFoundError,
  InvalidInputError,
  MissingDependencyError,
  PathEscapeError,
} from '../../src/common/errors.mjs';
import {
  assertTextWithinLimits,
  extractHost,
  extractSourceUrl,
  isSectionHeading,
  isSourceLine,
  normalizeLineEndings,
  normalizeWhitespace,
  parseUpdatedAt,
  sha256,
  splitLines,
} from '../../src/common/text-utils.mjs';
import {
  listCorpusFiles,
  listSourceFiles,
  readDocument,
  readTextFile,
  resolveWithin,
  writeTextFile,
} from '../../src/common/fs-utils.mjs';
import { FIXTURE_CORPUS_NAME, makeDocument, withTempProject } from '../helpers/fixtures.mjs';
