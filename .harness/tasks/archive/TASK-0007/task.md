---
template_version: 1.1
doc_id: TASK-0007
title: "S5 布局：多标签、可嵌套分屏与标签右键菜单"
status: archived
stage: S5
owner: code-generator-js-ts
stakeholder: OWNER
priority: P1
created: 2026-11-25
updated: 2026-11-26
related_tasks: ["TASK-0006"]
---

# 任务：S5 布局

## 1 原始诉求

本项目诉求见 `TASK-0001/task.md` 的「原始诉求」节；实现范围取 `docs/03-implementation-design.md` 8.1 的 S5 行：

| 切片 | 范围 | 产出 | 完成判据 |
| --- | --- | --- | --- |
| S5 布局 | CMP-001、CMP-006 / FR-012、FR-013、FR-017 | 多标签、可嵌套分屏、拖拽切分、标签右键菜单 | 四向切分与空分屏回收正确；200 层仍可继续切分；重启后为默认单窗格，不恢复上次布局 |

S3 已用固定单 `group` 承载终端视图，本任务把这层替换为真正的布局树；按 S3 判据，替换不得改动 SSH 与会话引擎。

## 2 目标与验收标准

- 目标：把 S3 的固定单分屏换成可嵌套布局树，标签支持新建、关闭、切换、重命名、拖拽排序与右键菜单，分屏支持四向切分与回收。
- 验收标准：
  - 给定三个标签，拖拽调整顺序，顺序按拖拽结果保持；中键点击第二个标签，只关闭该标签。
  - 给定 `ui.show_tab_close=false`，关闭叉不渲染，中键、`Ctrl+Shift+W` 与标签右键菜单三条入口仍可关闭标签。
  - 给定非激活标签收到输出，状态点右下角出现活动圆点，标签宽度与相邻标签位置不变，切入后消失。
  - 给定单分屏，向右与向下各切分一次，得到三个分屏，焦点可循环切换。
  - 拖动标签到目标分屏内缘 22% 区域，按落点方向生成新分屏并承载该标签；落在中间区域则并入该分屏标签条。
  - 关闭某分屏内最后一个标签，该分屏回收，相邻分屏回填其空间。
  - 连续切分 200 层后仍可继续切分，界面不报错、不崩溃。
  - 切换标签不重连；断线后重连，同一标签内历史输出仍在。
  - 重启应用后为默认单窗格，不恢复上次布局。

## 3 范围边界

| 范围内 | 范围外 |
| --- | --- |
| `web/src/stores/layout.ts`：布局树、焦点、标签索引 | 面板与工具栏（S7） |
| `web/src/shell/layout/{tree,drop,LayoutView,SlotView,TabStrip,Resizer}` | 动作注册表、快捷键绑定与菜单模型（S6；本轮标签右键菜单用本地模型，键位提示留空，不写死字符串） |
| 标签生命周期、活动圆点、中键关闭、关闭叉显示开关 | 多窗口（S9） |
| 分隔条拖动与比例归一 | 布局持久化（FR-017、NV-003：一律不落盘） |
| 拖拽命中区与落点预览 | SSH、认证、会话引擎与 `ipc/session.rs`（S3 已关单，不改） |

## 4 已知约束

- 布局状态只在前端（`DD-0001` 4.3.1「状态切片」），不落盘、不恢复。
- 标签视图常驻挂载，切标签只切显隐；关闭标签即关会话（S3 落地，见知识 L-016）。
- 重连只换会话标识、不重建 xterm（知识 L-013）；事件由 `stores/sessions.ts` 统一归属。
- 视觉值只从 `web/src/styles/tokens.css` 取用，组件样式不写字面量色值与像素字号。
- 深嵌套遍历与命中计算用显式栈，不递归。

## 5 关联产物

| 阶段 | 文件 | 状态 |
| --- | --- | --- |
| S5 | `web/src/stores/layout.ts`、`web/src/shell/layout/{tree,drop,hosts,TabStrip,SlotView,Resizer,LayoutView,TerminalLayer}.ts(x)` | 已创建 |
| S5 | 替换 `web/src/shell/SessionsPane.tsx` 的固定单分组（旧文件已删除） | 已创建 |
| S5 | `tree.test.ts`、`drop.test.ts`、`layout.test.ts` | 已创建 |

## 6 阶段状态

| 阶段 | 状态 | 门禁 | 确认人 / 日期 |
| --- | --- | --- | --- |
| S5 编码 | done | OWNER 真机验收通过（2026-11-26）；离线校验门全绿 | OWNER / 2026-11-26 |
| S4 评审 | 已豁免 | G4 由 OWNER 授权豁免新会话评审（2026-11-26 真机验收通过） | OWNER / 2026-11-26 |

## 7 任务分解

