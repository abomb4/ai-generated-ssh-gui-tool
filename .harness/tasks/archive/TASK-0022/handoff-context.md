---
template_version: 1.1
task_id: TASK-0022
updated: 2026-11-30 11:45
stage: S3
status: archived
stakeholder: OWNER
resume_from: "已归档（TASK-0022）"
next_action: "无；PU-015 已关单，后续沿用台账「DD-0001 回写清单（快捷键）」与「启动通知批次」"
---

# 交接摘要：S6 快捷键自定义

## 1 一句话现状

`RV-0009` 复评通过（blocking 0），OWNER 真机回执可用，评审升 1.0；PU-015 已关单并归档。

## 2 已完成

- 核心层 `keymap.rs`：归一、上限 4、同动作去重、同作用域冲突、原子写、`.bak` 回退；15 条用例。
- 宿主三条命令与启动加载；前端绑定切片、生效表、快捷键一览与录制、`help.keys` 接线。
- `RV-0009` 整改：
  - R-001：`＋` 始终可点，行内显示 `n/4`；录制后超限就地红字提示「最多 4 个」，`describeComboIssue` 3 条用例。
  - R-002：`schema_version`、`bindings`、`action_id`、`combos`、`scope` 全部 `#[serde(default)]`，缺字段只影响该条；补 2 条加载用例。
  - R-003/R-005/R-006/R-007/R-008 关闭；R-009 两端各补全量主键对拍用例；R-010 与共享清单已登记台账。
- 检查：`cargo fmt --check`、`clippy -D warnings`、核心 190 条、宿主 39 条、前端 304 条、tsc/eslint 0 error、首屏 100.6KB gzip。

## 3 当前卡点

无；任务已关单。

- 承接项：`R-010`（启动通知批次）、设计回写（`PU-030`）、共享键位清单（`PU-030`）、交互测试基建（另开任务）。
- 已知边界：若在 `key_list` 返回前打开一览并立即编辑，草稿按出厂值播种；窗口极短，本次真机未复现。

## 4 下一步（具体到动作）

无。后续承接项按实现计划遗留台账推进：`DD-0001 回写清单（快捷键）`、`组合键规范形式两端双实现`、`启动期配置问题不进界面通知`、`交互测试基建缺失`。

## 5 必须继承的关键决策

- 用户条目整条覆盖出厂绑定；空数组表示显式不绑定。
- 冲突只在相同作用域内成立；`stale` 与跨动作冲突由前端按注册表判定。
- 缺字段按默认补齐：`scope` 缺省 `global`，`combos` 缺省空数组，`schema_version` 缺省 0 并在内存归一为当前版本。

## 6 不要做的事

- 不做设置页分类与 `settings.keybindings` 索引（`PU-025`）。
- 不做配置整体导入导出（`PU-028`）。
- 不引入 jsdom / testing-library（另开任务）。
- 不改出厂绑定表（`PU-013` 已定稿）。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`
4. `review.md`（`RV-0009` 0.1）
5. `docs/01-requirements.md`（FR-032、FR-033）
6. `docs/03-implementation-design.md`（3.1、4.1.5、4.3.4、4.3.6、5.1、TP-053）

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER / 2026-11-25 |
| G2 设计 | 已确认 | OWNER / 2026-11-25 |
| G4 评审 | 已确认（复评 0.2 通过，升 1.0） | OWNER / 2026-11-30 |

## 9 复评提示词

```text
对 TASK-0022（PU-015 快捷键自定义）做 S4 复评，必须新开会话，不读实现过程日志（work-log.md）。
先读 .harness/tasks/active/TASK-0022/review.md（RV-0009 0.1），本轮只判定：R-001、R-002 是否关闭；R-003 ~ R-010 的整改是否成立；已登记偏离与待确认项的五项条件是否满足。
改动范围（对比评审 0.1 时的 3ce17b2）：
- crates/core/src/config/keymap.rs、config/model.rs
- web/src/shell/keys/model.ts、model.test.ts、KeysDialog.tsx
- web/src/stores/keymap.ts、web/src/actions/key.ts、key.test.ts、invoke.ts、invoke.test.ts
- web/src/locales/zh-CN.json、web/src/styles/shell.css、web/src/types/generated/Keybinding.ts、KeybindingsFile.ts
必读：task.md、handoff-context.md、.harness/standards/_common.md、rust.md、js-ts.md、
docs/03-implementation-design.md 的 3.1、4.1.5、4.3.4、4.3.6、5.1 与 TP-053，docs/01-requirements.md 的 FR-032、FR-033。
重点复核：
1. R-001：满 4 个时「＋」仍可点、行内 `n/4` 常显、超限提示可达，且有对应用例；
2. R-002：`keybindings.json` 缺 schema_version / scope / combos 时其余绑定保留，有加载用例；
3. R-007：保存中途失败时保留草稿并提示已保存/未保存数量；
4. R-006：同动作多条加载后只留后一条且记问题；
5. R-009：两端对拍用例覆盖 4.3.4 全部主键与符号别名。
判据：G4 通过需 blocking 为 0。请在原文追加「复核记录」（版本 0.2），逐条给出关闭/未关闭与理由，并更新结论；若仅剩真机走查与设计回写待办，写明它们不构成 blocking 的条件。
复核静态检查：cargo fmt --check、cargo clippy --workspace --all-targets -- -D warnings、cargo test --workspace；
npx tsc --noEmit、npx eslint、vitest run；harness-check.py。
产出：追加复核记录的 .harness/tasks/active/TASK-0022/review.md。
```

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：日志倒序说明；G4 评审门禁；stakeholder 与确认人固定 OWNER；模板版本溯源 |
| 1.1 | 2026-11-25 | 新增「评审提示词」节：开发任务收尾必须给出可直接粘贴的评审 prompt |
