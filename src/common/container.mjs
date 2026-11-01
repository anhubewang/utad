/**
 * 通用依赖注入容器：以令牌解析外部依赖与可复用流程组件。
 * 仅依赖同层 constants/errors，供 services 层统一装配，不感知具体业务实现。
 */

import { LIMITS } from './constants.mjs';
import {
  CycleDetectedError,
  EmptyInputError,
  FieldTooLongError,
  InvalidInputError,
  InvalidStateError,
  MissingDependencyError,
} from './errors.mjs';

function assertToken(token) {
  if (typeof token !== 'string' || token.trim() === '') {
    throw new EmptyInputError('token');
  }
  if (token.length > LIMITS.maxFieldLength) {
    throw new FieldTooLongError('token', token.length, LIMITS.maxFieldLength);
  }
}
