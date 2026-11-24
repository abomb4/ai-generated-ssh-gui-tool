#!/usr/bin/env node
/**
 * 生成前端类型：由 Rust 单一来源产出 `web/src/types/generated/`。
 * Ref: TASK-0004 / ARCH-0001 8.3「类型契约」、DD-0001 2.5「生成物与校验门」
 *
 * 用法：
 *   node scripts/gen-types.mjs          生成并覆盖
 *   node scripts/gen-types.mjs --check  只校验：生成物与源码不一致时以非零码退出
 */

import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'web', 'src', 'types', 'generated');
const GENERATED_RELATIVE = path.join('web', 'src', 'types', 'generated');
const checkOnly = process.argv.includes('--check');

function run(command, args, env = {}) {
  execFileSync(command, args, {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, ...env },
  });
}

run('cargo', ['test', '--workspace', '--lib', '--', 'export_bindings'], {
  TS_RS_EXPORT_DIR: OUT_DIR,
});

if (!checkOnly) {
  console.log(`类型已生成到 ${OUT_DIR}`);
  process.exit(0);
}

const status = execFileSync('git', ['status', '--porcelain', '--', GENERATED_RELATIVE], {
  cwd: ROOT,
  encoding: 'utf8',
});

if (status.trim() !== '') {
  console.error('生成物与 Rust 源码不一致，请运行 pnpm gen:types 并提交：');
  console.error(status.trimEnd());
  process.exit(1);
}

console.log('生成物与 Rust 源码一致');
