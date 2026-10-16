# 变更日志

本文件记录项目结构与功能演进，日期采用本地时间（Asia/Shanghai）。

## [0.1.0] - 2026-10-21

### 基线盘点与分层结构重构

- 完成根目录 500 份 Markdown 语料文档的基线盘点：统一专题正文模板、热点快报章节、`｜来源：` 链接清单与来源域名分布。
- 建立单向分层目录：`src/entry/`（入口）、`src/core/`（核心流程）、`src/common/`（通用工具）、`docs/`（文档）、`test/`（测试），并保留根目录语料文档位置不变。
- 新增 `src/common/constants.mjs`、`errors.mjs`、`fs-utils.mjs`、`text-utils.mjs`，收敛常量声明、统一错误类型与文件/文本处理边界。
- 新增 `src/core/document-parser.mjs`、`corpus-inventory.mjs`、`report-builder.mjs`，实现单文档解析、全量盘点、重复正文分组、源码依赖与重复声明检查。
- 新增 `src/entry/cli.mjs`，提供 `inventory`、`map`、`check` 子命令。
- 新增 `docs/module-map.md` 记录模块职责、依赖方向与语料盘点结果。
- 新增 `README.md` 目录说明与使用文档，以及 `package.json` 脚本与 `node --test` 单元测试基线。
