/**
 * 测试共享夹具：合成语料文档、源码映射与临时根目录，避免依赖真实 500 份语料。
 * 仅用于 tests/ 下，不参与 src/ 分层依赖校验。
 */

import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const FIXTURE_CORPUS_NAME = 'aaaaa-00001.md';

/** 构造结构合法的语料文档；可选参数用于注入边界/异常场景 */
