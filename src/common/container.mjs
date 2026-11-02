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
export function createContainer(parent = null) {
  if (parent !== null && (typeof parent !== 'object' || typeof parent.resolve !== 'function')) {
    throw new InvalidInputError('parent 必须为容器对象或 null', { parent });
  }
  const registry = new Map();
  const resolving = [];

  const container = {
    register(token, provider, options = {}) {
      assertToken(token);
      if (typeof options !== 'object' || options === null) {
        throw new InvalidInputError('options 必须为对象');
      }
      if (typeof provider === 'undefined') {
        throw new EmptyInputError('provider', { token });
      }
      if (options.override !== true && (registry.has(token) || parent?.has(token))) {
        throw new InvalidStateError(`依赖令牌重复注册：${token}`, { token });
      }
      const transient = options.transient === true;
      registry.set(token, {
        provider,
        factory: typeof provider === 'function',
        transient,
        instance: transient ? undefined : { initialized: false, value: undefined },
      });
      return container;
    },

    has(token) {
      assertToken(token);
      return registry.has(token) || Boolean(parent?.has(token));
    },

    resolve(token) {
      assertToken(token);
      if (resolving.includes(token)) {
        throw new CycleDetectedError([...resolving.slice(resolving.indexOf(token)), token]);
      }
      const entry = registry.get(token);
      if (entry) {
        if (!entry.transient && entry.instance.initialized) return entry.instance.value;
        if (!entry.factory) return entry.provider;
        resolving.push(token);
        try {
          const value = entry.provider(container);
          if (value === undefined) {
            throw new InvalidStateError(`依赖工厂返回 undefined：${token}`, { token });
          }
          if (!entry.transient) {
            entry.instance.value = value;
            entry.instance.initialized = true;
          }
          return value;
        } finally {
          resolving.pop();
        }
      }
      if (parent?.has(token)) return parent.resolve(token);
      throw new MissingDependencyError(`依赖令牌 ${token}`, { token });
    },

    resolveAll(...tokens) {
      return tokens.map((token) => container.resolve(token));
    },

    createScope() {
      return createContainer(container);
    },
  };

  return container;
}
