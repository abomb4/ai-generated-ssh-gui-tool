---
template_version: 1.1
task_id: TASK-0015
updated: 2026-11-26 11:00
stage: S3
status: in_progress
stakeholder: OWNER
resume_from: "S3-02 OWNER 采样"
next_action: "请 OWNER 用当前 debug 构建连续启动 5 次，每次等界面完全出现后关闭，回传当日日志"
---

# 交接摘要：启动性能优化（NFR-001）

## 1 一句话现状

启动打点已实现并通过校验门；1 次 debug 冒烟样本显示 `setup_enter`(20ms) → `window_created`(2805ms) 是唯一大段，页面加载与前端首帧合计约 240ms。尚未做任何行为改动。

## 2 已完成

- 新建 TASK-0015，任务卡、交接摘要、日志三件齐全并登记 `tasks/INDEX.md`。
- `docs/04-implementation-plan.md` 登记 PU-034 并置为进行中。
- S3-01：新增 `crates/app/src/startup.rs` 与 `web/src/startup.ts`；`lib.rs` 与 `window.rs` 在关键节点打点；`页面加载` 日志区分 Started / Finished 并带 `elapsed_ms`。
- 校验门：`cargo fmt --check`、`cargo clippy -- -D warnings`、`cargo test --workspace`（172 条）、`tsc --noEmit`、`eslint`、`vitest`（134 条）、`vite build`、首屏 198.2KB gzip 全绿。

## 3 当前卡点

无。需要 OWNER 用同一构建连续启动采样，AI 无法代替真机计时。

## 4 下一步（具体到动作）

1. 关闭 LithTerm，间隔 10s 以上，连续启动 5 次，每次等界面完全出现后关闭。
2. 回传 `%LOCALAPPDATA%\lithterm\logs\lithterm-<YYYYMMDD>.log` 的当日文件。
3. 按 `启动打点` 行做分段表：`logging_ready`、`host_ready`、`setup_enter`、`window_created`、`setup_done`、`Started`、`Finished`、`window_shown`、`painted`。
4. 依据最大段确定第一轮改动，并在任务卡记录该段证据。

## 5 必须继承的关键决策

- 先测量后优化；没有日志证据不改启动行为。
- 前端打点走 Tauri 事件 `startup:mark`（`core:event:default` 已含 `allow-emit`），不新增 IPC 命令。
- `startup:mark` 尚未登记到 `DD-0001` 5.2，属已登记偏离；G4 前决定保留并回写或删除。
- 任何偏离 `DD-0001` 4.2.1 启动顺序的改动，先在任务卡登记并按需回写设计，再实施。

## 6 不要做的事

- 不要在没有 5 次样本前改窗口显示时机、背景色或懒加载。
- 不要为了凑指标把 `NFR-001` 的 1.5s 改成更宽的数字。
- 不要把启动打点写成业务事件或持久化数据。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`（含任务分解，接手时定位断点）
4. `docs/01-requirements.md`（`NFR-001`）
5. `docs/03-implementation-design.md`（4.2.1 启动与退出）
6. `work-log.md`（最新若干条，最新在最前）

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认（`NFR-001` 在 REQ-0001 内） | OWNER |
| G2 设计 | 已确认（`DD-0001` 4.2.1） | OWNER |
| G4 评审 | 未确认 |  |

## 9 评审提示词

无（S3 未收尾）。

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：日志倒序说明；G4 评审门禁；stakeholder 与确认人固定 OWNER；模板版本溯源 |
| 1.1 | 2026-11-25 | 新增「评审提示词」节：开发任务收尾必须给出可直接粘贴的评审 prompt |
