---
template_version: 1.1
task_id: TASK-0022
updated: 2026-11-30 10:15
stage: S3
status: in_progress
stakeholder: OWNER
resume_from: "S4/复评（待新会话）"
next_action: "新开会话按「复评提示词」在 review.md 追加复核记录，判定 R-001、R-002 是否关闭"
---

# 交接摘要：S6 快捷键自定义

## 1 一句话现状

`RV-0009` 退回的 blocking 两项已修并补用例，其余 minor 已处理，等待 S4 复评；真机走查未做，回执前不得关单。

## 2 已完成

- 核心层 `keymap.rs`：归一、上限 4、同动作去重、同作用域冲突、原子写、`.bak` 回退；15 条用例。
- 宿主三条命令与启动加载；前端绑定切片、生效表、快捷键一览与录制、`help.keys` 接线。
- `RV-0009` 整改：
  - R-001：`＋` 始终可点，行内显示 `n/4`；录制后超限就地红字提示「最多 4 个」，`describeComboIssue` 3 条用例。
  - R-002：`schema_version`、`bindings`、`action_id`、`combos`、`scope` 全部 `#[serde(default)]`，缺字段只影响该条；补 2 条加载用例。
  - R-003/R-005/R-006/R-007/R-008 关闭；R-009 两端各补全量主键对拍用例；R-010 与共享清单已登记台账。
- 检查：`cargo fmt --check`、`clippy -D warnings`、核心 190 条、宿主 39 条、前端 304 条、tsc/eslint 0 error、首屏 100.6KB gzip。

## 3 当前卡点

- 真机走查（`F1`、裸 `Ctrl`、`Ctrl+Shift+W`、`Ctrl+Shift+F`、录制/保存/重启保留）待 `OWNER`；`RV-0009` 的偏离判定要求回执写入本任务日志后方可升 1.0，回执前不得 `finish` 或归档。
- 已知边界：若在 `key_list` 返回前打开一览并立即编辑，草稿按出厂值播种；窗口极短，真机走查时留意。

## 4 下一步（具体到动作）

1. 新会话读「复评提示词」，在 `review.md` 追加「复核记录」，逐条判定 R-001 ~ R-010。
2. 复评通过后由 `task-coordinator` 补 `OWNER` 真机回执、`plan-edit.py finish` 并归档。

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
| G4 评审 | 复评待确认 |  |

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
