---
template_version: 1.1
task_id: TASK-0016
updated: 2026-11-26 14:36
stage: S3
status: in_progress
stakeholder: OWNER
resume_from: "S4/复评（新会话）"
next_action: "新开会话，按「评审提示词」一节对 RV-0003 的整改做复评，并在 review.md 原文追加复核记录"
---

# 交接摘要：S4 终端完善：终端全文搜索（FR-043）

## 1 一句话现状

`RV-0003` 的 blocking（R-001）与 R-002、R-004 已修完，151 条用例与静态检查全绿；等新会话复评。

## 2 已完成

- R-001：删除浅色主题对 `--t-find`、`--t-find-active` 的反相覆盖；两项按固定深色终端取值（`#6b5520`、`#2b5fa8`），并在 `tokens.css` 注明终端配色在 S9 前不随界面主题走。
- R-002：`isFindChord` 改按 `KeyboardEvent.code === 'KeyF'` 判定，仅在事件没有 `code` 时回退字符键位；补非拉丁布局、`KeyV`、无 `code` 三条用例。
- R-004：`readFindColors` 改收 CSS 变量查询接口，补两条用例（逐项取色、令牌全缺退化为空串）。
- R-003 按评审选项①登记偏离：查找条状态暂留组件内，S6 收敛 `term.find` 时迁入 `useUiStore`（承接 PU-013、PU-014）。
- R-005、R-006 记入 `PL-0001` 遗留台账，承接 PU-030（回写 6.4 的 `term.*` 前缀与 7.3 的 FR-043 TP）与另开的测试基建任务。
- 验证：`tsc --noEmit`、`eslint .` 0 error；`pnpm --dir web test` 151 条通过。

## 3 当前卡点

无。

## 4 下一步（具体到动作）

1. 由用户在**新会话**粘贴「评审提示词」，复评 R-001 至 R-004 的整改，并在 `review.md` 原文追加复核记录。
2. 复评通过后由 OWNER 真机验收 FR-043（深色与浅色主题各一次、5 处命中、逐个跳转、`Aa`、关闭后高亮清除）。
3. 验收通过后把 PU-005 移入已完成并归档 TASK-0016。

## 5 必须继承的关键决策

- 终端类令牌（`--t-*`）在 S9 接入终端主题前一律取深色值，界面主题切换不反相；查找高亮只做背景，必须保证与浅色文字可辨认。
- 快捷键主键按物理键位（`KeyboardEvent.code`）判定，字符键位只作无 `code` 时的回退。
- 查找条状态暂留终端视图；S6 接入动作面时随 `term.find` 迁入 `useUiStore`。
- 关闭查找条、离开 `ready`、卸载三条路径都必须清高亮。

## 6 不要做的事

- 不要把浅色主题的高亮覆盖加回来（RV-0003 R-001 已否决）。
- 不要在本任务内安装 jsdom / testing-library 或补交互用例（R-006 另开任务）。
- 不要顺手改动 `instance.ts` 的固定深色主题（终端主题归 S9 / PU-026）。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`（含任务分解，接手时定位断点）
4. `review.md`（RV-0003 与待追加的复核记录）
5. `docs/01-requirements.md`（FR-043）
6. `docs/03-implementation-design.md`（4.3.3「其它交互」、4.3.4 的 `term.find` 行与「组合键的规范形式」）
7. `work-log.md`（最新若干条，最新在最前）

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER / 2026-11-19 |
| G2 设计 | 已确认 | OWNER / 2026-11-23 |
| G4 评审 | 待确认（RV-0003 退回后待复评） |  |

## 9 评审提示词

```text
按 .harness/skills/code-reviewer 技能对 TASK-0016 做 S4 复评（RV-0003 整改后的复核），必须新开会话，不读实现过程日志。
阶段：S4。评审范围（只评这些文件，不要扩大到整个仓库）：
- web/src/styles/tokens.css（--t-find / --t-find-active 的取值与主题覆盖策略）
- web/src/shell/terminal/search.ts（isFindChord 的物理键位判定、readFindColors 的入参形态）
- web/src/shell/terminal/search.test.ts（新增用例）
- web/src/shell/terminal/TerminalView.tsx（两处 readFindColors 调用）
- 其余文件与 RV-0003 首轮相同：FindBar.tsx、shell.css、zh-CN.json
必读输入：AGENTS.md、.harness/workflow/coding.md、.harness/standards/_common.md、.harness/standards/js-ts.md、
.harness/tasks/active/TASK-0016/task.md、handoff-context.md、review.md（RV-0003 的问题清单与偏离判定）、
docs/01-requirements.md 的 FR-043、docs/03-implementation-design.md 的 4.3.3「其它交互」、4.3.4 的 term.find 行与「组合键的规范形式」。
模板与产出：.harness/templates/204-review.md；在 .harness/tasks/active/TASK-0016/review.md 原文追加复核记录（不覆盖首轮内容）。
G4 判据：blocking 数为 0；R-001 需确认「终端高亮不随界面主题反相」后深色文字可辨认，R-002 需确认物理键位判定与回退路径，R-004 需确认取色用例覆盖正常与缺失两条路径。
本轮整改说明，请据此判定：
1. R-001 采用评审选项①：删除浅色覆盖，--t-find 取 #6b5520、--t-find-active 取 #2b5fa8，两者按固定深色终端取值；设计回写（4.3.3 或 4.3.7 的令牌取用说明）登记在 PL-0001 台账，承接 PU-030，未在本轮改动已确认的 DD-0001。
2. R-002：FindChord 增加 code，判定改为 code === 'KeyF'，仅在 code 为空串时回退 key.toLowerCase() === 'f'。
3. R-003 按评审选项①登记偏离（task.md 变更记录 + PL-0001 台账），S6 迁入 useUiStore，承接 PU-013、PU-014。
4. R-005、R-006 登记在 PL-0001 台账承接 PU-030 与测试基建任务，本任务不扩范围。
```
