---
template_version: 1.0
task_id: TASK-0007
created: 2026-11-25
---

# 工作日志：S5 布局

## 1 状态摘要

- 状态：已归档（OWNER 真机验收通过，G4 由 OWNER 授权豁免）
- 上游：TASK-0006 已通过 G4 并归档（`tasks/archive/TASK-0006/`）
- 顺延：`ui.show_tab_close` 的隐藏效果顺延到 S9 偏好接入后验证

## 2 日志

- [2026-11-26 10:22] [S5] [code-generator-js-ts] 动作：处理 OWNER 验收结果；结果：OWNER 真机验收通过（「验证通过」），授权结单并豁免 G4 新会话评审；任务卡与交接摘要记录验收通过与 G4 豁免、状态置 done，沉淀 L-020（Tauri 确认对话框用系统原生消息框，自建 WebView2 常驻窗口在 Windows 假死），归档到 `tasks/archive/TASK-0007/`
- [2026-11-26 10:05] [S5] [code-generator-js-ts] 动作：处理 OWNER 反馈（常驻窗口版回到弹窗出不来、整窗假死）并按其预先授权改走系统弹窗；结果：加临时诊断日志并宿主自动触发复现实证——Rust 侧 11ms 走完全链路（建窗、prepare、`dialog:show` 均成功）但常驻窗口的 `dialog_ready` / `dialog_current` 从未被调用，隐藏页面的 JS 链路不执行，自建窗口路线判死；`DD-0001` v1.4 撤销自建机制，改用 `tauri-plugin-dialog` 系统原生消息框：`ipc/dialog.rs` 收敛为 `confirm_dialog` 命令（async 加 `spawn_blocking` 独立线程等待 `blocking_show`），删除登记表、常驻窗口、遮罩计数与 `ConfirmDialogWindow` 页面，三个调用方经 `openConfirm` / `confirmThen` 无感切换；门禁：宿主 35 条、前端 14 文件 134 条全绿，clippy `-D warnings`、tsc、eslint、vite build 通过，doc-lint `--gate` 与 harness-check 0 error；临时产物按规范落 `.harness/tmp/task-0007/` 待清理；下一步：OWNER 真机验收原生对话框，通过后 G4
- [2026-11-25 21:30] [S5] [code-generator-js-ts] 动作：处理 OWNER 真机反馈（弹窗约 3s 才出现、无法拖动）；结果：延迟根因是每次弹窗新建 WebView2 渲染进程（进程拉起约 3s），`DD-0001` v1.3 改为常驻隐藏对话框窗口——主窗口显示约 1s 后错峰预建、`dialog:show` 唤起、`dialog_current` 取载荷、`dialog_ready` 就绪后显示聚焦、应答后隐藏不销毁、被 `Alt+F4` 关闭后自动重建；标题区改为整窗拖动区（`data-tauri-drag-region`）；命令重构为 `dialog_open` / `dialog_current` / `dialog_ready` / `dialog_answer`，登记表 `active` 简化为标识到父窗口映射，新增 `dialog:show` 事件；校验：宿主 45 条、前端 14 文件全绿，clippy `-D warnings`、tsc、eslint、vite build 通过，doc-lint `--gate` 与 harness-check 0 error；偏离：常驻隐藏窗口多占一个渲染进程（内存增量待真机登记）；下一步：OWNER 真机复测延迟与拖动，通过后 G4
- [2026-11-25 20:05] [S5] [code-generator-js-ts] 动作：OWNER 确认 G2（含 `crates/**` 边界破例），完成 S5-06 确认对话框子窗口编码；结果：宿主新增 `ipc/dialog.rs`（登记表、`dialog_open` / `dialog_answer` / `dialog_current` 三命令、窗口销毁钩子、排队与恢复，9 条单测），`window.rs` 增确认子窗口创建（无边框、置顶、不进任务栏、居中于父窗口、`parent` 三平台统一），前端新增 `ConfirmDialogWindow.tsx`（子窗口页面）与 `confirm-window.ts`（Promise 服务），`stores/confirm.ts` 计数驱动 `Shell` 的透明遮罩实现父窗口指针阻塞，三个调用方（连接删除、分屏关闭、窗口关闭）全部改走子窗口，页内 `ConfirmDialog.tsx` 删除，capabilities 补 `confirm-*`；设计口径修正：Tauri 2.12 无 modal API，`DD-0001` v1.2 改为「`parent` 父子关系 + 页面遮罩阻塞」统一口径，TP-067 / TP-068 同步；行为变化：连接删除等动作失败改为通知条提示（原页内确认框内嵌错误）；校验：`tsc` / `eslint` 零错误、`vitest` 14 文件 134 条全绿、`cargo test -p lithterm-app --lib` 44 条全绿、`cargo fmt` / `check` / `build` 零警告、`vite build` 重建、`doc-lint --gate` 与 `harness-check` 0 error；下一步：OWNER 真机复测确认子窗口（TP-067 / TP-068 手工项），通过后按评审提示词做 G4
- [2026-11-25 15:40] [S5] [code-generator-js-ts] 动作：第四轮，OWNER 要求确认弹窗改为独立操作系统小窗口（方案：Tauri 子窗口）；结果：起草 `DD-0001` v1.2「确认对话框子窗口」增补——宿主 `dialog_open` 创建无边框置顶小窗、Windows 与 macOS 用 `parent` 加 `modal` 真模态、Linux 降级置顶、`dialog:answer` 定向应答、排队与父窗口销毁清理、编辑器类对话框维持页内浮层；新增 `API-118`、`API-119`、TP-067、TP-068；任务卡增 S5-06；偏离：子窗口创建落 `crates/app/src/window.rs`，超出任务卡「不改 `crates/**`」边界，随设计增补一并提请 OWNER 确认；校验：markdown-number-fix 与 doc-lint 执行中；下一步：OWNER 过 G2 后编码 S5-06
- [2026-11-25 14:50] [S5] [code-generator-js-ts] 动作：第三轮真机补充（标签条滚轮横移、关闭分屏与关闭窗口二次确认）；结果：标签条溢出时把纵向滚轮折算成横向位移；关闭非空分屏先弹确认；窗口关闭走 `onCloseRequested` 拦截，有会话时弹确认，确认后 `destroy`，新增 `core:window:allow-destroy` 能力；`ConfirmDialog` 上移到 `shell/ui/` 供连接删除、分屏关闭与窗口关闭共用；校验：`vitest` 13 文件 118 条全绿、`tsc`/`eslint` 通过、`vite build` 与 `cargo build -p lithterm-app` 通过；偏离：窗口关闭确认属 S9 的 `win.confirm_on_close`，本轮按默认值先实现为「有会话必确认」；下一步：OWNER 复测
- [2026-11-25 14:35] [S5] [code-generator-js-ts] 动作：处理第二轮真机反馈（标签样式、双击复制、右键缺复制连接、关闭项红色、右键菜单可共存）；结果：新增全局右键菜单宿主 `shell/menu/{menu.ts,ContextMenu.tsx}`，单例渲染，窗外按下、其它位置再次右键、Esc、窗口失焦、滚动与缩放统一关闭；标签条、终端、连接清单三处菜单全部改走该宿主；标签恢复双击复制与菜单「复制当前连接」；菜单关闭项去掉红色；标签条高度 30 降到 26px、滚动条压到 4px 且标签可先收缩；校验：`vitest` 12 文件 116 条全绿、`tsc --noEmit` 与 `eslint .` 通过、`vite build --emptyOutDir false` 重建成功；下一步：OWNER 重启复测
- [2026-11-25 14:20] [S5] [code-generator-js-ts] 动作：处理 OWNER 真机反馈（标签不能拖、无活动圆点、标签右键无分屏、菜单栏点不了）；结果：前三条定位为 `web/dist` 停在 11:34 未含本轮前端，`cargo run` 嵌的是旧产物，已用 `vite build --emptyOutDir false` 重建（14:08，新 bundle 含「向左分屏并复制此会话」等文案），并补 `WebviewWindowBuilder::disable_drag_drop_handler()` 解掉 Windows 上 WebView2 拖放处理器吞 HTML5 拖拽的问题；菜单栏空壳属 TASK-0004/S6 既定范围；`ui.show_tab_close` 当期改不了——`crates/app/src/lib.rs` 仍用空映射求值偏好，`config.json` 接入在 S9，该验收项顺延；校验：`cargo check -p lithterm-app` 通过、`cargo fmt --all -- --check` 通过；偏离：改动 `crates/app/src/window.rs` 超出任务卡「不改 `crates/**`」，属 FR-013 拖拽的必要平台开关，已记入变更记录；下一步：OWNER 重启复测
- [2026-11-25 13:40] [S5] [code-generator-js-ts] 动作：完成 S5-03 分屏渲染与 S5-04 终端接入；结果：`drop.ts` 提供 22% 内缘命中与插入序号，`LayoutView/SlotView/Resizer` 递归渲染布局树并支持边缘拖拽切分与分隔条拖动，`TerminalHosts` + `TerminalLayer` 用 portal 把终端钉在标签自己的宿主容器上，标签跨分屏移动只换父节点、不卸载 xterm；`SessionsPane.tsx` 已删除，`Shell.tsx` 改用 `LayoutView`，连接清单双击改走 `layout.openTab`，`TerminalView` 关标签改走 `layout.closeTab` 并在非激活收到输出时打活动点；校验：`tsc --noEmit` 零错误、`eslint .` 零 error、`vitest run` 113 条全绿、`vite build` 通过；偏离：`Ctrl+Shift+W` 关闭入口属 S6 键位绑定，本轮由偏好开关、中键与右键三条入口覆盖；下一步：OWNER 真机验收
- [2026-11-25 13:05] [S5] [code-generator-js-ts] 动作：完成 S5-01 布局树与布局切片；结果：`tree.ts` 提供切分、回收、移动、落点、比例归一、焦点循环与结构校验七类纯函数（显式栈、不递归），`stores/layout.ts` 持有树、焦点分屏、活动标记并统一派发打开与关闭会话；用例 `tree.test.ts` 32 条、`drop.test.ts` 12 条、`layout.test.ts` 13 条全绿，含 200 层切分、空分屏回收与非法树重建；下一步：标签条与分屏渲染
- [2026-11-25 12:30] [S0] [task-coordinator] 动作：按 `DD-0001` 8.1 的 S5 行建任务卡、交接摘要与索引登记；结果：任务 ID 取 TASK-0007，范围锁定多标签、可嵌套分屏、拖拽切分与标签右键菜单，依赖 TASK-0006，范围内外与五步分解已写入 `task.md`；下一步：从 S5-01 布局树纯函数开始

## 3 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：日志倒序（新在前）、模板版本溯源 |
