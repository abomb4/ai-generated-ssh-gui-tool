---
template_version: 1.0
task_id: TASK-0022
updated: 2026-11-27 18:05
stage: S3
status: in_progress
stakeholder: OWNER
resume_from: "S4/评审（待新会话）"
next_action: "新开会话按「评审提示词」做 S4 评审，产出 review.md 并给出 blocking 数"
---

# 交接摘要：S6 快捷键自定义

## 1 一句话现状

PU-015 编码与自查完成：绑定仓储、三条命令、生效表合并与快捷键一览已落地，等待 S4 评审。

## 2 已完成

- 核心层 `keymap.rs`：组合键归一、上限 4、同动作去重、同作用域冲突、原子写与 `.bak` 回退，12 条用例。
- 宿主 `key_list` / `key_save` / `key_reset`，启动加载 `keybindings.json`，`HostState` 与命令注册已接线。
- 前端绑定切片、`actions/bindings.ts` 生效表、`shell/keys/**` 一览与录制、冲突/上限提示、失效项删除、重置全部；`help.keys` 已接线。
- 按键路由抑制出厂回落、菜单/右键/命令面板提示改读生效表；关闭输入法后失焦清理组合态。
- 检查：`cargo fmt --check`、`clippy -D warnings`、核心 187 条、宿主 39 条、前端 298 条、tsc/eslint 0 error、首屏 100.3KB gzip。

## 3 当前卡点

无。真机走查（录制、保存、重启保留、裸 `Ctrl` 确认）待 OWNER 在评审通过后补记。

## 4 下一步（具体到动作）

1. 新会话读本节「评审提示词」，按 `code-reviewer` 做 S4 评审。
2. 评审通过后由 `task-coordinator` 用 `plan-edit.py finish` 关单并归档。

## 5 必须继承的关键决策

- 用户条目整条覆盖出厂绑定；空数组表示显式不绑定，运行期不再回落。
- 冲突只在相同作用域内成立；`stale` 与跨动作冲突由前端按注册表判定，宿主只校验已存数据。
- 绑定持久化含 `scope`，由前端保存时提交；`key_save` 入参为整个 `Keybinding`。

## 6 不要做的事

- 不做设置页分类与 `settings.keybindings` 索引（`PU-025`）。
- 不做配置整体导入导出（`PU-028`）。
- 不引入 jsdom / testing-library（交互测试基建另开任务）。
- 不改出厂绑定表（`PU-013` 已定稿）。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`（含任务分解与关联产物）
4. `docs/01-requirements.md`（FR-032、FR-033）
5. `docs/03-implementation-design.md`（3.1、4.1.5、4.3.4、4.3.6、5.1、TP-053）
6. `work-log.md`（仅评审通过后追溯时读；评审不读实现日志）

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER / 2026-11-25 |
| G2 设计 | 已确认 | OWNER / 2026-11-25 |
| G4 评审 | 待确认 |  |

## 9 评审提示词

```text
按 code-reviewer 技能对 TASK-0022（PU-015 快捷键自定义）做 S4 评审，必须新开会话，不读实现过程日志。
范围：
- crates/core/src/config/keymap.rs、config/model.rs（Keybinding、BindingScope）、config/store.rs、config/mod.rs
- crates/app/src/ipc/key.rs、ipc/mod.rs、crates/app/src/lib.rs
- web/src/shell/keys/model.ts、KeysDialog.tsx、web/src/stores/keymap.ts、stores/ui.ts
- web/src/actions/bindings.ts、key.ts、menu.ts、context.ts、invoke.ts
- web/src/ipc/gateway.ts、parse.ts、web/src/shell/Shell.tsx、shell/ui/Dialog.tsx
- 文案与样式：web/src/locales/zh-CN.json、web/src/styles/shell.css
必读：task.md、handoff-context.md、.harness/standards/_common.md、rust.md、js-ts.md、
docs/03-implementation-design.md 的 3.1、4.1.5、4.3.4、4.3.6、5.1 与 TP-053，docs/01-requirements.md 的 FR-032、FR-033；模板 .harness/templates/204-review.md。
判据：G4 通过需 blocking 为 0，结论写成 OWNER 可直接确认的一句话。
已登记的偏离与待确认项，请逐条判定是否接受：
1. key_save 以整个 Keybinding 为入参并把 scope 落盘（API-062 原文只列动作标识与组合键数组）；
2. key_list 只返回用户绑定，stale 与跨动作冲突由前端判定（API-061 原文写由宿主返回 stale 标记）；
3. 快捷键编辑器挂在「帮助 › 快捷键一览」，设置页分类与索引留给 PU-025；
4. 仓库无 jsdom 与 testing-library，录制与提示只做纯函数用例，没有组件级交互用例；
5. 真机走查（F1/裸 Ctrl/Ctrl+Shift+W/Ctrl+Shift+F 四键、重启保留）待 OWNER 补记。
产出：.harness/tasks/active/TASK-0022/review.md，编号 RV-0009；复评在原文追加复核记录。
```

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：日志倒序说明；G4 评审门禁；stakeholder 与确认人固定 OWNER；模板版本溯源 |
| 1.1 | 2026-11-25 | 新增「评审提示词」节：开发任务收尾必须给出可直接粘贴的评审 prompt |
