# 模块地图与语料盘点

生成时间：2026-12-26T14:18:23.506Z（由 `node src/entry/cli.mjs map` 自动生成）

## 1. 分层架构

依赖方向单向：`src/entry` → `src/core` → `src/common`。禁止反向依赖、跨层循环与重复导出声明。

| 目录 | 层级 | 职责 | 模块数 |
| --- | --- | --- | --- |
| src/entry/ | entry | 命令行与程序入口，负责参数校验与流程编排 | 1 |
| src/core/ | core | 核心流程：文档解析、语料盘点、报告生成与结构分析 | 3 |
| src/common/ | common | 通用工具：常量、错误类型、文件与文本处理 | 4 |

## 2. 模块职责与依赖

| 模块 | 层级 | 相对导入 |
| --- | --- | --- |
| `src/common/constants.mjs` | common | 无 |
| `src/common/errors.mjs` | common | 无 |
| `src/common/fs-utils.mjs` | common | `src/common/constants.mjs`, `src/common/errors.mjs` |
| `src/common/text-utils.mjs` | common | `src/common/constants.mjs`, `src/common/errors.mjs` |
| `src/core/corpus-inventory.mjs` | core | `src/common/constants.mjs`, `src/common/errors.mjs`, `src/common/fs-utils.mjs`, `src/core/document-parser.mjs` |
| `src/core/document-parser.mjs` | core | `src/common/constants.mjs`, `src/common/errors.mjs`, `src/common/text-utils.mjs` |
| `src/core/report-builder.mjs` | core | `src/common/constants.mjs`, `src/common/errors.mjs` |
| `src/entry/cli.mjs` | entry | `src/common/constants.mjs`, `src/common/errors.mjs`, `src/common/fs-utils.mjs`, `src/core/corpus-inventory.mjs`, `src/core/report-builder.mjs` |

## 3. 结构校验结果

- 分层违规：0
- 循环引用：0
- 重复导出声明：0
- 校验状态：通过

## 4. 根目录语料盘点

共发现 500 份根目录语料文档，本次分析 500 份；热点条目 200000 条，有效来源链接 200000 条，异常来源 0 条；不同专题正文模板 1 种。

### 4.1 专题正文模板分组

| 分组 | SHA-256 前缀 |
| --- | --- |
| 模板 1 | c3741c6ccba63dc6 |

### 4.2 更新时间分布（Top 20）

| 名称 | 数量 |
| --- | --- |
| 2026-09-24 15:14 | 500 |

### 4.3 热点来源域名（Top 15）

| 名称 | 数量 |
| --- | --- |
| github.com | 500 |

### 4.4 来源仓库（Top 15）

| 名称 | 数量 |
| --- | --- |
| asddxs/mtnfa | 6 |
| alex-amaldoma9/cpkzk | 4 |
| alex-amaldoma9/gavg | 4 |
| alex-amaldoma9/vzme | 4 |
| asddxs/dixjx | 4 |
| asddxs/dkzxk | 4 |
| asddxs/xiwts | 4 |
| asddxs/yiod | 4 |
| chdolanov/imdz | 4 |
| chdolanov/jsrg | 4 |
| chdolanov/kbft | 4 |
| chdolanov/zvfv | 4 |
| chilaniuswa/duacd | 4 |
| chilaniuswa/rctnq | 4 |
| dfebil/dwbhq | 4 |

### 4.5 快报章节分布

| 名称 | 数量 |
| --- | --- |
| 一、国内时政 | 500 |

