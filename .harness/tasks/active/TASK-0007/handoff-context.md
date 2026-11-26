---
template_version: 1.1
task_id: TASK-0007
updated: 2026-11-25 20:05
stage: S5
status: in_progress
stakeholder: OWNER
resume_from: "S5/S5-05 真机复测（含 S5-06 确认子窗口）"
next_action: "OWNER 重启应用复测（含确认子窗口 TP-067 / TP-068 手工项）；通过后新会话以本文件「评审提示词」做 G4 评审"
---

# 交接摘要：S5 布局

## 1 一句话现状

S5-01 至 S5-04 已编码完成并通过静态检查与单测；确认对话框按 `DD-0001` v1.4 改走系统原生消息框（`tauri-plugin-dialog`）——v1.2 至 v1.3 两轮自建窗口实测否决（3s 延迟、Windows 假死，诊断日志实证常驻窗口隐藏页面 JS 链路不执行）；前端 14 文件 134 条、宿主 35 条用例全绿，文档与资产自检 0 error，待 OWNER 真机验收后进 G4 评审。

## 2 已完成

- S5-01：`web/src/shell/layout/tree.ts` 的切分、回收、移动、落点、比例归一、焦点循环与结构校验纯函数；`web/src/stores/layout.ts` 布局切片。
- S5-02：`TabStrip.tsx` 的切换、关闭叉（读 `ui.show_tab_close`）、中键关闭、重命名、拖拽排序、活动圆点、可疑空心环、风险图标与本地右键菜单；`sessions.ts` 增补 `algoRisk`、`suspect` 与 `rename`。
- S5-03：`drop.ts` 的 22% 内缘命中与插入序号；`LayoutView/SlotView/Resizer` 递归渲染、边缘拖拽切分、落点预览与分隔条拖动。
- S5-04：`hosts.ts` + `TerminalLayer.tsx` 用 portal 把终端钉在标签自己的宿主容器上，标签跨分屏移动不卸载 xterm；`SessionsPane.tsx` 已删除，`Shell.tsx` 改用 `LayoutView`，`ConnectionsPanel` 双击走 `layout.openTab`，`TerminalView` 关标签走 `layout.closeTab`。
- 校验：`tsc --noEmit` 零错误、`eslint .` 零 error、`vitest run` 13 个文件 118 条全绿、`vite build` 通过、`cargo check -p lithterm-app` 与 `cargo fmt --check` 通过。
- 首轮真机反馈处置：`web/dist` 原为 11:34 的旧产物，已重建并确认新 bundle 含分屏菜单文案；`crates/app/src/window.rs` 增加 `disable_drag_drop_handler()`，解掉 Windows 上 WebView2 拖放处理器吞 HTML5 拖拽的问题（范围外必要偏离）。
- 第二轮真机反馈处置：新增 `web/src/shell/menu/{menu.ts,ContextMenu.tsx}` 全局单例菜单，标签、终端、连接清单三处改走同一宿主；恢复标签双击复制与菜单「复制当前连接」；关闭项去掉红色；标签条 30 降到 26px、滚动条压到 4px 且允许标签收缩。
- 第三轮真机补充：标签条溢出时纵向滚轮转为横向位移；关闭非空分屏先弹确认（`shouldConfirmGroupClose`）；窗口关闭走 `onCloseRequested` 拦截，有会话时弹确认、确认后 `destroy`，新增 `core:window:allow-destroy` 能力；`ConfirmDialog` 从 `connections/` 上移到 `shell/ui/`。
- 第四轮（S5-06 完成）：确认类对话框改独立子窗口并编码落地——宿主 `ipc/dialog.rs`（三命令、登记表、销毁钩子）与 `window.rs` 子窗口创建，前端 `ConfirmDialogWindow` + `confirm-window` 服务 + `stores/confirm` 阻塞遮罩，三个调用方全部改走子窗口，页内 `ConfirmDialog.tsx` 删除；`DD-0001` v1.2 按 Tauri 2.12 实际 API 修正为「`parent` 父子关系 + 页面遮罩阻塞」统一口径；行为变化：连接删除等动作失败改由通知条提示。
- 第五轮（真机反馈修订）：弹窗 3s 延迟根因是每次新建渲染进程，改为常驻隐藏对话框窗口（错峰预建、`dialog:show` 唤起、`dialog_ready` 就绪显示、应答后隐藏不销毁、`Alt+F4` 后自动重建）；标题区改整窗拖动区；窗口操作全部移出 UI 线程修复 Windows 卡死；`DD-0001` 升 v1.3。

## 3 当前卡点

