---
template_version: 1.0
task_id: TASK-0027
updated: 2026-12-02 20:05
stage: S4
status: in_progress
stakeholder: OWNER
resume_from: "S4/复评完成（blocking 0），待 OWNER 确认"
next_action: "OWNER 一句确认同时覆盖 G4 与 DD-0001 v1.7 / v1.8 / v1.9 的 G2；随后随 PU-021 一起归档"
---

# 交接摘要：S7 发送栏与发送记录（PU-020）

## 1 一句话现状

`RV-0013` 复评完成：4 条 minor 全部关闭，blocking 0；只差 OWNER 一句确认（G4 + G2 v1.7 / v1.8 / v1.9）。

## 2 已完成

- 发送栏（范围二选一、Enter / Shift+Enter、批量编排）、快捷命令发送语义、发送记录聚合与范围筛选。
- 发送记录可疑标注已在 `DD-0001` 4.3.5 回写（v1.8）：计数加悬停列名。
- `RV-0013` 的 R-001 至 R-004 整改：忙碌期只读与只清空已提交文本、样式追溯行、`sendlog.test.ts` 3 条、快捷命令加载失败与空态区分并可重试。
- 验证：tsc / eslint 0 error；vitest 33 文件 385 条通过（`send.test.ts` 11、`sendlog.test.ts` 3）；build 成功；首屏 120.5KB gzip。

## 3 当前卡点

`DD-0001` v1.7 / v1.8 的增量尚未由 OWNER 确认 G2；`RV-0013` 要求 G4 与 G2 同批确认。

## 4 下一步（具体到动作）

1. 复评会话按 `TASK-0028/handoff-context.md` 的「评审提示词」追加两份复核记录。
2. OWNER 回执「G4 与设计变更确认」。
3. 关单并归档两个任务。

## 5 必须继承的关键决策

- 只有 `ready` 会话写入；非 `ready` 进失败明细；`suspect` 计入送达并标注可疑。
- 快捷命令原样写入不追加换行；发送栏 Enter 追加换行。
- 当前聚焦会话由焦点分屏的激活标签派生。
- 发送栏忙碌期输入只读、范围不可切，只清空已提交文本。
- 发送记录只按运行期记忆，上限 200 条。

## 6 不要做的事

- 不新增后端命令，不改 `crates/**`。
- 不引入 DOM 组件测试库。
- 不重复评审整个特性，只复核本批整改点。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`
4. `docs/03-implementation-design.md`（4.3.5、v1.8 变更记录）
5. `review.md`（`RV-0013`）
6. `work-log.md`（最新若干条）

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER |
| G2 设计 | 待确认（`DD-0001` v1.7 / v1.8 / v1.9 增量） |  |
| G4 评审 | 通过待确认（`RV-0013` 复核，blocking 0） |  |

## 9 评审提示词

```text
无：复评已完成（RV-0013 复核记录，blocking 0），等待 OWNER 同批确认 G4 与 G2。
```

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：日志倒序说明；G4 评审门禁；stakeholder 与确认人固定 OWNER；模板版本溯源 |
| 1.1 | 2026-11-25 | 新增「评审提示词」节：开发任务收尾必须给出可直接粘贴的评审 prompt |
