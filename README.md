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

