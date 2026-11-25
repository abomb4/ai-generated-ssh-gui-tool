---
template_version: 1.0
task_id: TASK-0014
updated: 2026-11-25 17:10
stage: S3
status: archived
stakeholder: OWNER
resume_from: "代码已提交，任务待归档"
next_action: "代码与 task 已随本次提交入库；下一步用 archive-task.py 归档 TASK-0014"
---

# 交接摘要：S10 内存展示

## 1 一句话现状

RV-0002 的 2 个 blocking 与 6 个 minor 已整改，测试全绿；等待 `OWNER` 确认 `DD-0001` v1.1 后新会话复评。

## 2 已完成

- `platform/memory`：`MemorySnapshot` / `MemoryStatus`、Windows WebView2 归属与私有工作集、Linux/macOS `unsupported` 占位。
- 采样器：5 秒周期、全部窗口最小化/隐藏暂停、恢复可见立即采样、`app:mem` 推送。
- 前端：`useMemStore`、`onAppMem` 运行时校验、状态栏末尾「总内存」、悬停分项、连续 6 次失败置灰。
- RV-0002 整改：R-001 设计回写为 `PROCESS_QUERY_INFORMATION` + `QueryWorkingSet` + `QueryWorkingSetEx`；R-002 `parseAppMem` 迁入 `parse.ts` 并补 5 条用例；R-003 PID 去重；R-004 日志 30 秒限流且不记 PID；R-005 阈值单点；R-006 文件头 Ref；R-007/R-008 依赖与 `thiserror` 登记。
- 验证：`cargo fmt/clippy` 0 error、Rust 35 条、`tsc/eslint` 0 error、前端 134 条通过。

## 3 当前卡点

无。G4 复评已通过，`DD-0001` v1.1 已 confirmed；代码与 task 按 OWNER 裁定暂不提交。

## 4 下一步（具体到动作）

1. 代码与 task 已随本次提交入库，`PL-0001` 的 PU-033 已置已完成。
2. 用 `archive-task.py` 归档 TASK-0014。
3. Linux 与 macOS 的真实采样不在本任务范围，后续按 DD 4.2.4 的接入点另开任务。

## 5 必须继承的关键决策

- Windows 归属只认 WebView2 `GetProcessInfos`，指标为私有工作集；不按进程名统计，不引入 `sysinfo`。
- 采样器在宿主层，前端只消费 `app:mem`；连续 6 次失败置灰，`ok` 恢复。
- 非 Windows 返回 `unsupported`，每 5 秒重发一帧，保证晚加载的界面也能拿到状态。
- 字段固定在状态栏末尾，固定 MB 一位小数，悬停用原生 `title`。

## 6 不要做的事

- 不改需求与设计正文；发现的偏离登记到本文与 PU-030。
- 不为 Linux/macOS 写真实采样；不新增配置键。
- 不在实现会话内做 G4 评审。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/coding.md`
3. `task.md`
4. `docs/03-implementation-design.md`（4.2.4、4.3.5、API-116、TP-063 ~ TP-066、S10）
5. `docs/02-architecture-design.md`（7.8、ADR-019）
6. `work-log.md`

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认（REQ-0001 v1.11） | OWNER / 2026-11-25 |
| G2 设计 | 已确认（ARCH-0001 v1.10、DD-0001 v1.1） | OWNER / 2026-11-25 |
| G4 评审 | 已确认（RV-0002 复评通过，R-001 ~ R-008 关闭） | OWNER / 2026-11-25 |
| G5 归档 | 已确认 | OWNER / 2026-11-25 |

## 9 评审提示词

```text
按 code-reviewer 技能对 TASK-0014 做 RV-0002 复评。
范围：crates/app/src/platform/memory/**、crates/app/src/lib.rs、crates/app/Cargo.toml、web/src/stores/mem.ts、web/src/shell/StatusBar.tsx、web/src/shell/status.ts、web/src/shell/status.test.ts、web/src/ipc/gateway.ts、web/src/ipc/parse.ts、web/src/ipc/parse.test.ts、web/src/locales/zh-CN.json、web/src/styles/shell.css、生成类型。
必读：.harness/tasks/active/TASK-0014/review.md（RV-0002）、task.md、handoff-context.md、docs/02-architecture-design.md 的 7.8 与 ADR-019、docs/03-implementation-design.md 的 4.2.4、2.3、TP-066、standards/_common.md、standards/rust.md、standards/js-ts.md；不读 work-log.md 的实现过程。
判据：R-001 ~ R-008 逐条核对，blocking 为 0；确认 R-001 的设计回写口径与 R-008 的 thiserror 处理可接受；复评结论追加到 review.md，不改写原条目。
产出：.harness/tasks/active/TASK-0014/review.md（追加复核记录）。
```

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：日志倒序说明；G4 评审门禁；stakeholder 与确认人固定 OWNER；模板版本溯源 |
| 1.1 | 2026-11-25 | 新增「评审提示词」节：开发任务收尾必须给出可直接粘贴的评审 prompt |
