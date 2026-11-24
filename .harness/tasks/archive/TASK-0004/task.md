---
template_version: 1.1
doc_id: TASK-0004
title: "S1 骨架：可启动窗口、外壳空壳与两条只读命令"
status: done
stage: S3
owner: code-generator-rust
stakeholder: OWNER
priority: P0
created: 2026-11-23
updated: 2026-11-23
related_tasks: ["TASK-0003"]
---

# 任务：S1 骨架：可启动窗口、外壳空壳与两条只读命令

## 1 原始诉求

本项目诉求见 `TASK-0001/task.md` 的「原始诉求」节。本交付物对应的部分：

- OWNER 于 2026-11-23 要求先评估设计文档能否支撑开发（无歧义、主框架完善、细节可不完善），若可以则开始生成项目。
- 切片范围取自 `docs/03-implementation-design.md` 的「交付切片与顺序」S1 行：CMP-013、CMP-001、CMP-006，无 FR 承接（骨架阶段不新增功能需求）。

## 2 目标与验收标准

- 目标：把仓库从「只有文档」变成「可编译、可启动、有一个空窗口」的工程，`cargo` 与 `pnpm` 两条链路的校验门跑通，为 S2 起的纵向切片提供落点。

- 验收标准：
  - 给定干净的检出，`cargo build -p lithterm-app` 与 `pnpm build` 应成功。
  - 给定启动应用，应出现 1280×800 居中主窗口，菜单栏显示六个一级菜单标题，状态栏显示十个占位字段，窗格区显示空状态文案。
  - 给定前端首次渲染，`app_info` 应返回版本、变体、配置目录、数据目录、平台、架构；`pref_snapshot` 应返回偏好值与有效值，界面据此套用亮/暗主题。
  - 给定 `pnpm check:size`，首屏产物 gzip 后应不超过 500KB。
  - 给定 `cargo fmt --check`、`cargo clippy -- -D warnings`、`cargo test --workspace`、`pnpm tsc --noEmit`、`pnpm lint`、`pnpm test`，应全部通过。

## 3 范围边界

| 范围内 | 范围外 |
| --- | --- |
| S1 切片：Cargo workspace 与两个 crate 的空实现、Tauri 宿主、启动序列、日志、单实例互斥、数据目录解析、`app_info` 与 `pref_snapshot`、菜单栏与状态栏空壳、`tokens.css` 基线、TS 类型生成与体积校验脚本 | S2 起的连接库、SSH、终端、布局、动作面、面板、隧道与 SFTP、设置页；打包六产物（S9）；参数转交（随 `--open-connection` 在 S3 接入） |
| `docs/` 与 `.harness/` 的留痕、复核中发现的文档缺口回写登记 | 修改已确认的需求与设计结论；改原型 |

## 4 已知约束

- 设计基线：REQ-0001 v1.9（G1 已过）、ARCH-0001 v1.8、DD-0001 v0.7（G2 已过），实现不得偏离。
- 工具链版本由 `rust-toolchain.toml` 与 `package.json` 钉死（Rust 1.100.0、Node 26 LTS 声明、pnpm 10）；本机 Node 为 22.22.2，构建以实际可用 Node 为准并在日志记录差异。
- 视觉值只进 `web/src/styles/tokens.css`，组件样式不写字面量。
- 命名唯一来源是 DD 的「命名与标识」：`lithterm` 路径令牌、`LithTerm` 简称、`Lithium Terminal` 全名。
- 仓库目录改名（`terminal-tarui` → `lithterm`）在会话运行中无法执行，本次仍就地开发。

## 5 关联产物

| 阶段 | 文件 | 状态 |
| --- | --- | --- |
| S3 | `Cargo.toml`、`rust-toolchain.toml`、`rustfmt.toml`、`deny.toml` | done |
| S3 | `crates/core/**`（`lithterm-core`） | done |
| S3 | `crates/app/**`（`lithterm-app`） | done |
| S3 | `web/**`（Vite + React 19 + TS） | done |
| S3 | `scripts/gen-types.mjs`、`scripts/check-size.mjs`、`scripts/gen-icon.py` | done |
| S3 | `README.md` | done |

## 6 阶段状态

| 阶段 | 状态 | 门禁 | 确认人 / 日期 |
| --- | --- | --- | --- |
| S3 编码 | done | 无硬门禁；校验门全绿（fmt / clippy -D warnings / test 35 条 / tsc / eslint / vitest 15 条 / vite build / 首屏 76.1KB gzip），冷启动目视通过 | OWNER / 2026-11-23 |

## 7 任务分解

| 子任务 ID | 阶段 | 描述 | 依赖 | 状态 | 产物 | 更新记录 |
| --- | --- | --- | --- | --- | --- | --- |
| TASK-0004/S0 | S0 | 建任务卡与交接文件，登记 INDEX，归档 TASK-0003 | — | done | 本文件、handoff-context.md、work-log.md、`tasks/INDEX.md` | 2026-11-23 建卡 |
| TASK-0004/S3-01 | S3 | 建 workspace 与工具链固定文件（Cargo、rust-toolchain、rustfmt、deny） | S0 | done | 根级配置文件 | 2026-11-23 完成 |
| TASK-0004/S3-02 | S3 | 核心层：`AppError` 与错误码枚举、偏好快照与主题解析、ts-rs 导出 | S3-01 | done | `crates/core/**` | 2026-11-23 完成 |
| TASK-0004/S3-03 | S3 | 宿主层：启动序列、目录解析、单实例互斥、日志滚动、窗口与 IPC 注册 | S3-02 | done | `crates/app/**` | 2026-11-23 完成 |
| TASK-0004/S3-04 | S3 | 界面层：外壳空壳、菜单栏、状态栏、令牌文件、gateway 与偏好切片 | S3-03 | done | `web/**` | 2026-11-23 完成 |
| TASK-0004/S3-05 | S3 | 校验门脚本与自查：fmt、clippy、test、tsc、lint、build、check:size | S3-04 | done | `scripts/**`、`work-log.md` 自查记录 | 2026-11-23 全绿 |

## 8 阻塞项

| ID | 原因 | 影响子任务 | 解除条件 | 状态 |
| --- | --- | --- | --- | --- |
|  | 无 |  |  | closed |

## 9 变更记录

| 日期 | 变更 | 作者 |
| --- | --- | --- |
| 2026-11-23 | 初始建任务（基于模板 v1.1）；范围锁定 DD 的 S1 切片 | OWNER |
| 2026-11-23 | S1 实现完成，附 5 条「细节缺口」与 4 条「实现期取舍」记入交接摘要与工作日志，待 OWNER 裁定是否回写 DD | code-generator-rust |
| 2026-11-23 | S1 关单：全部完成判据逐条满足（冷启动窗口可见、`app_info` 与 `pref_snapshot` 可用、主题按快照渲染、首屏 76.1KB gzip、校验门全绿），OWNER 目视验收通过（六菜单 / 十字段状态栏 / 空状态文案 / 亮色跟随系统 / 已去除右键菜单与框选）；三条对设计的偏离待裁定（devUrl 移除、窗口显示时机改宿主驱动、AppError 字段改 Box&lt;str&gt;） | OWNER |

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-19 | 任务粒度改为「一个任务一个可验收交付物」：`stage` 只填单阶段，`related_tasks` 只记上游；原始诉求仅根任务保留、下游引用；关联产物与阶段状态只列本任务；任务卡与分解合并、日志倒序、stakeholder 与确认人固定 OWNER、节引用用标题名 |
