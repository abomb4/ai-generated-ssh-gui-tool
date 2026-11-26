---
template_version: 1.1
task_id: TASK-0017
updated: 2026-11-26 16:40
stage: S3
status: in_progress
stakeholder: OWNER
resume_from: "S3/S4 评审"
next_action: "新开会话，按 handoff-context.md「评审提示词」对 TASK-0017 做 S4 评审"
---

# 交接摘要：S6 动作面：动作注册表与菜单模型（FR-034、FR-038）

## 1 一句话现状

S3 编码完成：72 条动作声明、六个菜单的模型与 26 条用例落地，静态检查全绿；等 S4 新会话评审。

## 2 已完成

- `web/src/actions/registry.ts`：动作类型、72 条声明、动作域到菜单映射、声明级校验与模块加载断言。
- `web/src/actions/menu.ts`：六个一级菜单、直接条目与二级子菜单、启用与勾选态、按平台取键位。
- `web/src/locales/zh-CN.json`：81 条 `action.*` 与 `menu.sub.*` 文案键；`web/src/locales/index.ts` 新增 `hasMessage`。
- 用例 26 条：`registry.test.ts` 17 条、`menu.test.ts` 9 条，覆盖 TP-034。
- 验证：`tsc --noEmit` 与 `eslint .` 0 error，前端 177 条用例全绿。

## 3 当前卡点

无。

## 4 下一步（具体到动作）

1. 新开会话执行 S4 评审，按第「评审提示词」节的提示词。
2. 评审通过后运行 `python .harness/scripts/archive-task.py TASK-0017` 归档，并把 `PL-0001` 的 PU-013 移入已完成。
3. 下一个单元取 PU-016（菜单与右键菜单同源），它直接消费本任务的注册表与菜单模型。

## 5 必须继承的关键决策

- 动作清单以 `DD-0001` 4.3.4 的动作表为唯一来源，标题键统一 `action.<动作 ID>`。
- 六个菜单顺序固定为文件、编辑、视图、会话、窗口、帮助；直接条目在子菜单之前。
- 出厂绑定只用 `Ctrl+Shift`、`Ctrl+Alt`、`F1` 至 `F12` 与平台键，唯一裸 `Ctrl` 是 `term.copy` 的 `Ctrl+C`。
- 平台键位用 `platformCombos` 表达，`win.close-window` 在 Windows / Linux 为 `Alt+F4`、macOS 为 `Meta+W`。

## 6 不要做的事

- 不在本任务渲染菜单或改 `MenuBar.tsx`（PU-016）。
- 不实现组合键归一与解析（PU-014）；本任务只做声明级写法校验。
- 不把右键专属动作塞进一级菜单。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`（含任务分解）
4. `docs/01-requirements.md`（FR-034、FR-038）
5. `docs/03-implementation-design.md`（4.2.2、4.3.4、TP-034）
6. `work-log.md`（最新若干条）

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER / 2026-11-19 |
| G2 设计 | 已确认 | OWNER / 2026-11-23 |
| G4 评审 | 待确认 |  |

## 9 评审提示词

```text
按 code-reviewer 技能对 TASK-0017 做 S4 评审，使用 templates/204-review.md 模板。
范围：
- web/src/actions/registry.ts
- web/src/actions/registry.test.ts
- web/src/actions/menu.ts
- web/src/actions/menu.test.ts
- web/src/locales/index.ts、web/src/locales/zh-CN.json（仅本次新增键）
必读：.harness/tasks/active/TASK-0017/task.md、handoff-context.md、standards/_common.md、standards/js-ts.md、
docs/03-implementation-design.md 的 4.2.2 与 4.3.4、REQ-0001 的 FR-034 与 FR-038、TP-034。
判据：blocking 为 0，结论须是一句 OWNER 可确认的话。
已登记的偏离与待确认项，请逐条判定是否接受：
1. `enabled_when` / `checked_when` 只实现当前状态切片能判定的部分（标签、分屏、会话相位、主题、缩放）；
   焦点、选区、面板与工具栏状态留到 PU-016 与 S7，不视为缺失。
2. `DD-0001` 4.3.4 的映射表写 `app` 域落在「文件、帮助」，但动作表里 `app.command-palette` 落在「视图」；
   实现按动作表逐条落位，校验只要求「每个域至少落在某个一级菜单」，请判定是否需要回写设计（若需要，登记到 PU-030）。
3. `win.close-window` 的 `Alt+F4` / `Cmd+W` 用 `platformCombos` 表达，属声明级平台注入，未实现平台探测的宿主注入。
产出：.harness/tasks/active/TASK-0017/review.md。
角色分离：新会话、不读 work-log.md 的实现过程日志。
```
