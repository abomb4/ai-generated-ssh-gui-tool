---
template_version: 1.1
task_id: TASK-0018
updated: 2026-11-26 19:50
stage: S3
status: in_progress
stakeholder: OWNER
resume_from: "S3/编码完成"
next_action: "新开会话按 handoff-context 的评审提示词做 S4 评审，产出 review.md"
---

# 交接摘要：S6 动作面：菜单栏渲染与四类右键菜单同源（FR-034、FR-038）

## 1 一句话现状

编码与自检完成：菜单栏、二级浮层与标签 / 分屏 / 连接 / 终端四类右键菜单全部由动作注册表生成，待 S4 评审。

## 2 已完成

- `registry.ts`：新增 `contexts` 右键归属与重复归属校验；`term.copy` 接选区启用条件；「退出」移到文件菜单末尾。
- `context.ts`：四类目标的右键模型与「动作 → 菜单条目」折算，条目只带动作标识。
- `invoke.ts`：动作分发表；已接线标签、分屏、终端与连接库的既有能力，未接线动作可判定并置灰。
- `stores/ui.ts`：连接编辑器、分组对话框与标签重命名态，供分发层与组件共用。
- `terminal/controllers.ts`：终端动作入口登记表，按焦点标签取控制器。
- `MenuBar.tsx`：六个一级菜单、二级浮层悬停展开、键位提示、勾选态与置灰。
- `TabStrip.tsx`、`ConnectionsPanel.tsx`、`TerminalView.tsx`：三处右键改走同源模型，不再各写回调与文案。
- 文案：删除被 `action.*` 取代的旧键（`session.menu.*`、`split.menu.*`、`term.menu.*`、`conn.menu.*`、`group.menu.*`、`menu.newConn`、`menu.newGroup`）。
- 缺陷修复（OWNER 试用反馈）：文件菜单「退出」无效，因 `capabilities/default.json` 缺 `core:window:allow-close`；已补权限并把关闭失败转成提示，`gen/schemas/capabilities.json` 随 `cargo check` 再生。
- 验证：`tsc --noEmit`、`eslint .` 0 error；前端 215 条用例全绿；首屏 102.3KB gzip；`cargo check -p lithterm-app -j 1` 通过。

## 3 当前卡点

无。

## 4 下一步（具体到动作）

1. 新开会话，按「评审提示词」一节做 S4 评审，产出 `review.md`。
2. blocking 为 0 后改实现计划的 PU-016 行并归档任务。

## 5 必须继承的关键决策

- 动作清单唯一来源是 `DD-0001` 4.3.4 的动作表；右键归属写成每条动作的 `contexts`，不另设映射表。
- 目标相关可用性由调用方给事实（如被右键标签能否重连），模型只折算，不读焦点状态。
- 未接线的动作置灰但不隐藏；接线由承接切片在 `invoke.ts` 补 handler。
- 菜单与右键只交出动作标识，点选统一走 `invokeAction`，不保留每项回调。
- 「退出」声明排在动作表末尾，因为声明顺序就是菜单内的顺序。

## 6 不要做的事

- 不新增第二份动作或菜单映射表；不在组件里写动作文案。
- 不在本任务实现快捷键解析、命令面板、快捷键自定义（PU-014、PU-017、PU-015）。
- 不把 `currentPlatform` 复用到按键解析。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`（含任务分解与变更记录）
4. `docs/01-requirements.md`（FR-034、FR-038）
5. `docs/03-implementation-design.md`（4.2.2、4.3.1、4.3.4）
6. `work-log.md`（最新若干条，最新在最前）

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER / 2026-11-19 |
| G2 设计 | 已确认 | OWNER / 2026-11-23 |
| G4 评审 | 待确认 |  |

## 9 评审提示词

```text
按 code-reviewer 对 TASK-0018 做 S4 评审（新会话，不读实现过程日志）。
范围：
- web/src/actions/registry.ts、menu.ts、context.ts、invoke.ts 及对应测试
- web/src/stores/ui.ts
- web/src/shell/MenuBar.tsx
- web/src/shell/menu/menu.ts、ContextMenu.tsx
- web/src/shell/terminal/controllers.ts、TerminalView.tsx
- web/src/shell/layout/TabStrip.tsx
- web/src/shell/connections/ConnectionsPanel.tsx
- web/src/styles/shell.css（菜单与右键样式段）
必读：task.md、handoff-context.md、.harness/standards/_common.md、js-ts.md、
      docs/03-implementation-design.md 的 4.2.2、4.3.1、4.3.4，docs/01-requirements.md 的 FR-034、FR-038。
判据：blocking 为 0；G4 结论须是一句 OWNER 可确认的话。
需据以判定的已登记事项：
- 未接线动作（主题、缩放、命令面板、设置、隧道、文件传输、新窗口、快速连接、移动到分组）置灰不隐藏，
  接线随承接切片补 handler。
- 标签右键标题统一取 `action.*`（如「向左分屏」），与 4.3.2「向左分屏并复制此会话」的措辞不同。
- 连接清单右键不再提供「新建连接」（按 4.3.4 动作表），入口为文件菜单与面板头部按钮。
- 分屏右键挂在标签条空白区，设计未指明触发位置。
- 终端粘贴仍为单行直写，多行确认随 PU-007。
- 「退出」修复依赖窗口 `close` 权限，评测时需重启桌面端（`pnpm tauri dev` 会重新编译宿主层）。
产出：.harness/tasks/active/TASK-0018/review.md（复评在原文追加复核记录）。
```

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-25 | 新增「评审提示词」节：开发任务收尾必须给出可直接粘贴的评审 prompt |
