/**
 * 命令行入口：inventory / map / check。
 * 仅依赖 src/core 与 src/common，参数与异常在此统一处理。
 */

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { EXIT_CODES, MODULE_MAP_PATH } from '../common/constants.mjs';
import { InvalidInputError, toErrorPayload, UnknownCommandError } from '../common/errors.mjs';
import { getDefaultRoot, writeTextFile } from '../common/fs-utils.mjs';
import { analyzeSourceStructure, inventoryCorpus } from '../core/corpus-inventory.mjs';
import { buildInventorySummary, buildModuleMap } from '../core/report-builder.mjs';

const USAGE = `用法：node src/entry/cli.mjs <command> [options]

命令：
  inventory [--json] [--limit N] [--root PATH]   输出语料盘点摘要
  map       [--out PATH] [--root PATH]           生成模块地图文档
  check     [--root PATH]                         校验分层、循环引用与重复声明
`;

