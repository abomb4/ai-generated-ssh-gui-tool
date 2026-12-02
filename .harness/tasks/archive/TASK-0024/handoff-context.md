---
template_version: 1.0
task_id: TASK-0024
updated: 2026-12-02 09:10
stage: S4
status: archived
stakeholder: OWNER
resume_from: "已关单"
next_action: "无；任务已归档，后续单元见实现计划的 PU-020"
---

# 交接摘要：PU-019 六视图内容与快捷命令管理

## 1 一句话现状

`RV-0011` 第 1 次复评通过（v0.2，blocking 0、10 条 minor 全部关闭）；`OWNER` 于 2026-12-02 确认 `G4` 并决定跳过四项真机走查，任务已关单归档。

## 2 已完成

- 后端：`QuickCommand` / `SnippetsFile` 模型、`config/snippet.rs` 仓储（原子写、损坏回退空集、只读保护、危险模式表）、四条 `snippet_*` 命令与 `HostState` 接线，14 条仓储用例通过。
- 前端：`snippetList/Save/Delete/Reorder` 网关与运行时校验、`useSnippetsStore`、`SnippetsDialog`（新建/编辑/删除/组内上移下移/跨组移动/危险二次确认）、`app.quick-commands` 入口。
- 六视图：`sendlog` 与 `notices` 具备运行期数据（`useSendLogStore`、通知历史），`sessions` 与标签同源并能定位标签，`files` 与 `transfers` 落结构与空态（SFTP 随 S8）。
- 页签：拆出 `PanelTabs.tsx`，页签右键提供三条移动与一条关闭（`RV-0010` R-001、R-007）。
- `ConnectionsPanel` 的 `conn:changed` 订阅补 `catch` 并在卸载时注销（`RV-0010` R-013）。
- 自检：`cargo fmt`/`clippy -D warnings` 通过、核心 206 条与宿主 39 条用例通过；`tsc` 0 error、`eslint` 0 error、30 文件 351 条前端用例通过；首屏 gzip 117.1KB（预算 500KB）。
- 整改 `RV-0011`：R-001 新建态与选中态互斥（`creating`）；R-002 对话框判空改读 `ui` 切片；R-003 确认框拒绝兜底并 `finally` 复位 `busy`；R-004 `list` 按分组再按组内 `order`；R-005 补制表符与 CRLF 用例；R-006 四处补追溯行；R-007 三处常量提取；R-008 生成物补入关联产物；R-009 `createIdGenerator` 闭包化；R-010 写路径四条用例；R-011 `loaded` 标志去重并把加载错误显示在会话视图空态。

## 3 当前卡点

无。任务已关单归档。

## 4 下一步（具体到动作）

1. 评审侧把归档后的 `review.md` 升 1.0（`status: confirmed`，`confirmed_by: OWNER`），并补 0.3 变更行记录「OWNER 确认 G4、跳过真机走查」。
2. 进入实现计划的 `PU-020`（命令发送栏与批量发送），由 `sendlog` 切片接线。
3. 提交时把 `web/src/types/generated/QuickCommand.ts`、`SnippetsFile.ts` 一并暂存，保证 `gen:types:check` 通过。

## 5 必须继承的关键决策

- 面板的移动 / 关闭视图是参数化操作，不进动作注册表；条目以 `panel.move-view-*` / `panel.close-view` 分发（`actions/panel-menu.ts`）。
- 快捷命令管理入口新增文件菜单动作 `app.quick-commands`（设计动作表未含，已登记 `PU-030` 回写）。
- 危险标记以核心层为准；前端 `shell/snippets/danger.ts` 只做保存前提示，双份实现已登记遗留。
- `snippets.json` 损坏回退空集并保留 `.bak`；版本过新按只读运行。
- 会话状态只有一个来源；视图只读 `stores/sessions.ts`，不回写。

## 6 不要做的事

- 不实现命令发送栏与批量发送（`PU-020`）、SFTP 浏览与传输队列（`PU-023`、`PU-024`）。
- 不把面板或会话状态落盘。
- 不在评审会话里修改代码（角色分离）。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`（含任务分解与验收标准）
4. `docs/01-requirements.md`（FR-025、FR-027、FR-035、FR-036、FR-038）
5. `docs/03-implementation-design.md`（4.3.5、4.3.6、4.3.8、5.1 API-054 至 API-057）
6. `work-log.md`（最新若干条，最新在最前）

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER（`REQ-0001` v1.13） |
| G2 设计 | 已确认 | OWNER（`DD-0001` v1.6） |
| G4 评审 | 已确认 | OWNER / 2026-12-02 |

## 9 评审提示词

```text
按 code-reviewer 技能对 TASK-0024（PU-019 六视图内容与快捷命令管理）做 S4 评审。
范围：
- crates/core/src/config/{model.rs,snippet.rs,mod.rs}、crates/core/src/lib.rs、crates/core/Cargo.toml
- crates/app/src/ipc/{snippet.rs,mod.rs}、crates/app/src/lib.rs
- web/src/ipc/{parse.ts,gateway.ts}
- web/src/stores/{snippets.ts,sendlog.ts,toasts.ts,ui.ts,connections.ts}、web/src/util/id.ts
- web/src/shell/snippets/**、web/src/shell/panels/{Panel.tsx,PanelTabs.tsx,views/**}
- web/src/actions/{panel-menu.ts,invoke.ts,registry.ts}、web/src/shell/connections/ConnectionsPanel.tsx
- web/src/locales/zh-CN.json、web/src/styles/shell.css
- 用例：crates/core/src/config/snippet.rs 的 tests、web/src/{stores/snippets.test.ts,shell/snippets/danger.test.ts,shell/panels/views/models.test.ts,actions/panel-menu.test.ts,actions/invoke.test.ts,actions/registry.test.ts}
必读：task.md、handoff-context.md、.harness/standards/_common.md、standards/js-ts.md、standards/rust.md、DD-0001 4.3.5 / 4.3.6 / 4.3.8 / 5.1 API-054 至 API-057、REQ-0001 的 FR-025 / FR-027 / FR-035 / FR-036 / FR-038；不读 work-log.md 的实现日志
本次为 RV-0011 复评：先逐条核对 R-001 至 R-011 的整改证据（R-001 新建态与选中态互斥、R-002 判空改读 ui 状态、R-003 确认框拒绝兜底、R-004 list 先分组再组内 order、R-005 制表符与 CRLF 用例、R-006 追溯行、R-007 常量、R-008 生成物入关联产物、R-009 标识生成器闭包、R-010 写路径用例、R-011 loaded 去重与失败可见），确认无回归后再下结论
判据：G4 的 blocking 为 0，结论写成 OWNER 可确认的一句话；已知偏离按「必须继承的关键决策」逐条判定（新增 app.quick-commands 动作、页签右键伪动作、危险模式前后端双份、files/transfers 仅结构占位、sendlog 只有 store 与视图）
产出：.harness/tasks/active/TASK-0024/review.md，模板 templates/204-review.md；复评在原文件追加复核记录
角色分离：必须新会话、独立上下文、不修改代码
```

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：日志倒序说明；G4 评审门禁；stakeholder 与确认人固定 OWNER；模板版本溯源 |
| 1.1 | 2026-11-25 | 新增「评审提示词」节：开发任务收尾必须给出可直接粘贴的评审 prompt |
