#!/usr/bin/env node
/**
 * 首屏体积校验：统计 index.html 直接引用的 JS / CSS 的 gzip 体积。
 * Ref: TASK-0004 / DD-0001 2.4「首屏预算」——不超过 500KB gzip
 *
 * 超出预算阻断发布、不阻断开发，因此本脚本只在发布链路里当门禁用。
 */

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'web', 'dist');
const INDEX = path.join(DIST, 'index.html');
const BUDGET_BYTES = 500 * 1024;
const ASSET_PATTERN = /(?:src|href)="(\/?[^"]+\.(?:js|css))"/g;

if (!existsSync(INDEX)) {
  console.error(`找不到 ${INDEX}，请先运行 pnpm build`);
  process.exit(1);
}

const html = readFileSync(INDEX, 'utf8');
const assets = new Set();
for (const match of html.matchAll(ASSET_PATTERN)) {
  const reference = match[1];
  if (reference !== undefined) {
    assets.add(reference.replace(/^\//, ''));
  }
}

if (assets.size === 0) {
  console.error('index.html 未引用任何 JS / CSS，无法统计首屏体积');
  process.exit(1);
}

let total = 0;
const rows = [];
for (const asset of assets) {
  const file = path.join(DIST, asset);
  if (!existsSync(file)) {
    console.error(`引用的资源不存在：${asset}`);
    process.exit(1);
  }
  const gzipBytes = gzipSync(readFileSync(file)).length;
  total += gzipBytes;
  rows.push([asset, gzipBytes]);
}

const toKb = (bytes) => `${(bytes / 1024).toFixed(1)}KB`;
for (const [asset, bytes] of rows.sort((left, right) => right[1] - left[1])) {
  console.log(`${toKb(bytes).padStart(9)}  gzip  ${asset}`);
}
console.log(`${toKb(total).padStart(9)}  gzip  合计（预算 ${toKb(BUDGET_BYTES)}）`);

if (total > BUDGET_BYTES) {
  console.error('首屏产物超出预算');
  process.exit(1);
}
