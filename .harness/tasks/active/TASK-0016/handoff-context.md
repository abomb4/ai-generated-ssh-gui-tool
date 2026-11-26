---
template_version: 1.1
task_id: TASK-0016
updated: 2026-11-26 13:46
stage: S3
status: in_progress
stakeholder: OWNER
resume_from: "S4/评审（新会话）"
next_action: "新开会话，按「评审提示词」一节对 TASK-0016 做 S4 评审并产出 review.md"
---

# 交接摘要：S4 终端完善：终端全文搜索（FR-043）

## 1 一句话现状

PU-005 的编码已完成：查找条、全部命中高亮、上一个/下一个、区分大小写与关闭清除高亮均落地，静态检查与 147 条用例全绿；等 S4 评审。

## 2 已完成

- `search.ts` 与 13 条用例：快捷键识别、令牌取色、搜索选项、计数文案。
- `FindBar.tsx` 与 `TerminalView.tsx` 接线：`Ctrl+Shift+F` 打开并聚焦、输入即搜、`Enter`/`Shift+Enter`、`Aa`、`Esc` 与关闭按钮清除高亮。
- 样式与令牌：`.findbar` 系列样式，新增 `--t-find`、`--t-find-active`、`--find-w`、`--find-count-w`。
- 文案键 5 条：`term.find.placeholder`、`term.find.case`、`term.find.prev`、`term.find.next`、`term.find.close`。
- 验证：`npx tsc --noEmit` 0 error；`npx eslint .` 0 error；`npx vitest run --pool=forks --poolOptions.forks.singleFork` 147 条通过。

## 3 当前卡点

无。

## 4 下一步（具体到动作）

1. 由用户在**新会话**粘贴「评审提示词」，按 `code-reviewer` 与 `templates/204-review.md` 产出 `.harness/tasks/active/TASK-0016/review.md`。
2. 评审结论通过后更新 `task.md` 与 `PL-0001`（PU-005 移入已完成），再归档 TASK-0016。
3. 真机验收由 OWNER 按 FR-043 的验收标准走 5 处命中场景。

## 5 必须继承的关键决策

- 查找只在终端视图内实现，`Ctrl+Shift+F` 不进注册表；S6 接入动作面时收敛到 `term.find`。
- 高亮色只从 `tokens.css` 读取，组件不写字面量；浅色主题反相。
- 关闭查找条必须 `clearDecorations()`；离开 `ready` 同样收起并清除。

## 6 不要做的事

- 不做正则、全词匹配、查找历史与跨标签搜索（需求未要求）。
- 不改 `keys.ts` 的复制语义，不重构终端输入链路。
- 不在实现会话里评审自己的代码。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`（含任务分解，接手时定位断点）
4. `docs/01-requirements.md`（FR-043）
5. `docs/03-implementation-design.md`（4.3.3「其它交互」、4.3.4 的 `term.find` 行）
6. `work-log.md`（最新若干条，最新在最前）

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER / 2026-11-19 |
| G2 设计 | 已确认 | OWNER / 2026-11-23 |
| G4 评审 | 待确认 |  |

## 9 评审提示词

```text
按 .harness/skills/code-reviewer 技能对 TASK-0016 做 S4 评审，必须新开会话，不读实现过程日志。
阶段：S4。评审范围（只评这些文件，不要扩大到整个仓库）：
- web/src/shell/terminal/search.ts
- web/src/shell/terminal/search.test.ts
- web/src/shell/terminal/FindBar.tsx
- web/src/shell/terminal/TerminalView.tsx（查找相关改动）
- web/src/styles/shell.css（.findbar 系列）、web/src/styles/tokens.css（--t-find / --t-find-active / --find-w / --find-count-w）
- web/src/locales/zh-CN.json（term.find.* 五个键）
必读输入：AGENTS.md、.harness/workflow/coding.md、.harness/standards/_common.md、.harness/standards/js-ts.md、
.harness/tasks/active/TASK-0016/task.md、.harness/tasks/active/TASK-0016/handoff-context.md、
docs/01-requirements.md 的 FR-043、docs/03-implementation-design.md 的 4.3.3「其它交互」与 4.3.4 的 term.find 行。
模板与产出：.harness/templates/204-review.md，产出 .harness/tasks/active/TASK-0016/review.md。
G4 判据：blocking 数为 0，结论收敛成一句用户可确认的话。
已登记偏离，请逐条判定接受与否：
1. DD-0001 7.3 测试要点缺少 FR-043 的 TP 条目，本任务以 search.test.ts 的 13 条用例覆盖，建议由 PU-030 回写设计。
2. 动作注册表与五级按键解析在 S6（PU-013、PU-014）落地，本任务在 TerminalView 内直接识别 Ctrl+Shift+F，与 4.3.4 的最终形态存在临时差异。
3. 查找仅在会话 ready 时可用，离开 ready 自动收起并清除高亮（依据 4.3.4 动作表 term.find 的启用条件）。
4. 新增高亮与宽度令牌，浅色主题反相取值；高亮色经 getComputedStyle 读取，组件内无字面量视觉值。
```
