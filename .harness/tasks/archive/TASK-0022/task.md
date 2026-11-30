---
template_version: 1.1
doc_id: TASK-0022
title: "S6 快捷键自定义：绑定仓储、冲突检测与快捷键一览"
status: archived
stage: S3
owner: code-generator-js-ts
stakeholder: OWNER
priority: P0
created: 2026-11-27
updated: 2026-11-30
related_tasks: ["TASK-0001", "TASK-0020"]
---

# 任务：S6 快捷键自定义：绑定仓储、冲突检测与快捷键一览

## 1 原始诉求

本项目诉求见 `TASK-0001/task.md` 的「原始诉求」节。本任务承接实现计划 `PU-015`，只覆盖其中与快捷键自定义相关的部分：

- `FR-032`：任意已注册动作可绑定一个或多个组合键，每个动作最多 4 个；同一动作内重复与跨动作冲突禁止保存并提示冲突对象；显式绑定裸 `Ctrl` 组合时提示终端语义被覆盖、确认后保存且不阻断；支持重置默认；导入导出由 `PU-028` 承担。
- `DD-0001` 3.1 `Keybinding` 模型、4.1.5「配置仓储」默认绑定合并与 `stale` 标记、5.1 `API-061` 至 `API-063`、4.3.6 快捷键编辑器。
- `DD-0001` 7.3 `TP-053`：删除某动作全部组合、手工写入不存在的动作 ID、执行全部重置三种情形。

## 2 目标与验收标准

- 目标：快捷键绑定有唯一持久化来源，与出厂绑定按动作合并成生效表；编辑入口能增删组合、拒绝上限与冲突、标记失效项并重置。
- 验收标准：
  - 给定某一动作已绑定 4 个组合，再添加第 5 个，应被拒绝并提示上限 4。
  - 给定把某动作绑定为另一动作在相同作用域内已占用的组合，应拒绝保存并指出占用的动作。
  - 给定删除某动作的全部组合并保存，运行期不应回落到出厂绑定。
  - 给定手工写入注册表中不存在的动作 ID，快捷键一览应把该条列在末尾并标 `stale`，可单独删除。
  - 给定执行全部重置，`keybindings.json` 中的用户记录清空，生效表恢复出厂绑定。
  - 给定把「命令面板」设为 `F1` 与 `Ctrl+Shift+A`，两者都能唤起面板；把「关闭标签」改为裸 `Ctrl+W` 并确认后，`Ctrl+W` 关闭标签且远端收不到该按键。
  - 给定重启应用，用户绑定与 `stale` 条目原样保留。

## 3 范围边界

| 范围内 | 范围外 |
| --- | --- |
| `crates/core/src/config/keymap.rs`：`Keybinding` 模型、组合键规范形式校验、单写者原子写、加载/保存/重置与单测 | 设置页六类界面与 `settings.keybindings` 索引项（`PU-025`） |
| `crates/app/src/ipc/key.rs`：`key_list`、`key_save`、`key_reset` 与 `HostState` 接线 | 配置整体导入导出（`PU-028`） |
| `web/src/shell/keys/**`：快捷键一览与编辑对话框、组合录制、冲突与上限提示、重置与 `stale` 条目 | 设置页内的快捷键页签（`PU-025` 复用本单元组件） |
| `web/src/actions/key.ts`：用户绑定覆盖出厂绑定的抑制规则（原动作显式解绑后不回落到出厂） | 出厂绑定表的增删（`PU-013` 已定稿） |
| 菜单、右键菜单与命令面板的快捷键提示改读生效表 | 命令面板条目与排序（`PU-017` 已交付） |
| `help.keys` 动作接线（原「快捷键一览」在未接线清单中） | 其余未接线动作（按台账承接单元推进） |

## 4 已知约束

- 宿主不认识动作注册表，「`stale`」与「跨动作同作用域冲突」只能在前端按注册表判定；宿主只保证组合键格式、上限、同动作去重与已存数据的同作用域唯一。
- `keybindings.json` 的用户绑定含 `scope` 字段：作用域来自注册表，由前端在保存时随绑定一起提交，宿主据此校验跨动作冲突。
- 仓库无 jsdom 与 testing-library，交互层只做类型与构建校验，纯函数按单元用例覆盖。
- `RV-0007` 的四条遗留（`R-004`、`R-005`、`R-008` 及 `R-005` 真机四键）在本单元首批处理：追溯登记、死导出清理与真机补验提示。

## 5 关联产物

