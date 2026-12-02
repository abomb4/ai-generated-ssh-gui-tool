---
template_version: 1.0
task_id: TASK-0028
updated: 2026-12-02 20:45
stage: S4
status: in_progress
stakeholder: OWNER
resume_from: "S4/复评完成（blocking 0），RR-01 已整改，待 OWNER 确认"
next_action: "OWNER 一句确认同时覆盖 G4 与 DD-0001 v1.7 / v1.8 / v1.9 的 G2；随后更新 confirmed_commit/at，plan-edit finish 两个单元并归档"
---

# 交接摘要：S7 工具栏容器与状态栏（PU-021）

## 1 一句话现状

`RV-0014` 复评完成：6 条 minor 全部关闭、新增 RR-01 已整改、D-004 已接受，blocking 0；只差 OWNER 一句确认（G4 + G2 v1.7 / v1.8 / v1.9）。

## 2 已完成

- 工具栏状态、五个动作接线、标题与右键菜单、拖拽换序、锁定、默认停靠底部、28px 紧凑行与展开浮层。
- `DD-0001` 升至 v1.8：4.3.5 工具栏交互、默认停靠与发送记录可疑标注均已回写。
- `RV-0014` 的 R-001 至 R-006 整改：动作层 6 条用例、三处追溯修正、右键菜单改由注册表 `submenuItems('toolbar')` 派生、输入区放行原生右键、工具栏常驻挂载（停靠/显隐不丢草稿）、计划剩余判据回写。
- OWNER 复验反馈补修：WebView2 默认右键菜单在应用内不可用，发送框右键改为应用自己的复制 / 剪切 / 粘贴 / 全选（`DD-0001` v1.9，新增 `D-004`）。
- 验证：tsc / eslint 0 error；vitest 34 文件 389 条通过；build 成功；首屏 121.1KB gzip。

## 3 当前卡点

`DD-0001` v1.7 / v1.8 的增量尚未由 OWNER 确认 G2；按 `RV-0014` 结论，G4 与 G2 必须同批确认，否则不得归档。

## 4 下一步（具体到动作）

1. OWNER 回执一句确认，同时覆盖 `RV-0013` / `RV-0014` 的 G4 与 `DD-0001` v1.7 / v1.8 / v1.9 的 G2。
2. 更新 `DD-0001` 的 `confirmed_commit` / `confirmed_at`（锚定含 v1.9 的提交）。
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
| G2 设计 | 待确认（`DD-0001` v1.7 / v1.8 / v1.9 增量） |  |
| G4 评审 | 通过待确认（`RV-0014` 复核，blocking 0） |  |

## 9 评审提示词

```text
无：复评已完成（RV-0013 / RV-0014 复核记录，blocking 0），等待 OWNER 同批确认 G4 与 G2。
```

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：日志倒序说明；G4 评审门禁；stakeholder 与确认人固定 OWNER；模板版本溯源 |
| 1.1 | 2026-11-25 | 新增「评审提示词」节：开发任务收尾必须给出可直接粘贴的评审 prompt |
