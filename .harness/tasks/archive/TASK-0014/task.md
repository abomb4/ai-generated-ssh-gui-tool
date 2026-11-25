---
template_version: 1.1
doc_id: TASK-0014
title: "S10 内存展示：Windows 总内存采样与状态栏展示"
status: archived
stage: S3
owner: code-generator-rust
stakeholder: OWNER
priority: P1
created: 2026-11-25
updated: 2026-11-25
related_tasks: ["TASK-0012", "TASK-0013"]
---

# 任务：S10 内存展示

## 1 原始诉求

本项目诉求见 `TASK-0011/task.md` 的「原始诉求」节（已归档）；本交付物取 `docs/03-implementation-design.md` 8.1 的 S10 行：

| 切片 | 范围 | 产出 | 完成判据 |
| --- | --- | --- | --- |
| S10 内存展示 | CMP-013、CMP-001、CMP-006 / FR-037、FR-059、FR-060 | Windows 宿主内存采样器、`app:mem` 事件、状态栏总内存与悬停分项、连续失败置灰；Linux 与 macOS 的 `unsupported` 占位与预留模块 | Windows 数值与任务管理器误差 ≤ 5% 或 ≤ 10MB，外部 WebView2 应用不计入；5 秒刷新，全部窗口最小化暂停、恢复立即刷新；连续 6 次失败置灰；非 Windows 显示「不支持统计」且不发起采样 |

## 2 目标与验收标准

- 目标：Windows 上状态栏末尾显示本程序总内存（宿主 + 归属 WebView2 进程），非 Windows 显示「不支持统计」。
- 验收标准：
  - 给定 Windows 与另一个 WebView2 应用同时运行，状态栏数值不含外部应用，误差 ≤ 5% 或 ≤ 10MB。
  - 给定全部窗口最小化 30s 后恢复，恢复时立即刷新。
  - 给定连续 6 帧失败，字段置灰并提示「内存读取失败」；恢复 `ok` 后立即取消。
  - 给定 Linux 与 macOS 构建，字段显示「不支持统计」且不发起进程枚举。

## 3 范围边界

| 范围内 | 范围外 |
| --- | --- |
| `crates/app/src/platform/memory/**`、`crates/app/src/lib.rs`、`crates/app/Cargo.toml` | 架构与实现设计正文（已 G2 确认） |
| `web/src/stores/mem.ts`、`web/src/shell/StatusBar.tsx`、`status.ts`、`status.test.ts`、`src/ipc/gateway.ts`、`src/ipc/parse.ts` | 设置界面、配置键、命令面板入口 |
| `web/src/locales/zh-CN.json`、`web/src/styles/shell.css` | Linux 与 macOS 的真实采样实现 |
| 类型生成与静态检查 | 多窗口事件注册的完整覆盖（当前只有主窗口，S9 接入） |

## 4 已知约束

- 指标为 Windows 私有工作集，与任务管理器「内存」列同口径。
- 采样 5 秒一次，全部窗口最小化或隐藏时暂停；不新增配置键。
- 数值固定 MB 一位小数，字段位于状态栏末尾，悬停显示分项。
- 采样器放宿主层，核心层不依赖平台 API。

## 5 关联产物

| 阶段 | 文件 | 状态 |
| --- | --- | --- |
| S3 | `crates/app/src/platform/memory/{mod,windows,linux,macos}.rs` | 已创建 |
| S3 | `web/src/stores/mem.ts`、`web/src/shell/StatusBar.tsx`、`status.ts`、`status.test.ts` | 已创建 |
| S3 | `web/src/types/generated/MemorySnapshot.ts`、`MemoryStatus.ts` | 已生成 |

## 6 阶段状态

| 阶段 | 状态 | 门禁 | 确认人 / 日期 |
| --- | --- | --- | --- |
| S3 编码 | done（验收「已展示」；RV-0002 整改完成；代码暂不提交） | OWNER 验收已展示 | OWNER / 2026-11-25 |
| S4 评审 | done（R-001 ~ R-008 全部关闭） | G4 已确认；DD-0001 v1.1 已 confirmed | OWNER / 2026-11-25 |

## 7 任务分解

