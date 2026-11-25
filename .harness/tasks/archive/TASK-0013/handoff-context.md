---
template_version: 1.0
task_id: TASK-0013
updated: 2026-11-25 15:45
stage: S2
status: archived
stakeholder: OWNER
resume_from: "S2-04 G2 确认"
next_action: "请求 OWNER 对 ARCH-0001 v1.10 与 DD-0001 v1.0 一并做 G2 确认；确认后置 confirmed、跑 doc-lint --gate、归档两个设计任务"
---

# 交接摘要：状态栏总内存的实现设计增量

## 1 一句话现状

`DD-0001` v1.0 已完成采样模块、事件、状态栏与测试要点，与架构 v1.10 一起等待 G2 确认。

## 2 已完成

- 新增 4.2.4「进程内存采样（CMP-013）」：单实例、5 秒、可见性门控、Windows 归属与私有工作集、Linux/macOS 预留与 `unsupported`、失败限流。
- `MemorySnapshot` 入共享模型；2.2 补 `platform/memory/`，2.3 补 `webview2-com` 与 `windows-sys`。
- `API-116 app:mem` 与 `API-117 useMemStore`；4.3.1 增 `mem` 切片，4.3.5 补状态栏内存项、悬停分项与连续 6 次失败置灰；6.4 补六个文案键。
- TP-063 ~ TP-066、S10 切片、边界值台账与 FR-037、FR-059、FR-060 追溯；三文档 `doc-lint` 草稿模式 0 error。

## 3 当前卡点

等待 G2 确认；G2 未通过前不得开编码任务。

## 4 下一步（具体到动作）

1. 请 `OWNER` 确认 `ARCH-0001` v1.10 与 `DD-0001` v1.0。
2. 确认后两个文档置 `status: confirmed`，运行 `doc-lint --gate` 并确保 0 error。
3. 用 `archive-task.py` 归档 TASK-0012 与 TASK-0013。
4. 按 S10 切片开编码任务：只实现 Windows 采样与状态栏，Linux 与 macOS 落地 `unsupported` 占位。

## 5 必须继承的关键决策

- 事件由宿主按 5 秒推送，带 `status`、`platform_supported`、分项与进程数；前端只做展示与连续失败计数。
- 全部窗口最小化/隐藏时宿主暂停采样，恢复可见立即推送一帧。
- Windows 私有工作集按进程求和；外部 WebView2 应用不计入；不引入 `sysinfo`。
- 非 Windows 返回 `unsupported`，前端显示「不支持统计」。

## 6 不要做的事

- 不在前端用 Web API 估算内存；不新增配置键或设置项。
- 不把 Linux/macOS 写成「已实现」；不按进程名统计全系统 WebView2 进程。
- 不在 G2 确认前写业务代码。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`
4. `docs/01-requirements.md`（FR-059、FR-060）
5. `docs/02-architecture-design.md`（7.8、ADR-019）
6. `docs/03-implementation-design.md`（4.2.4、4.3.5、API-116、TP-063 ~ TP-066、S10）
7. `work-log.md`

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认（REQ-0001 v1.11） | OWNER / 2026-11-25 |
| G2 设计 | 已确认（ARCH-0001 v1.10、DD-0001 v1.0） | OWNER / 2026-11-25 |
| G4 评审 | 未开始 |  |
| G5 归档 | 已确认 | OWNER / 2026-11-25 |

## 9 评审提示词

无（非编码任务）。

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：日志倒序说明；G4 评审门禁；stakeholder 与确认人固定 OWNER；模板版本溯源 |
| 1.1 | 2026-11-25 | 新增「评审提示词」节：开发任务收尾必须给出可直接粘贴的评审 prompt |
