/**
 * 服务层依赖装配中心：统一创建并注入外部调用适配器与流程配置。
 * 业务入口只需通过 createServiceContainer(overrides) 注入替身，无需直接引用 fs-utils。
 */

import { SERVICE_TOKENS } from '../common/constants.mjs';
import { createContainer } from '../common/container.mjs';
import { InvalidInputError } from '../common/errors.mjs';
import { getDefaultRoot } from '../common/fs-utils.mjs';
import {
  assertFilesystemAdapter,
  createDocumentReaderAdapter,
  createFilesystemAdapter,
  createReportWriterAdapter,
} from './external-adapters.mjs';

/**
 * 创建默认容器；overrides 可按令牌覆盖任意依赖（无需设置 override 标志）。
 * @param {object} [overrides] 令牌到值的映射，例如 { [SERVICE_TOKENS.reportWriter]: fn }
 * @param {object} [options] { root?: string }
 */