S5-05 复测待 OWNER 重启应用，本轮确认子窗口复测项（对应 TP-067 / TP-068 手工部分）：第二次起的弹窗无可感知延迟、标题区可拖动、父窗口指针交互被遮罩拦截、应答四路径正确、`Alt+F4` 关闭对话框后再次请求自动重建；常驻隐藏窗口的渲染进程内存增量待真机登记。`ui.show_tab_close` 的隐藏效果当期无法验证——偏好快照仍用空映射求值（`crates/app/src/lib.rs`），`config.json` 接入在 S9，该项顺延。

## 4 下一步（具体到动作）

1. 重启应用（`web/dist` 已重建、`cargo build -p lithterm-app` 已执行，直接 `cargo run` 即可）。
2. 复测原各项（拖拽、活动圆点、右键分屏、滚轮横移、分屏/窗口关闭确认）+ 确认子窗口新行为：关闭窗口与关闭分屏应快速弹出独立小窗（第二次起应即时）、标题区可拖动，确认 / 取消 / `Esc` / `Alt+F4` 四条路径应答正确。
2. `ui.show_tab_close` 本期改不了，跳过并记入顺延项；关闭叉隐藏效果待 S9 偏好接入后复验。
3. 标签 A 执行 `while true; do date; sleep 1; done`，切到标签 B 停留数秒，确认 A 的状态点右下角出现圆点且标签宽度与位置不变；切回 A 后圆点消失。
4. 从标签右键菜单四向分屏，确认焦点切换、拖动分隔条只改相邻两块；把标签拖到分屏内缘确认按落点切分，拖到中间确认并入标签条。
5. 打开足够多标签使滚动条出现，鼠标停在标签条上滚纵向滚轮，确认标签横向移动。
6. 点击分屏关闭叉，确认先弹确认框；取消后分屏仍在，确认后整屏关闭。
7. 保持至少一个会话时点窗口关闭，确认弹确认框；取消后窗口仍在，确认后窗口关闭；无关会话时直接关闭。
8. 关闭某分屏最后一个标签，确认分屏回收、相邻分屏回填；连续切分到界面无法再细分为止（目标 200 层），确认不报错。
9. 重启应用，确认回到默认单窗格、不恢复上次布局。
10. 通过后新会话按「评审提示词」做 G4；未通过的项回写工作日志并追加修复记录。

## 5 必须继承的关键决策

- 布局状态只在前端、不落盘、重启回默认单窗格（FR-017、NV-003）。
- 标签视图常驻挂载：终端视图由 `TerminalHosts` 持有，portal 固定指向标签自己的容器；切标签与跨分屏移动都不重建 xterm（L-013、L-016）。
- 标签生命周期归 `stores/sessions.ts`，布局只记录归属；关闭标签、关闭分屏、关闭其它标签都必须经 `stores/layout.ts` 派发，否则会与布局树失步。
- 空分屏由布局纯函数回收；根被删空时新建一个空分屏并显示「拖入标签或新建会话」。
- 深嵌套遍历一律显式栈，不递归；渲染可以递归，但节点用自身标识做 key。
- 标签右键菜单本轮用本地模型、键位提示留空；动作注册表与键位在 S6 统一。
- Windows 上必须关掉宿主拖放处理器（`disable_drag_drop_handler()`），否则 HTML5 拖拽不触发（L-017）。
- 右键菜单全应用单例：内容与回调解构为数据交给 `menu/menu.ts`，由 `ContextMenu` 统一渲染与关闭；任何新右键菜单都不得再自持 `menu` 状态（L-018）。
- 关闭确认先弹窗再执行：分屏关闭走 `shouldConfirmGroupClose`，窗口关闭用 `onCloseRequested` 阻止默认关闭，确认后 `destroy()`；`win.confirm_on_close` 接入前恒为「有会话必确认」。

## 6 不要做的事

