---
template_version: 1.0
task_id: TASK-0028
updated: 2026-12-02 20:15
stage: S4
status: in_progress
stakeholder: OWNER
resume_from: "S4/评审通过，minor 已整改，待复评复核与 OWNER 确认"
next_action: "复评会话在 RV-0014 追加本批整改的复核记录；OWNER 同批确认 G4 与 DD-0001 v1.7/v1.8 的 G2 增量后归档"
---

# 交接摘要：S7 工具栏容器与状态栏（PU-021）

## 1 一句话现状

`RV-0014` 给出通过（blocking 0，minor 6）；6 条 minor 已全批整改并通过全量检查，待复评追加复核记录与 OWNER 同批确认 G4 / G2。

## 2 已完成

- 工具栏状态、五个动作接线、标题与右键菜单、拖拽换序、锁定、默认停靠底部、28px 紧凑行与展开浮层。
- `DD-0001` 升至 v1.8：4.3.5 工具栏交互、默认停靠与发送记录可疑标注均已回写。
- `RV-0014` 的 R-001 至 R-006 整改：动作层 6 条用例、三处追溯修正、右键菜单改由注册表 `submenuItems('toolbar')` 派生、输入区放行原生右键、工具栏常驻挂载（停靠/显隐不丢草稿）、计划剩余判据回写。
- OWNER 复验反馈补修：WebView2 默认右键菜单在应用内不可用，发送框右键改为应用自己的复制 / 剪切 / 粘贴 / 全选（`DD-0001` v1.9，新增 `D-004`）。
- 验证：tsc / eslint 0 error；vitest 34 文件 389 条通过；build 成功；首屏 121.1KB gzip。

## 3 当前卡点

`DD-0001` v1.7 / v1.8 的增量尚未由 OWNER 确认 G2；按 `RV-0014` 结论，G4 与 G2 必须同批确认，否则不得归档。

## 4 下一步（具体到动作）

1. 复评会话按「评审提示词」在 `RV-0013` 与 `RV-0014` 追加复核记录。
2. OWNER 回执「G4 与设计变更确认」。
3. 用 `plan-edit.py finish` 关单 `PU-020` / `PU-021`，再 `archive-task.py` 归档两个任务。

## 5 必须继承的关键决策

- 工具栏状态归 `usePanelStore`，只按运行期记忆；两行常驻挂载，隐藏与停靠只改 CSS。
- 右键菜单由注册表 `view › toolbar` 派生，与菜单栏同源。
- 默认停靠底部、锁定、顺序为命令发送在上。
- 展开浮层不改变终端尺寸，焦点离开或 `Esc` 收回。
- 发送栏忙碌期只读，只清空已提交文本。

## 6 不要做的事

- 不把工具栏状态落盘。
- 不改状态栏字段顺序。
- 不重复评审整个特性，只复核本批整改点。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`
4. `docs/03-implementation-design.md`（4.3.5、v1.8 变更记录）
5. `review.md`（`RV-0014`，含 6 条 minor）
6. `work-log.md`（最新若干条）

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER |
| G2 设计 | 待确认（`DD-0001` v1.7 / v1.8 增量） |  |
| G4 评审 | 通过待确认（`RV-0014`，blocking 0） |  |

## 9 评审提示词

```text
按 code-reviewer 技能对 TASK-0027 与 TASK-0028 的整改批次做复评，不重开评审。

输入：.harness/tasks/active/TASK-0027/review.md（RV-0013）与 .harness/tasks/active/TASK-0028/review.md（RV-0014）、
两个任务的 task.md 与 handoff-context.md、docs/03-implementation-design.md 的 4.3.5 与 v1.7 / v1.8 变更记录、
本批改动：web/src/shell/SendBar.tsx、QuickBar.tsx、ToolbarHost.tsx、Shell.tsx、
web/src/actions/menu.ts、registry.ts、invoke.ts、web/src/stores/sendlog.test.ts、
web/src/actions/registry.test.ts、web/src/actions/invoke.test.ts、
web/src/styles/shell.css、base.css、tokens.css、web/src/stores/panels.ts。

逐条复核并给出「已关闭 / 未关闭」：
- RV-0013 R-001 忙碌期输入与清空边界；R-002 样式追溯；R-003 记录切片用例；R-004 快捷命令加载失败提示。
- RV-0014 R-001 动作层用例；R-002 三处追溯；R-003 右键菜单第二份清单；R-004 输入区右键；
  R-005 停靠切换或隐藏整行丢草稿；R-006 计划剩余判据回写。
- 另请判定 D-004：原生右键不可用，改为应用内文本菜单（`web/src/actions/text-menu.ts`、`text-edit.ts`）。

判据：复核后 blocking 仍为 0，结论写成 OWNER 可确认的一句话；G4 与 DD-0001 v1.7 / v1.8 的 G2 增量同批确认。
产出：在两份 review.md 原文追加「复核记录」，不覆盖初稿；不读 work-log.md 的实现过程日志，复评必须是新会话。
```

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：日志倒序说明；G4 评审门禁；stakeholder 与确认人固定 OWNER；模板版本溯源 |
| 1.1 | 2026-11-25 | 新增「评审提示词」节：开发任务收尾必须给出可直接粘贴的评审 prompt |
