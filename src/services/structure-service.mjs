/**
 * 服务层：源码结构分析复用流程。
 * 统一“列举源码 -> 读取模块 -> 委托核心分析 -> 断言结果”的流程与依赖注入。
 */

import { SERVICE_TOKENS } from '../common/constants.mjs';
import { InvalidInputError, MissingDependencyError } from '../common/errors.mjs';
import {
  analyzeSourceStructure,
  assertStructureAnalyzed,
} from '../core/corpus-inventory.mjs';
import { createFilesystemAdapter } from './external-adapters.mjs';

/** 创建结构分析服务 */
export function createSourceStructureService(deps = {}) {
  if (!deps || typeof deps !== 'object') {
    throw new InvalidInputError('deps 必须为对象');
  }
  const fs = deps.corpusLoader ?? createFilesystemAdapter();
  const analyze = deps.analyze ?? analyzeSourceStructure;
  if (typeof fs.listSourceFiles !== 'function' || typeof fs.readTextFile !== 'function') {
    throw new MissingDependencyError('结构分析服务需要 listSourceFiles 与 readTextFile', {
      service: 'createSourceStructureService',
    });
  }

  return {
    /**
     * @param {string} root 项目根目录
     * @param {object} [options] { throwOnViolation?: boolean }
     */
    async analyze(root, options = {}) {
      const files = await fs.listSourceFiles(root);
      const sources = new Map();
      for (const file of files) {
        sources.set(file, await fs.readTextFile(root, file));
      }
      return assertStructureAnalyzed(await analyze(root, { ...options, sources }), 'structureService');
    },
  };
}

/** 从 DI 容器解析结构分析服务 */
export function resolveSourceStructureService(container) {
  if (!container || typeof container.resolve !== 'function') {
    throw new InvalidInputError('container 必须提供 resolve 方法');
  }
  return createSourceStructureService({
    corpusLoader: container.resolve(SERVICE_TOKENS.corpusLoader),
    options: container.resolve(SERVICE_TOKENS.structureOptions),
  });
}

/** 兼容入口：保留与 core.analyzeSourceStructure 一致的参数形态 */
export async function runSourceStructureAnalysis(root, options = {}, container = null) {
  const service = container
    ? resolveSourceStructureService(container)
    : createSourceStructureService();
  return service.analyze(root, options);
}