- 不做面板、工具栏与状态栏改造（S7）。
- 不做动作注册表、快捷键绑定与命令面板（S6），不写死键位字符串。
- 不做多窗口与主题偏好接入（S9）；「在新窗口打开」本轮不提供。
- 不做布局持久化或恢复上次布局（明确不实现）。
- 不在组件里写死色值与像素字号，只用 `tokens.css` 的变量。
- 不改 `crates/**` 与 `ipc/session.rs`；本轮为 FR-013 拖拽破例改 `crates/app/src/window.rs` 一行，后续 crates 改动仍需先问 OWNER。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`（任务分解与验收标准）
4. `docs/01-requirements.md`（FR-012、FR-013、FR-017）
5. `docs/03-implementation-design.md`（3.4、4.3.1、4.3.2、4.3.3）
6. `work-log.md`（最新若干条）

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER / 2026-11-19（REQ-0001 v1.10，2026-11-25 增补） |
| G2 设计 | 已确认 | OWNER / 2026-11-20（DD-0001 v0.9）；2026-11-25 增补 v1.2（确认对话框子窗口）与 crates 边界破例一并由 OWNER 授权通过 |
| G4 评审 | 未确认 | 待真机验收通过后新会话评审 |

## 9 评审提示词

> 请在新会话中执行 S4 评审，不要读实现过程日志，也不要复用实现会话的上下文。

任务：`TASK-0007`（S5 布局：多标签、可嵌套分屏与标签右键菜单）。
技能与模板：`code-reviewer`、`.harness/templates/204-review.md`。

评审范围（只评审这些路径）：

- `web/src/shell/menu/menu.ts`、`ContextMenu.tsx`、`menu.test.ts`
- `web/src/shell/close-guard.ts`、`WindowCloseGuard.tsx`、`ui/ConfirmDialogWindow.tsx`、`ui/confirm-window.ts`、`close-guard.test.ts`
- `web/src/stores/confirm.ts`、`web/src/ipc/gateway.ts`（确认对话框段）、`web/src/main.tsx`（子窗口入口分支）、`web/src/shell/Shell.tsx`（ConfirmBlocker）
- `crates/app/src/ipc/dialog.rs`、`crates/app/src/window.rs`（确认子窗口创建）、`crates/app/src/lib.rs`（命令注册与销毁钩子）、`crates/app/capabilities/default.json`
- `web/src/types/generated/ConfirmPayload.ts`、`ConfirmAnswer.ts`（生成物）、`web/src/styles/shell.css` 的确认段
- `crates/app/capabilities/default.json`（`core:window:allow-destroy` 与 `confirm-*`）
- `web/src/shell/layout/tree.ts`、`drop.ts`、`hosts.ts`
- `web/src/shell/layout/{LayoutView,SlotView,TabStrip,Resizer,TerminalLayer}.tsx`
- `web/src/stores/layout.ts`、`web/src/stores/sessions.ts`（本任务新增的 `algoRisk`、`suspect`、`rename`）
- `web/src/shell/terminal/TerminalView.tsx`（本任务新增的活动标记与关闭入口）
- `web/src/shell/Shell.tsx`、`web/src/shell/connections/ConnectionsPanel.tsx`、`web/src/locales/zh-CN.json`、`web/src/styles/{tokens,shell}.css` 的对应改动
- 用例：`web/src/shell/layout/tree.test.ts`、`drop.test.ts`、`web/src/stores/layout.test.ts`
- `crates/app/src/window.rs`（仅新增的 `disable_drag_drop_handler()` 一行及其注释）

必读输入：`TASK-0007/task.md`、`TASK-0007/handoff-context.md`、`docs/01-requirements.md` 的 FR-012/FR-013/FR-017、`docs/03-implementation-design.md` 的 3.4 与 4.3.1 至 4.3.3、`.harness/standards/_common.md` 与 `js-ts.md`。

G4 判据：blocking 为 0；结论是一句 OWNER 可直接确认的话。

需一并判定的已登记偏离与待确认项：

1. `Ctrl+Shift+W` 关闭标签入口属于 S6 键位绑定，本轮由 `ui.show_tab_close` 开关、中键与标签右键菜单三条入口覆盖，判据是否接受。
2. 标签右键菜单不含「在新窗口打开」（多窗口属 S9），键位提示一律留空，是否符合 4.3.2 的本轮范围。
3. `sessions.ts` 的 `activeKey` 保留但不再是可见性来源，可见性由布局树每分屏的 `activeTab` 决定，是否需要在后续切片删除该字段。
4. `crates/app/src/window.rs` 的 `disable_drag_drop_handler()` 超出任务卡「不改 `crates/**`」的边界，是 Windows 下 HTML5 拖拽生效的必要开关；代价是宿主 `DragDropEvent` 不再触发，S8 文件拖入需另择方案。
5. `ui.show_tab_close` 的关闭叉隐藏判据本轮无法验证（偏好快照仍取空映射），顺延到 S9 接入 `config.json` 后复验。
6. 全局右键菜单宿主提前到 S5 落地（设计把「右键同源」放在 S6），S6 接动作注册表时只需替换条目来源，不再改菜单生命周期。
7. 关闭窗口确认本属 S9 的 `win.confirm_on_close`（FR-016），本轮按默认值先实现为「有会话必确认」，并为此新增 `core:window:allow-destroy` 能力；S9 接偏好时只需改判定阈值。
8. 确认子窗口（S5-06，`DD-0001` v1.2）：Tauri 2.12 无模态 API，采用三平台统一的「宿主 `parent` 父子关系 + 页面透明遮罩阻塞」口径；连接删除等动作失败由页内确认框内嵌错误改为通知条提示；子窗口创建落 `crates/**` 经 OWNER 授权破例。

产出位置：`.harness/tasks/active/TASK-0007/review.md`；复评在原文追加复核记录，不覆盖首评结论。
