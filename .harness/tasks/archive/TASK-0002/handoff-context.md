---
template_version: 1.1
task_id: TASK-0002
updated: 2026-11-19 15:20
stage: S2
status: done
stakeholder: OWNER
resume_from: "S2 已收口：ARCH-0001 v1.0 confirmed（G2 通过），本任务归档"
next_action: "无需续做本任务。下一交付物是模块设计：先定分组口径（14 个 CMP 各一任务，或按 crate 合为约 5 个），再按 TASK-0003 起建卡"
---

# 交接摘要：S2 架构设计（ARCH-0001）

## 1 一句话现状

G2 已通过：`docs/02-architecture-design.md` 定稿 v1.0、`status: confirmed`、`confirmed_by: OWNER`。14 个 `CMP`、9 个 `IF`、18 条 `ADR`、13 条威胁、29 条 NFR、56 条 FR、9 条约束全覆盖，`doc-lint --gate` 0 error，`harness-check` 0 error。本任务已关单归档。

## 2 交付物

- `docs/02-architecture-design.md`（ARCH-0001 v1.0，confirmed）：项目级资产，留在 `docs/`，不随任务归档搬走。
- 任务留痕在本归档目录：`task.md`（含分解与变更记录）、`work-log.md`（含 v0.1~v1.0 的逐轮修订依据）。

## 3 后续变更怎么走（OWNER 已声明「实现中可能还会改」）

1. 设计变更**不重开** TASK-0002，直接改 `docs/02-architecture-design.md`：`version` +0.1（1.1、1.2…）、`status` 退回 `review`、`confirmed_by` / `confirmed_at` 清空。
2. 变更记录写清：改了什么、为什么、影响哪些 `FR` / `NFR` / `CMP` / `ADR` 编号。
3. 只动实现细节（如块大小、压缩参数）不需要升版；动到 ADR 结论、接口契约、预算口径、组件划分必须升版并重过 G2。
4. 触及需求口径（新增或修改 `FR`、`NFR` 目标值、约束）时，先回 `docs/01-requirements.md` 走 G1，再回设计要求。
5. 由哪个任务提出的变更，就在该任务的 `work-log.md` 记一条并指向设计版本号，便于反向追溯。

## 4 必须继承的关键决策

- 三层、14 组件；`crates/core` 不依赖 Tauri，CI 检查依赖树（NFR-023）。
- 单 exe、无 sidecar；除转发端口外不监听；空载 80MB、8 会话 226MB（限 300MB）、10 万行 343MB（限 350MB，余量 7MB）。
- 背压必须是「有界队列 + ack 信用窗口」成对出现，只做队列等于没做。
- **吞吐不设数字**：只承诺不丢字节 + 界面可交互；任何地方都不写「多少 MB/s 才算够」。
- 回滚：≤10 万全量给 xterm；10–30 万提示；>30 万热区 30 万 + 冷区落磁盘；>100 万拒绝。
- spill 文件是唯一落盘的终端内容，**落盘即加密**（ADR-018）：每会话内存密钥 + ChaCha20-Poly1305 分块认证加密，密钥随缓冲区销毁消失；加密失败降级为不落盘，绝不写明文。
- 隧道完全跟随会话，无独立面板与运行中单独启停（FR-022）。
- 配置目录按 ADR-014；实例边界按数据目录（ADR-015），不用官方 single-instance 插件。
- 便携模式只由免安装包承载；`BUILD_FLAVOR` 区分变体；发布物「平台 × 变体」六项。
- 类型由 Rust 单一来源生成（ADR-017）；命令、事件、错误码、动作 ID 的命名规则见第 8 章。
- 算法三级标注，已废弃项默认关但可开、只提示不阻断、连接打风险标记。

## 5 不要做的事

- 不要在模块设计里改架构结论；需要改就按「后续变更怎么走」一节升版重过 G2。
- 不要把需求结论直接改在设计里；需求变更走 G1。
- 不要把冷区改回内存压缩，也不要把 spill 加密做成可关或明文回退。
- 不要给吞吐补回承诺值，也不要再引入窗口状态插件。

## 6 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `.harness/tasks/INDEX.md`（找当前在办任务）
4. `docs/01-requirements.md`（v1.1 基线）
5. `docs/02-architecture-design.md`（v1.0 基线，本任务产物）
6. `docs/README.md`（文档编号与门禁约定）

## 7 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER / 2026-11-19 |
| G2 设计 | 已确认 | OWNER / 2026-11-19 |
| G4 评审 | 未到 | — |
