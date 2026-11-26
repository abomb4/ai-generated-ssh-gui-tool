---
template_version: 1.1
doc_id: TASK-0015
title: "启动性能优化：NFR-001 冷启动到可交互"
status: archived
stage: S3
owner: code-generator-rust
stakeholder: OWNER
priority: P1
created: 2026-11-26
updated: 2026-11-26
related_tasks: ["TASK-0004"]
---

# 任务：启动性能优化（NFR-001 冷启动到可交互）

## 1 原始诉求

开个任务，最终目的是启动性能优化，你先家日志，我运行几次后你分析日志做出改动，直到没有优化空间

## 2 目标与验收标准

- 目标：在 Windows 11 + SSD 上把冷启动到主窗口可交互压到 `NFR-001` 的 ≤1.5s（5 次取中位数），并让窗口出现时主体框架已就绪、不出现与主题不符的空白帧。
- 验收标准：
  - 给定同一构建连续启动 5 次，日志能给出「进程入口 → WebView2 就绪 → 页面加载 → 主体框架就绪 → 窗口显示」各段毫秒值，相邻打点可直接相减。
  - 给定 release 构建在 Windows 11 + SSD 连续启动 5 次，冷启动中位数 ≤ 1.5s（`NFR-001`）。
  - 给定浅色与暗色两种主题分别启动，窗口可见时主体框架已挂载，不出现先黑后白或先白后黑的空白帧。
  - 给定无会话首屏，若实测证明终端模块在关键路径上，则首屏不加载终端模块；未证明时不做该改动。
  - `cargo fmt --check`、`cargo clippy -- -D warnings`、`cargo test --workspace`、前端 `tsc` / `eslint` / `vitest` / `vite build` 全绿。

## 3 范围边界

| 范围内 | 范围外 |
| --- | --- |
| `crates/app/src/startup.rs`、`lib.rs`、`window.rs` 的启动阶段打点 | SSH、SFTP、布局、连接库等业务逻辑 |
| 依据实测对窗口显示时机、窗口背景、首帧关键路径、首屏模块加载方式做最小改动 | 更换 UI 框架或 WebView 方案；修改 `NFR-001` 指标本身 |
| 任务留痕与 `docs/04-implementation-plan.md` 的 PU-034 登记 | 安装包体积、内存占用等与启动无关的指标 |
| 启动阶段日志字段的可检索性 | 与启动无关的缺陷修复 |

## 4 已知约束

- 目标机为 Windows 11 + SSD，WebView2 使用 Evergreen 运行时（`NFR-001`、`A-003`）。
- 性能结论必须先有日志证据，禁止未验证的优化（`standards/_common.md` 的禁止清单）。
- OWNER 只授权本地提交；`push` / `tag` / `rebase` 需另行授权。

## 5 关联产物

| 阶段 | 文件 | 状态 |
| --- | --- | --- |
| S3 | `crates/app/src/startup.rs` | draft |
| S3 | `crates/app/src/lib.rs`、`crates/app/src/window.rs` | draft |
| S3 | `web/src/startup.ts`、`web/src/main.tsx` | draft |
| S3 | `docs/04-implementation-plan.md`（PU-034） | draft |

## 6 阶段状态

| 阶段 | 状态 | 门禁 | 确认人 / 日期 |
| --- | --- | --- | --- |
| S3 编码 | done | G4 由 OWNER 授权豁免 | OWNER / 2026-11-26 |

## 7 任务分解

| 子任务 ID | 阶段 | 描述 | 依赖 | 状态 | 产物 | 更新记录 |
| --- | --- | --- | --- | --- | --- | --- |
| TASK-0015/S0 | S0 | 建任务、登记 INDEX 与 PU-034 | — | done | 本文件、handoff-context.md、work-log.md | 2026-11-26 |
| TASK-0015/S3-01 | S3 | 启动阶段打点：宿主各阶段 + 前端关键点，日志带自入口毫秒数 | S0 | done | `crates/app/src/startup.rs`、`crates/app/src/lib.rs`、`crates/app/src/window.rs`、`web/src/startup.ts`、`web/src/main.tsx` | 2026-11-26 |
| TASK-0015/S3-02 | S3 | OWNER 连续启动 5 次并回收日志，标出各段耗时 | S3-01 | done | 日志样本与分段结论 | 2026-11-26 |
| TASK-0015/S3-03 | S3 | 按最大耗时段做第一轮优化 | S3-02 | done | 对应源码与测试 | 2026-11-26 |
| TASK-0015/S3-04 | S3 | 复测并迭代，直到单轮收益低于 50ms 或触及 WebView2 冷启动下限 | S3-03 | done | 复测日志与结论 | 2026-11-26 |
| TASK-0015/S3-06 | S3 | 窗口显示时机改为主体框架就绪后，并按有效主题设置背景 | S3-04 | done | `crates/app/src/window.rs`、`crates/app/src/lib.rs`、`web/src/main.tsx`、`web/src/shell/Shell.tsx`、`web/src/startup.ts` | 2026-11-26 |
| TASK-0015/S3-05 | S3 | 校验门、评审提示词与交接 | S3-06 | done | 校验记录、handoff-context.md | 2026-11-26 |

## 8 阻塞项

无。

## 9 变更记录

| 日期 | 变更 | 作者 |
| --- | --- | --- |
| 2026-11-26 | 初始建任务（基于模板 v1.1），登记 PU-034 | OWNER |
| 2026-11-26 | S3-01 完成：新增 `startup:mark` 诊断事件（前端 `emit` → 宿主 `listen`）与宿主阶段打点；该事件尚未登记到 `DD-0001` 5.2，G4 前决定保留并回写或删除 | code-generator-rust |
| 2026-11-26 | S3-02 完成：6 次 debug 样本显示 WebView2 环境创建 1026–10442ms 是唯一大段，页面 147–644ms，显示到 `painted` 141–228ms；证实白闪来自默认白色背景而非渲染慢 | code-generator-rust |
| 2026-11-26 | S3-03 第一轮：窗口与 WebView 默认背景改 `#14161a`；`TerminalView` 改懒加载，主包 gzip 193.0KB→90.4KB，页面段冒烟降至 96ms | code-generator-rust |
| 2026-11-26 | S3-04 复测：11 次 release 样本（含 3 次人工计时）环境段中位 1400ms、页面段中位 190ms、到 `window_shown` 中位 1661ms、`painted` 中位 1833ms；exe 创建到 `run` 入口 230–642ms；页面段与宿主侧已无 >50ms 可优化空间，剩余为 WebView2 冷启动与 Windows 加载/扫描 | code-generator-rust |
| 2026-11-26 | S3-06 按 OWNER 反馈修正显示时机：窗口不再在 `PageLoadEvent::Finished` 显示，改由前端 `Shell` 的布局副作用上报 `shell_ready` 后显示，并按有效主题设置窗口背景；冒烟样本 `shell_ready` 1739ms、`window_shown` 1739ms、`dark=Some(false)`，窗口出现时外壳已挂载 | code-generator-rust |
| 2026-11-26 | OWNER 决定收口：G4 评审豁免；遗留「本机 NFR-001 未达标（WebView2 冷启动 + Windows 加载/扫描）」按已接受风险记录 | OWNER |

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-19 | 任务粒度改为「一个任务一个可验收交付物」：`stage` 只填单阶段，`related_tasks` 只记上游；原始诉求仅根任务保留、下游引用；关联产物与阶段状态只列本任务；任务卡与分解合并、日志倒序、stakeholder 与确认人固定 OWNER、节引用用标题名 |
