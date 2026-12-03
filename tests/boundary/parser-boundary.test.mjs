/**
 * 边界矩阵：单文档解析与选项校验。
 * 表驱动覆盖空集合、重复来源、非法来源、缺失标题/摘要/正文与超限字段。
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { LIMITS } from '../../src/common/constants.mjs';
import {
  EmptyInputError,
  FieldTooLongError,
  InvalidInputError,
  InvalidStateError,
  ParseError,
  ValueOutOfRangeError,
} from '../../src/common/errors.mjs';
import { extractRepo, parseDocument } from '../../src/core/document-parser.mjs';
import { validateInventoryOptions } from '../../src/core/corpus-inventory.mjs';
import { makeDocument } from '../helpers/fixtures.mjs';
