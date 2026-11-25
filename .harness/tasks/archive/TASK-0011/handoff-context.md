---
template_version: 1.0
task_id: TASK-0011
updated: 2026-11-25 15:04
stage: S1
status: archived
stakeholder: OWNER
resume_from: "S1 已完成，待归档"
next_action: "运行 G1 门禁校验并归档本任务；随后新建 S2 设计任务"
---

# 交接摘要：状态栏内存占用需求

## 1 一句话现状

需求变更已回写 `REQ-0001` v1.11（review），四轮追问结论全部落地，等待 `OWNER` 做 G1 确认。

## 2 已完成

- 四轮追问（Q-050 ~ Q-058）确认口径、展示、刷新、降级、平台范围、优先级与开销要求。
- 新增 FR-059（统计与展示）、FR-060（非 Windows 表现）、SC-011；FR-037 状态栏字段补「总内存」。
- 新增 NFR-031（采样开销）、NFR-032（平台覆盖）、NFR-033（口径单一来源）、C-010（三平台设计范围）、C-011（macOS 私有符号降级）、A-007 ~ A-009 与「内存采样快照」数据项。
- `doc-lint` 草稿模式 0 error；`docs/README.md` 状态同步为 review。

## 3 当前卡点

G1 未确认，禁止进入 S2 设计。`harness-check` 现有 7 个 GRP-001，原因是 `ARCH-0001` 尚未覆盖新增 FR-059、FR-060、NFR-031 ~ NFR-033、C-010、C-011；这是 G1 前的预期状态，由 G2 前的架构设计任务补齐。

## 4 下一步（具体到动作）

1. 请 `OWNER` 确认 `REQ-0001` v1.11 是否可作为新基线（重点：私有工作集口径、5 秒刷新、悬停分项、非 Windows「不支持统计」）。
2. 确认后把 frontmatter 置 `status: confirmed`、更新 `confirmed_at`，运行 `python .harness/scripts/doc-lint.py --gate` 并确保 0 error。
3. 按 `archive-task.py` 归档 TASK-0011，另开 S2 架构设计任务：三平台归属方案与降级路径、内存采样 IPC 与状态栏数据流。
4. 架构 G2 通过后再开实现设计任务，最后开 Windows 编码任务（Linux 与 macOS 只留实现位置）。

## 5 必须继承的关键决策

- 指标口径：私有工作集，与 Windows 任务管理器「内存」列一致；后续平台取各自最接近的口径，不承诺跨平台可比。
- 统计范围：宿主进程 + 归属本应用的 WebView 进程；Windows 以 WebView2 同一用户数据目录返回的全部进程为准，不含系统其它 WebView2 应用。
- 展示：状态栏末尾、标题「总内存」、固定 MB 一位小数；悬停显示主进程、WebView 合计与进程数。
- 刷新：固定 5 秒、常显不可关；全部窗口最小化或隐藏时暂停，恢复可见立即刷新。
- 降级：连续 6 次采样失败保留上次值并置灰，悬停提示「内存读取失败」；Linux 与 macOS 首版显示「不支持统计」。
- 验收：与 NFR-006、NFR-007 共用同一统计实现，与任务管理器同一时刻对照误差 ≤ 5% 或 ≤ 10MB。

## 6 不要做的事

- 不要在 G1 确认前改 `docs/02-architecture-design.md` 或 `docs/03-implementation-design.md`。
- 不要在需求文档中写 `sysinfo`、`webview2-com`、Responsibility API 等选型结论。
- 不要把系统其它 WebView2 应用进程计入，也不要按窗口分摊内存。
- 不要新增设置项或配置键（刷新间隔与开关已明确不做）。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`（含任务分解，接手时定位断点）
4. `docs/01-requirements.md`（重点：3.1、SC-011、FR-037、FR-059、FR-060、NFR-031 ~ NFR-033、C-010、C-011、A-007 ~ A-009、Q-050 ~ Q-058）
5. `docs/02-architecture-design.md`（G1 后改「需求追溯」「非功能需求落实」「约束落实」）
6. `work-log.md`（最新若干条，最新在最前）

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认（REQ-0001 v1.11） | OWNER / 2026-11-25 |
| G2 设计 | 未开始 |  |
| G4 评审 | 未开始 |  |
| G5 归档 | 已确认 | OWNER / 2026-11-25 |

## 9 评审提示词

无（非编码任务）。

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：日志倒序说明；G4 评审门禁；stakeholder 与确认人固定 OWNER；模板版本溯源 |
| 1.1 | 2026-11-25 | 新增「评审提示词」节：开发任务收尾必须给出可直接粘贴的评审 prompt |
