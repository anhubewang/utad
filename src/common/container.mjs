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

/**
 * 创建轻量 DI 容器。
 * - register(token, valueOrFactory, options): 支持常量与工厂函数；默认单例，可设 transient。
 * - resolve(token): 缺失依赖抛 MissingDependencyError；循环解析抛 CycleDetectedError。
 * - createScope(parent?): 派生子容器，支持覆盖单个依赖且不污染父容器。
 */
