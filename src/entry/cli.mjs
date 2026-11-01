/**
 * 命令行入口：inventory / map / check。
 * 仅依赖 src/core 与 src/common，参数与异常在此统一处理，输出错误码与恢复策略。
 */

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  COMMAND_OPTIONS,
  EXIT_CODES,
  LIMITS,
  MODULE_MAP_PATH,
} from '../common/constants.mjs';
import {
  EmptyInputError,
  InvalidInputError,
  toErrorPayload,
  UnknownCommandError,
  ValueOutOfRangeError,
} from '../common/errors.mjs';
import { getDefaultRoot, writeTextFile } from '../common/fs-utils.mjs';
import {
  analyzeSourceStructure,
  assertStructureAnalyzed,
  inventoryCorpus,
  validateInventoryOptions,
} from '../core/corpus-inventory.mjs';
import { buildInventorySummary, buildModuleMap } from '../core/report-builder.mjs';

const USAGE = `用法：node src/entry/cli.mjs <command> [options]

命令：
  inventory [--json] [--limit N] [--strict] [--root PATH]   输出语料盘点摘要
  map       [--out PATH] [--strict] [--root PATH]           生成模块地图文档
  check     [--root PATH]                                   校验分层、循环引用与重复声明
  --help                                                   显示此帮助
`;

export function parseArgs(argv) {
  if (!Array.isArray(argv)) {
    throw new InvalidInputError('argv 必须为数组');
  }
  const args = [...argv];
  const command = args.shift();
  if (!command || command === '--help' || command === '-h') {
    return { command: 'help', options: {} };
  }
  if (!['inventory', 'map', 'check'].includes(command)) {
    throw new UnknownCommandError(command);
  }

  const allowed = COMMAND_OPTIONS[command];
  const options = {};
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--json' || arg === '--strict') {
      if (!allowed.includes(arg)) {
        throw new InvalidInputError(`命令 ${command} 不支持参数 ${arg}`, { command, arg });
      }
      options[arg.slice(2)] = true;
    } else if (arg === '--limit' || arg === '--out' || arg === '--root') {
      if (!allowed.includes(arg)) {
        throw new InvalidInputError(`命令 ${command} 不支持参数 ${arg}`, { command, arg });
      }
      const value = args[++i];
      if (value === undefined || value.startsWith('--') || value.trim() === '') {
        throw new EmptyInputError(`${arg} 参数值`, { arg, command });
      }
      const key = arg.slice(2);
      if (key === 'limit') {
        const parsed = Number(value);
        if (!Number.isInteger(parsed) || parsed < 0 || parsed > LIMITS.maxInventoryLimit) {
          throw new ValueOutOfRangeError('--limit', parsed, 0, LIMITS.maxInventoryLimit, { value });
        }
        options.limit = parsed;
      } else {
        options[key] = value;
      }
    } else {
      throw new InvalidInputError(`无法识别的参数：${arg}`, { command, arg });
    }
  }
  return { command, options };
}

export async function run(argv = process.argv.slice(2), io = {}) {
  const out = io.out ?? console.log;
  const err = io.err ?? console.error;
  const defaultRoot = io.root ?? getDefaultRoot();

  try {
    const { command, options } = parseArgs(argv);
    const root = options.root ?? defaultRoot;

    if (command === 'help') {
      out(USAGE.trim());
      return EXIT_CODES.ok;
    }

    if (command === 'check') {
      const structure = assertStructureAnalyzed(await analyzeSourceStructure(root), 'check');
      if (structure.ok) {
        out(`结构校验通过：${structure.moduleCount} 个模块，0 违规，0 循环引用，0 重复声明`);
        return EXIT_CODES.ok;
      }
      for (const v of structure.violations) out(`分层违规：${v.from} -> ${v.to} (${v.reason})`);
      for (const c of structure.cycles) out(`循环引用：${c.join(' -> ')}`);
      for (const d of structure.duplicateDeclarations) out(`重复声明：${d.name} @ ${d.files.join(', ')}`);
      return EXIT_CODES.runtime;
    }

    const inventoryOptions = validateInventoryOptions({
      limit: options.limit,
      strict: options.strict === true,
    });
    const inventory = await inventoryCorpus(root, inventoryOptions);
    if (command === 'inventory') {
      out(JSON.stringify(options.json ? inventory : buildInventorySummary(inventory), null, 2));
      return EXIT_CODES.ok;
    }

    const structure = assertStructureAnalyzed(await analyzeSourceStructure(root), 'map');
    const target = options.out ?? MODULE_MAP_PATH;
    const content = buildModuleMap(inventory, structure);
    await writeTextFile(root, target, content);
    out(`已生成 ${target}（${inventory.analyzedFileCount} 份文档，${structure.moduleCount} 个模块）`);
    return EXIT_CODES.ok;
  } catch (error) {
    err(JSON.stringify(toErrorPayload(error), null, 2));
    return error?.name === 'UnknownCommandError'
      || error?.name === 'InvalidInputError'
      || error?.name === 'EmptyInputError'
      || error?.name === 'ValueOutOfRangeError'
      ? EXIT_CODES.usage
      : EXIT_CODES.runtime;
  }
}

const invokedDirectly = Boolean(process.argv[1])
  && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (invokedDirectly) {
  const code = await run();
  process.exitCode = code;
}
