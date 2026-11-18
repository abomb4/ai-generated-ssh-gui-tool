---
template_version: 1.0
task_id: TASK-0001
updated: 2026-11-18 19:40
stage: S1
status: in_progress
stakeholder: OWNER
resume_from: "S1/需求确认（G1）"
next_action: "等 OWNER 对 docs/01-requirements.md v0.1 的确认；确认后置 status=confirmed、填 confirmed_by/at 并跑 doc-lint --gate 复验"
---

# 交接摘要：跨平台终端工具 terminal-tarui

## 1 一句话现状

需求文档 v0.1 已完成并通过结构性校验（0 error），24 个待确认问题全部 closed，正等 OWNER 过 G1。

## 2 已完成

- S0：任务卡、日志、索引已建，资产自检 0 error
- S1：六轮追问（24 个问题）闭环，`docs/01-requirements.md` 含 10 场景、54 条功能需求、28 条非功能需求、8 条约束、6 条假设
- 文档位置已纠正：工程文档移入 `docs/` 并按阶段编号，约定写入 `docs/README.md`；脚本与规范同步（D-012）
- 界面布局两个草案已出图并经 OWNER 修正（边栏为可停靠的多面板容器）

## 3 当前卡点

G1 未确认。`doc-lint --gate` 剩余 4 个 error 全部是确认状态字段（status / confirmed_by / confirmed_at），确认后即可清零。

## 4 下一步（具体到动作）

1. OWNER 审阅 `docs/01-requirements.md`，重点看不包含章节、FR-013 分屏上限、NFR-007 内存对比口径。
2. 确认后把 frontmatter 的 status 改 confirmed，填 `confirmed_by: OWNER` 与 `confirmed_at`（真实日期）。
3. 复跑 `python .harness/scripts/doc-lint.py --gate` 至 0 error，再进 S2。

## 5 必须继承的关键决策

- 会话仅 SSH + SFTP 面板，无本地 Shell、Telnet、串口。
- 隧道只做 -L / -R / -D，不做跳板机。
- 凭据存系统钥匙串，配置不落明文。
- 分屏单层最多 4 格，不做嵌套。
- 界面只做明暗与跟随系统，终端主题可自定义。
- 快捷键全量可自定义，Ctrl+C/Ctrl+W 按 Windows Terminal 语义。
- Windows 优先，其次 Linux，最后 macOS。
- 技术方向 Tauri + xterm.js 是用户提议，须在 S2 用 ADR 论证。
- 工程文档在 `docs/`、AI 资产在 `.harness/`，两者不混放；文件名编号按阶段顺序且不重排。

## 6 不要做的事

- 不要在需求文档里写技术选型、组件划分或数据表结构。
- 不要把未确认项当作既定需求；6 条假设必须给验证方式。
- 不要为了凑指标改 NFR-007 的口径；对比基线必须与 Tabby 同机同场景。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`（含任务分解，接手时定位断点）
4. `docs/01-requirements.md`（S1 产物，待确认）
5. `docs/02-architecture-design.md` / `docs/03-module-design-*.md`（若已进入 S2 之后）
6. `work-log.md`（最新若干条，最新在最前）

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 未确认 |  |
| G2 设计 | 未确认 |  |
| G4 评审 | 未确认 |  |

## 9 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：日志倒序说明；G4 评审门禁；stakeholder 与确认人固定 OWNER；模板版本溯源 |
