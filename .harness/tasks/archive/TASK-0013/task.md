---
template_version: 1.1
doc_id: TASK-0013
title: "S2 实现设计增量：状态栏总内存（Windows 实现与双平台预留）"
status: archived
stage: S2
owner: design-writer
stakeholder: OWNER
priority: P1
created: 2026-11-25
updated: 2026-11-25
related_tasks: ["TASK-0011", "TASK-0012"]
---

# 任务：状态栏总内存的实现设计增量

## 1 原始诉求

本项目诉求见 `TASK-0011/task.md` 的「原始诉求」节（已归档）；本交付物承载实现层设计：

- Windows 首版实现真实统计，Linux 与 macOS 只留实现位置。
- 统计在 Rust 后端完成，状态栏只负责展示。
- 多窗口按进程统计，不做逐窗口归属。

## 2 目标与验收标准

- 目标：把 `DD-0001` 升到能直接指导编码的程度：进程内存采样的模块边界、指标获取、归属判定、事件、前端状态、展示格式、测试要点与交付切片。
- 验收标准：
  - 给定实现者只读 `DD-0001`，能写出 Windows 采样模块与状态栏展示，不需要再猜接口字段与失败语义。
  - Linux 与 macOS 的实现位置、返回状态与后续接入点明确。
  - 新增事件、类型、文案键、测试要点与切片均有编号且追溯完整。
  - `doc-lint --gate` 在需求、架构、实现设计三文档上 0 error，并经 `OWNER` 确认。

## 3 范围边界

| 范围内 | 范围外 |
| --- | --- |
| `docs/03-implementation-design.md` 的宿主层、界面层、接口契约、文案键、测试要点、切片与追溯 | 架构正文（TASK-0012） |
| Windows 采样模块、事件载荷、状态栏渲染与降级 | 代码实现与依赖锁定 |
| Linux/macOS 的占位接口与 `unsupported` 语义 | 原型样式改动 |

## 4 已知约束

- 指标：Windows 私有工作集；Linux 后续 PSS；macOS 后续 phys_footprint；不承诺跨平台可比。
- 采样 5 秒，全部窗口最小化或隐藏时暂停，恢复可见立即采样。
- 展示固定 MB 一位小数，悬停分项，末尾字段，连续 6 次失败置灰。
- 不新增配置键；采样实现放宿主层，核心层不依赖平台 API。

## 5 关联产物

| 阶段 | 文件 | 状态 |
| --- | --- | --- |
| S2 | `docs/03-implementation-design.md` | confirmed（v1.0） |

## 6 阶段状态

| 阶段 | 状态 | 门禁 | 确认人 / 日期 |
| --- | --- | --- | --- |
| S2 设计 | done（v1.0） | G2 已确认 | OWNER / 2026-11-25 |

## 7 任务分解

| 子任务 ID | 阶段 | 描述 | 依赖 | 状态 | 产物 | 更新记录 |
| --- | --- | --- | --- | --- | --- | --- |
| TASK-0013/S0 | S0 | 建任务与交接文件 | — | done | 本文件、handoff-context.md、work-log.md | 2026-11-25 |
| TASK-0013/S2-01 | S2 | 宿主层内存采样模块、归属判定与事件契约 | S0 | done | `docs/03-implementation-design.md` | 2026-11-25 |
| TASK-0013/S2-02 | S2 | 前端状态切片、状态栏渲染、文案键与失败置灰 | S2-01 | done | `docs/03-implementation-design.md` | 2026-11-25 |
| TASK-0013/S2-03 | S2 | 测试要点、切片 S10、追溯、变更记录 | S2-02 | done | `docs/03-implementation-design.md` | 2026-11-25 |
| TASK-0013/S2-04 | S2 | 三文档 `doc-lint --gate` 清零并提交 G2 | S2-03 | done | `docs/03-implementation-design.md`（status=confirmed） | 2026-11-25 |

## 8 阻塞项

无。

| ID | 原因 | 影响子任务 | 解除条件 | 状态 |
| --- | --- | --- | --- | --- |
| — | 无 | — | — | closed |

## 9 变更记录

| 日期 | 变更 | 作者 |
| --- | --- | --- |
| 2026-11-25 | G2 确认：OWNER 确认 `ARCH-0001` v1.10 与 `DD-0001` v1.0，任务关单并归档 | OWNER |
| 2026-11-25 | 完成 `DD-0001` v1.0：新增 4.2.4 采样模块、`MemorySnapshot`、`API-116` / `API-117`、状态栏内存项、文案键、TP-063 ~ TP-066、S10 切片与 FR-059、FR-060 追溯；三文档 `doc-lint` 草稿模式 0 error | design-writer |
| 2026-11-25 | 初始建任务：承接 TASK-0012 架构增量，落实现设计与测试要点 | design-writer |

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-19 | 任务粒度改为「一个任务一个可验收交付物」：`stage` 只填单阶段、`related_tasks` 只记上游；原始诉求仅根任务保留、下游引用；关联产物与阶段状态只列本任务；任务卡与分解合并、日志倒序 |