| 阶段 | 文件 | 状态 |
| --- | --- | --- |
| S3 | `crates/core/src/config/keymap.rs`、`config/model.rs` | done |
| S3 | `crates/app/src/ipc/key.rs`、`crates/app/src/lib.rs` | done |
| S3 | `web/src/stores/keymap.ts`、`web/src/shell/keys/model.ts`、`KeysDialog.tsx` | done |
| S3 | `web/src/actions/bindings.ts`、`key.ts`、`menu.ts`、`context.ts`、`invoke.ts` | done |
| S3 | `web/src/ipc/gateway.ts`、`parse.ts`、`web/src/shell/Shell.tsx`、文案与样式 | done |
| S4 | `review.md`（RV-0009） | done（1.0，confirmed） |

## 6 阶段状态

| 阶段 | 状态 | 门禁 | 确认人 / 日期 |
| --- | --- | --- | --- |
| S3 实现 | done | G4 已确认 | 2026-11-30 |
| S4 评审 | done（0.1 退回 S3） | G4 未通过 | 2026-11-30 / 0.1 |
| S4 复评 | done（0.2 通过，blocking 0；回执后升 1.0） | G4 已确认 | OWNER / 2026-11-30 |

## 7 任务分解

| 子任务 ID | 阶段 | 描述 | 依赖 | 状态 | 产物 | 更新记录 |
| --- | --- | --- | --- | --- | --- | --- |
| TASK-0022/S0 | S0 | 建任务与交接文件、登记实现计划与索引 | — | done | 本文件、`handoff-context.md`、`work-log.md` | 2026-11-27 已登记 |
| TASK-0022/S3-01 | S3 | 核心层 keymap 仓储：模型、组合键校验、原子写、加载/保存/重置与单测 | S0 | done | `crates/core/src/config/keymap.rs` | 2026-11-27 完成，12 条用例 |
| TASK-0022/S3-02 | S3 | 宿主命令 `key_list`、`key_save`、`key_reset`，`HostState` 与命令注册 | S3-01 | done | `crates/app/src/ipc/key.rs`、`crates/app/src/lib.rs`、`ipc/mod.rs` | 2026-11-27 完成，cargo check 通过 |
| TASK-0022/S3-03 | S3 | 前端绑定切片、合并与冲突纯函数、路由覆盖规则、菜单提示与用例 | S3-02 | done | `web/src/stores/keymap.ts`、`web/src/shell/keys/model.ts`、`web/src/actions/**` | 2026-11-27 完成，14 条模型用例 |
| TASK-0022/S3-04 | S3 | 快捷键一览对话框、`help.keys` 接线、文案与样式 | S3-03 | done | `web/src/shell/keys/KeysDialog.tsx`、`locales/zh-CN.json`、`styles/shell.css` | 2026-11-27 完成，help.keys 已接线（未接线降至 42 条） |
| TASK-0022/S3-05 | S3 | 全量静态检查与用例、遗留台账回写、生成 S4 评审提示词 | S3-04 | done | 实现计划台账、`handoff-context.md` | 2026-11-27 完成，tsc/eslint/clippy 0 error，前端 298 条、宿主 39 条、核心 187 条用例通过 |
| TASK-0022/S3-06 | S3 | 按 `RV-0009` 整改：上限提示可达、缺字段不整份回退，并处理 `R-003` ~ `R-009` | S3-05 | done | 同上源码与用例 | 2026-11-30 完成，核心 keymap 15 条、前端 304 条，核心全量 190 条 |

## 8 阻塞项

无。

| ID | 原因 | 影响子任务 | 解除条件 | 状态 |
| --- | --- | --- | --- | --- |
| — | — | — | — | closed |

## 9 变更记录

| 日期 | 变更 | 作者 |
| --- | --- | --- |
| 2026-11-27 | 初始建任务（基于模板 v1.1）：承接 PU-015 | task-coordinator |
| 2026-11-27 | 编码与自查完成，提交 S4 评审；台账登记契约口径差异与编辑器归属两项 | code-generator-js-ts |
| 2026-11-30 | S4 评审 `RV-0009` 退回（blocking 2）；按评审意见整改并提交复评 | code-generator-js-ts |
| 2026-11-30 | 复评通过（blocking 0）；`OWNER` 真机回执可用，评审升 1.0，任务关单归档 | task-coordinator |

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-19 | 任务粒度改为「一个任务一个可验收交付物」：`stage` 只填单阶段，`related_tasks` 只记上游；原始诉求仅根任务保留、下游引用；关联产物与阶段状态只列本任务；任务卡与分解合并、日志倒序、stakeholder 与确认人固定 OWNER、节引用用标题名 |
