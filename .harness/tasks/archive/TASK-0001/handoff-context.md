---
template_version: 1.0
task_id: TASK-0001
updated: 2026-11-19 10:05
stage: S1
status: archived
stakeholder: OWNER
resume_from: "已关单（S1 需求确认完成）"
next_action: "本任务无需续做；架构设计在 TASK-0002，模块设计按 CMP 另开任务"
---

# 交接摘要：跨平台终端工具 terminal-tarui（Tauri + xterm.js）

## 1 一句话现状

需求基线已定稿并过 G1（v1.0 / confirmed），本任务按「一个交付物一个任务」的粒度收口归档，后续工作在 TASK-0002。

## 2 已完成

- `docs/01-requirements.md` v1.0 / confirmed：56 条 FR、29 条 NFR、10 个场景、10 条约束、6 条假设，全部条目状态为已确认。
- G1 门禁通过（OWNER / 2026-11-19），`doc-lint --gate` 0 error。
- 定稿修正已落地：FR-022 取消独立隧道面板与运行中单独启停；NFR-015 同步；A-003 改为安装器仅检测提示 WebView2。

## 3 当前卡点

无。本任务已关单；上游若需变更需求，按 `docs/README.md` 的版本规则退回 `review` 并重走 G1。

## 4 下一步（具体到动作）

1. 本任务不再续做。
2. 架构设计见 `tasks/active/TASK-0002/`；G2 通过后再按 `CMP` 逐个开模块设计任务。

## 5 必须继承的关键决策

- 需求文档是唯一需求依据，`Q-xxx` 已全部关闭，不得把知识库结论当需求。
- 隧道完全跟随会话生命周期，无独立面板、无运行中单独启停。
- 安装包体积 50MB 为暂定值，口径不含 WebView2 运行时，S2 原型出包后按实测回调。
- 10 万行回滚与 350MB 内存预算按「原型实测再决定是否分层缓冲」执行。

## 6 不要做的事

- 不要在归档任务上追加新阶段内容；新交付物一律开新任务。
- 不要在没有新 G1 的情况下修改需求结论；改需求必须升版本、退回 review、记录变更。
- 不要把 `docs/` 下的文档随任务归档移动。

## 7 必读文件（按顺序）

1. `docs/01-requirements.md`（v1.0 基线）
2. `tasks/archive/TASK-0001/task.md`（原始诉求与范围边界）
3. `tasks/active/TASK-0002/handoff-context.md`（当前在办工作）

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER / 2026-11-19 |
| G2 设计 | 未确认 | — |
| G4 评审 | 未确认 | — |