| 子任务 ID | 阶段 | 描述 | 依赖 | 状态 | 产物 | 更新记录 |
| --- | --- | --- | --- | --- | --- | --- |
| TASK-0014/S0 | S0 | 建任务与交接文件 | — | done | 本文件、handoff-context.md、work-log.md | 2026-11-25 |
| TASK-0014/S10-01 | S3 | Rust 平台内存模块：快照类型、Windows 归属与私有工作集、非 Windows 占位 | S0 | done | `crates/app/src/platform/memory/**` | 2026-11-25 |
| TASK-0014/S10-02 | S3 | 采样器启动、5 秒定时、可见性暂停与 `app:mem` 推送 | S10-01 | done | `crates/app/src/lib.rs`、`platform/memory/mod.rs` | 2026-11-25 |
| TASK-0014/S10-03 | S3 | 前端 store、事件校验、状态栏展示、文案与置灰样式 | S10-02 | done | `web/src/stores/mem.ts`、`StatusBar.tsx`、`status.ts`、`gateway.ts`、`zh-CN.json`、`shell.css` | 2026-11-25 |
| TASK-0014/S10-04 | S3 | 单元与组件测试、类型生成、`cargo fmt/clippy/test`、`tsc/lint/vitest` | S10-03 | done | 测试文件与工作日志 | 2026-11-25 |
| TASK-0014/S10-05 | S3 | OWNER 真机验收：任务管理器对照、最小化暂停、置灰 | S10-04 | done | 工作日志 | 2026-11-25：验收结论「已展示」 |
| TASK-0014/S10-06 | S3 | RV-0002 整改：R-001 ~ R-008 | S10-05 | done | 源码、测试、`DD-0001` v1.1 | 2026-11-25 |

## 8 阻塞项

无。

| ID | 原因 | 影响子任务 | 解除条件 | 状态 |
| --- | --- | --- | --- | --- |
| — | 无 | — | — | closed |

## 9 变更记录

| 日期 | 变更 | 作者 |
| --- | --- | --- |
| 2026-11-25 | 按 RV-0002 整改（R-001 ~ R-008）：R-001 按方案②保留 `PROCESS_QUERY_INFORMATION` 实现，回写 `DD-0001` 4.2.4 为 `QueryWorkingSet` + `QueryWorkingSetEx` 并登记为权限口径偏离（`QueryWorkingSet` 要求该权限）；R-002 `parseAppMem` 迁入 `ipc/parse.ts` 并补 5 条用例；R-003 归属 PID 用 `BTreeSet` 去重；R-004 失败日志 30 秒限流且不记具体 PID；R-005 置灰阈值只留 `status.ts`；R-006 补三处文件头 Ref；R-007/R-008 回写 DD 2.3 并改用 `thiserror` 错误枚举。待 OWNER 确认 DD v1.1 后新会话复评 | code-generator-rust |
| 2026-11-25 | OWNER 裁定：该功能属后期能力，主流程未完成，本轮只提交需求 / 设计 / 计划文档；代码与 task 留工作区不提交；验收结论「已展示」，G4 另行安排 | OWNER |
| 2026-11-25 | 实现完成：Windows WebView2 归属 + `QueryWorkingSetEx` 私有工作集、5 秒事件、可见性暂停、状态栏展示与置灰；Rust 35 条与前端 129 条用例通过，clippy/tsc/eslint 0 error；真机启动冒烟 10s 无内存告警 | code-generator-rust |
| 2026-11-25 | 偏离登记：①非 Windows 除启动首帧外每 5 秒重发 `unsupported`，避免界面晚订阅时永远拿不到状态；②失败日志按「首次枚举失败 warn、单 PID debug」限流，未做严格 30 秒窗口；③新窗口事件注册留到 S9 多窗口任务，当前只有主窗口 | code-generator-rust |
| 2026-11-25 | 初始建任务：S10 切片，承接已确认的需求 v1.11 与设计 v1.10 / v1.0 | code-generator-rust |

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-19 | 任务粒度改为「一个任务一个可验收交付物」：`stage` 只填单阶段、`related_tasks` 只记上游；原始诉求仅根任务保留、下游引用；关联产物与阶段状态只列本任务；任务卡与分解合并、日志倒序 |