| 子任务 ID | 阶段 | 描述 | 依赖 | 状态 | 产物 | 更新记录 |
| --- | --- | --- | --- | --- | --- | --- |
| TASK-0007/S0 | S0 | 建任务与交接文件 | — | done | 本文件、handoff-context.md、work-log.md | 2026-11-25 |
| TASK-0007/S5-01 | S5 | 布局树：切分、关闭分屏、移动标签、比例归一、焦点循环，纯函数 + 单元用例 | S0 | done | `web/src/stores/layout.ts`、`web/src/shell/layout/tree.ts` | 2026-11-25 |
| TASK-0007/S5-02 | S5 | 标签条：新建、关闭、切换、重命名、拖拽排序、中键关闭、活动圆点、关闭叉开关、右键菜单 | S5-01 | done | `web/src/shell/layout/TabStrip.tsx` | 2026-11-25 |
| TASK-0007/S5-03 | S5 | 分屏渲染与拖拽：递归渲染、22% 内缘命中、落点预览、分隔条拖动 | S5-01 | done | `web/src/shell/layout/{LayoutView,SlotView,Resizer}.tsx`、`drop.ts` | 2026-11-25 |
| TASK-0007/S5-04 | S5 | 终端接入与生命周期：视图常驻、关标签关会话、重连保留实例、切标签不重连 | S5-02、S5-03 | done | `web/src/shell/layout/**`、`TerminalView.tsx` | 2026-11-25 |
| TASK-0007/S5-05 | S5 | 真机验收与校验门：200 层切分、四向拖拽、重启默认布局 | S5-04 | done | 工作日志 | 2026-11-26 OWNER 回复「验证通过」，授权结单并豁免 G4 |
| TASK-0007/S5-06 | S5 | 确认对话框：系统原生消息框（`tauri-plugin-dialog`），宿主命令 `confirm_dialog` 封装，独立 OS 模态窗口、自带标题栏、父窗口阻塞（依据 `DD-0001` v1.4；v1.2 至 v1.3 的自建窗口路线实测否决） | S0（G2 已于 2026-11-25 由 OWNER 确认） | done | `crates/app/src/ipc/dialog.rs`、`crates/app/src/lib.rs`、`web/src/shell/ui/confirm-window.ts` | 2026-11-26 |

## 8 阻塞项

无。

| ID | 原因 | 影响子任务 | 解除条件 | 状态 |
| --- | --- | --- | --- | --- |
| — | 无 | — | — | closed |

## 9 变更记录

| 日期 | 变更 | 作者 |
| --- | --- | --- |
| 2026-11-26 | S5 关单：OWNER 真机验收通过（「验证通过」），授权结单并豁免 G4 新会话评审；任务归档到 `tasks/archive/TASK-0007/` | code-generator-js-ts |
| 2026-11-26 | 撤销自建对话框窗口（v1.4）：常驻窗口在 Windows 上隐藏页面的 JS 链路不执行导致假死（诊断日志实证：Rust 侧 11ms 走完 show 事件、dialog_ready 永不出现）；改走 `tauri-plugin-dialog` 系统原生消息框，`confirm_dialog` 命令封装，删除遮罩与常驻窗口机制 | code-generator-js-ts |
| 2026-11-25 | 真机反馈修订（v1.3）：弹窗 3s 延迟根因是每次新建 WebView2 渲染进程，改为常驻隐藏窗口唤起；标题区加拖动区；窗口操作全部移出 UI 线程修复卡死 | code-generator-js-ts |
| 2026-11-25 | S5-06 完成：`dialog.rs`（登记表、三命令、销毁钩子、单测 9 条）、`window.rs` 确认子窗口创建、前端 `ConfirmDialogWindow` + `confirm-window` 服务 + 阻塞遮罩；三个调用方（连接删除、分屏关闭、窗口关闭）全部改走子窗口，页内 `ConfirmDialog` 删除；校验全绿 | code-generator-js-ts |
| 2026-11-25 | 第四轮（OWNER 反馈）：确认类对话框从页内居中浮层改为独立操作系统子窗口；`DD-0001` v1.2 增补确认对话框子窗口机制，新增 S5-06，设计增补待 G2 确认后编码 | code-generator-js-ts |
| 2026-11-25 | 第三轮真机补充：标签条滚轮横移；关闭非空分屏弹确认；窗口关闭在有会话时弹确认（`onCloseRequested` + `destroy`，新增 `core:window:allow-destroy`）；`ConfirmDialog` 上移 `shell/ui/` 复用 | code-generator-js-ts |
| 2026-11-25 | 第二轮真机反馈：新增全局右键菜单宿主 `web/src/shell/menu/**`，标签、终端、连接清单统一走单例菜单；恢复双击复制与「复制当前连接」；标签条压扁并收窄滚动条；关闭项去红 | code-generator-js-ts |
| 2026-11-25 | 真机复测反馈处置：重建 `web/dist`（旧产物导致拖拽、活动圆点、右键分屏均不可见）；`window.rs` 增加 `disable_drag_drop_handler()` 以使 Windows 下 HTML5 拖拽生效，属范围外必要偏离；`ui.show_tab_close` 顺延至 S9 验证 | code-generator-js-ts |
| 2026-11-25 | S5-01 至 S5-04 完成：布局树纯函数与单测、标签条与右键菜单、分屏渲染与 22% 落点、终端 portal 常驻与跨分屏迁移；S5-05 待 OWNER 真机验收 | code-generator-js-ts |
| 2026-11-25 | 初始建任务：S5 切片（多标签、可嵌套分屏、拖拽切分、标签右键菜单），依赖 TASK-0006 | task-coordinator |

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-19 | 任务粒度改为「一个任务一个可验收交付物」：`stage` 只填单阶段、`related_tasks` 只记上游；原始诉求仅根任务保留、下游引用；关联产物与阶段状态只列本任务；任务卡与分解合并、日志倒序 |
