# UTAD — AI Builders Digest 语料盘点与分层工具链

本仓库包含 500 份根目录 Markdown 语料文档（`*.md`，每份约 100 KB，由一篇固定专题文章与“AI Builders Digest 今日热点快报”来源清单组成），以及围绕这些语料建立的分层盘点工具。

工具链用于：清点根目录模块（文档）的职责与依赖、解析热点条目与来源链接、识别重复正文模板、校验代码分层与循环引用，并自动生成 `docs/module-map.md`。

## 目录说明

| 路径 | 层级 | 职责 |
| --- | --- | --- |
| `src/entry/cli.mjs` | 入口层 | 命令行入口，提供 `inventory` / `map` / `check` 三个子命令 |
| `src/core/document-parser.mjs` | 核心流程层 | 单篇文档解析：元信息、章节、热点条目、来源链接与内容指纹 |
| `src/core/corpus-inventory.mjs` | 核心流程层 | 全量语料盘点、来源域名统计、重复正文分组、源码依赖图分析 |
| `src/core/report-builder.mjs` | 核心流程层 | 由盘点结果生成 `docs/module-map.md` 与摘要文本 |
| `src/common/constants.mjs` | 通用工具层 | 路径、章节标记、分层规则等唯一常量声明 |
| `src/common/errors.mjs` | 通用工具层 | 统一错误类型与错误码 |
| `src/common/fs-utils.mjs` | 通用工具层 | 目录列举、路径边界校验、受控文件读取 |
| `src/common/text-utils.mjs` | 通用工具层 | 文本归一化、URL 提取、SHA-256 指纹 |
| `docs/module-map.md` | 文档层 | 自动生成的语料清单、模块职责与依赖图 |
| `test/*.test.mjs` | 测试层 | 基于 `node --test` 的单元测试 |
| 根目录 `*.md` | 语料数据层 | 500 份原始语料文档，位置与内容保持不变，作为工具输入 |

## 分层依赖规则

依赖方向严格单向，禁止反向或跨层循环：

```
src/entry  ──▶  src/core  ──▶  src/common
     │                            ▲
     └────────────────────────────┘
```

- `src/common/*` 不依赖 `src/core` 或 `src/entry`。
- `src/core/*` 只依赖 `src/common/*` 与同层模块，不依赖 `src/entry`。
- 顶层导出符号（函数/常量/类）在全局范围内唯一，避免重复声明。
- 根目录只保留语料文档与项目文档，不放置可执行模块。

`npm run check` 会校验上述规则并输出循环引用或重复声明诊断。

## 快速开始

无需安装第三方依赖（Node.js >= 22）：

```bash
# 输出全量语料盘点 JSON 摘要
npm run inventory

# 重新生成 docs/module-map.md
npm run map

# 校验分层、循环引用与重复声明
npm run check

# 运行单元测试
npm test
```

也可以直接调用入口：

```bash
node src/entry/cli.mjs inventory --json
node src/entry/cli.mjs map --out docs/module-map.md
node src/entry/cli.mjs check
```

对单个文档做解析：

```js
import { parseDocument } from './src/core/document-parser.mjs';
import { readDocument } from './src/common/fs-utils.mjs';

const doc = parseDocument(readDocument('abiwr-08283.md'), 'abiwr-08283.md');
console.log(doc.title, doc.itemCount, doc.sourceHosts.length);
```

## 文档

- [模块地图与语料盘点](docs/module-map.md)
- [变更日志](CHANGELOG.md)
