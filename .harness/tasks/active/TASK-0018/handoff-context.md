---
template_version: 1.1
task_id: TASK-0018
updated: 2026-11-27 09:20
stage: S3
status: in_progress
stakeholder: OWNER
resume_from: "S3/按 RV-0005 整改完成"
next_action: "新开会话做复评，在 review.md 追加复核记录；blocking 为 0 后改 PU-016 行并归档"
---

# 交接摘要：S6 动作面：菜单栏渲染与四类右键菜单同源（FR-034、FR-038）

## 1 一句话现状

`RV-0005` 的 R-001（blocking）与 R-002 至 R-008 已全部整改：右键成员只由注册表 `contexts` 声明、菜单模型只排序，并有集合相等断言；待复评。

## 2 已完成

- `registry.ts`：`contexts` 生效为唯一成员来源，新增「至少一个入口」校验与重复归属校验；`split.*` 四向补 `tab`；连接行与分组行拆成 `connection` / `group` 两个目标；`sftp.*` 七条补 `file` 归属；`term.copy` 接选区启用条件；「退出」移到文件菜单末尾。
- `context.ts`：五类目标（标签、分屏、连接行、分组行、终端）按注册表过滤成员、按顺序数组排序；条目只带动作标识。
- `invoke.ts`：动作分发表；已接线标签、分屏、终端与连接库的既有能力，未接线动作可判定并置灰。
- `stores/ui.ts`：连接编辑器、分组对话框与标签重命名态，供分发层与组件共用。
- `terminal/controllers.ts`：终端动作入口登记表，按焦点标签取控制器。
- `MenuBar.tsx`：六个一级菜单、二级浮层悬停展开、键位提示、勾选态与置灰。
- `TabStrip.tsx`、`ConnectionsPanel.tsx`、`TerminalView.tsx`：三处右键改走同源模型；连接树根层右键只挂在树容器，搜索框恢复原生文本菜单。
- 缺陷修复（OWNER 试用反馈）：文件菜单「退出」无效，因 `capabilities/default.json` 缺 `core:window:allow-close`；已补权限并把关闭失败转成提示。
- 验证：`tsc --noEmit`、`eslint .` 0 error；前端 232 条用例全绿；首屏 102.3KB gzip；`cargo check -p lithterm-app -j 1` 通过。

## 3 当前卡点

无。R-001 已关闭：成员只由 `ACTION_DESCRIPTORS.contexts` 决定，`context.test.ts` 逐一断言五类目标的成员集合与声明集合相等。

## 4 下一步（具体到动作）

1. 新开会话做复评，在 `review.md` 原文追加复核记录（重点 R-001，另核对 R-002 至 R-008 是否关闭）。
2. blocking 为 0 后改实现计划的 PU-016 行，并用 `archive-task.py` 归档。

## 5 必须继承的关键决策

- 动作清单唯一来源是 `DD-0001` 4.3.4 的动作表；右键归属写成每条动作的 `contexts`，不另设映射表。
- `context.ts` 的顺序数组只决定显示次序；成员一律从注册表过滤，顺序表缺项时保留声明次序。
- 连接行用 `connection` 目标，分组行与连接树空白区用 `group` 目标，空白区由事实把重命名与删除置灰。
- 目标相关可用性由调用方给事实（如被右键标签能否重连），模型只折算，不读焦点状态。
- 未接线的动作置灰但不隐藏；接线由承接切片在 `invoke.ts` 补 handler。
- 菜单与右键只交出动作标识，点选统一走 `invokeAction`，不保留每项回调。
- 「退出」声明排在动作表末尾，因为声明顺序就是菜单内的顺序。

## 6 不要做的事

- 不新增第二份动作或菜单映射表；不在组件里写动作文案。
- 不把顺序数组当成成员表使用；新增右键成员只改注册表 `contexts`。
- 不在本任务实现快捷键解析、命令面板、快捷键自定义（PU-014、PU-017、PU-015）。
- 不把 `currentPlatform` 复用到按键解析。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`（含任务分解与变更记录）
4. `review.md`（`RV-0005` 问题清单）
5. `docs/01-requirements.md`（FR-034、FR-038）
6. `docs/03-implementation-design.md`（4.2.2、4.3.1、4.3.4）
7. `work-log.md`（最新若干条，最新在最前）

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER / 2026-11-19 |
| G2 设计 | 已确认 | OWNER / 2026-11-23 |
| G4 评审 | 未通过，待复评（`RV-0005`：blocking 1 已整改、minor 7 已整改） | code-reviewer / 2026-11-26 |

## 9 评审提示词

```text
按 code-reviewer 对 TASK-0018 做 S4 复评（新会话，不读实现过程日志）。
范围：
- web/src/actions/registry.ts、menu.ts、context.ts、invoke.ts 及对应测试
- web/src/stores/ui.ts
- web/src/shell/MenuBar.tsx
- web/src/shell/menu/menu.ts、ContextMenu.tsx
- web/src/shell/terminal/controllers.ts、TerminalView.tsx
- web/src/shell/layout/TabStrip.tsx
- web/src/shell/connections/ConnectionsPanel.tsx
- web/src/styles/shell.css（菜单与右键样式段）
必读：task.md、handoff-context.md、review.md（RV-0005）、.harness/standards/_common.md、js-ts.md、
      docs/03-implementation-design.md 的 4.2.2、4.3.1、4.3.4，docs/01-requirements.md 的 FR-034、FR-038。
判据：blocking 为 0；G4 结论须是一句 OWNER 可确认的话。
复核重点：R-001 是否已收敛为「注册表 contexts 唯一成员来源」，context.test.ts 是否对五类目标做集合相等断言。
需据以判定的已登记事项：
- 未接线动作 44 条（72 条中已接线 28 条）置灰不隐藏，承接单元已在 PL-0001 台账逐组点名。
- 标签右键标题统一取 `action.*`（如「向左分屏」），与 4.3.2「向左分屏并复制此会话」的措辞不同。
- 连接行右键不含「新建连接」与分组类动作；分组行与连接树空白区用 `group` 目标，空白区把重命名与删除置灰。
- 分屏右键挂在标签条空白区，设计未指明触发位置。
- `sftp.*` 七条已声明 `contexts: ['file']`，文件列表右键渲染随 S8（PU-023）。
- 终端粘贴仍为单行直写，多行确认随 PU-007。
- 「退出」修复依赖窗口 `close` 权限，复评时如需真机验证需重启桌面端。
产出：在 .harness/tasks/active/TASK-0018/review.md 原文追加复核记录，不改写原问题条目。
```

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-25 | 新增「评审提示词」节：开发任务收尾必须给出可直接粘贴的评审 prompt |
