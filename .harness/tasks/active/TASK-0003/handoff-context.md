---
template_version: 1.0
task_id: TASK-0003
updated: 2026-11-20 14:40
stage: S2
status: in_progress
stakeholder: OWNER
resume_from: "S2-05 待 G2：DD-0001 v0.4 与 ARCH-0001 v1.6 已置 review（含项目定名、测试要点、保活改为只标记可疑）"
next_action: "等 OWNER 确认 DD-0001 v0.4 与 ARCH-0001 v1.6；确认后置 confirmed、重跑 doc-lint --gate，再关单归档；另需 OWNER 在关闭会话后把仓库目录改名为 lithterm"
---

# 交接摘要：实现设计（DD-0001）

## 1 一句话现状

`docs/03-implementation-design.md`（DD-0001 v0.4）已完稿并置 `review`：约 1250 行，97 条接口、46 个错误码、42 个配置键、13 项连接级覆盖、47 条测试要点、9 个交付切片、57 条 FR 追溯；`doc-lint` 与 `harness-check` 均 0 error，等 OWNER 过 G2。项目已定名 Lithium Terminal（简称 LithTerm，路径令牌 lithterm），命名唯一对照表在 DD-0001 的 2.1。

## 2 已完成

- `.harness` 口径改造：模板 103 改为实现设计（含阅读地图、工程骨架、共享模型、交付切片与拆分阈值）、`doc-lint` 的 kind 映射与 CMP 覆盖校验、manifest、sdlc 的 S2/S3 粒度、design-writer 技能、docs/README、模板 102 组件表列；知识库登记 D-015。
- 三处口径回写：架构组件表第 5 列改为「主要实现位置」、动作域名扩为 12 项、弱算法按 ADR-016 并回写需求 Q-028（REQ-0001 v1.5）。
- DD-0001 全篇：工程骨架到文件、19 个领域模型、会话与隧道与传输三张状态机、三层实现、契约表、注册表、测试、切片与追溯。
- 项目定名：全仓命名收敛为 Lithium Terminal / LithTerm / lithterm，新增 DD-0001 的 2.1「命名与标识」（命名唯一来源），架构升 v1.5，知识库登记 D-016。
- 实现视角复核：第 7 章重写为「测试要点 + 边界值台账」，47 条 `TP-` 覆盖各域并写清怎么搭环境；同时修掉 9 处实现阻塞项，模板升 2.1、`doc-lint` 校验 `TP-` 连续，经验入 L-011。

## 3 当前卡点

无技术卡点。待办两项：①G2 确认——`ARCH-0001` 由 confirmed 退回 review（v1.6）、`DD-0001` 为 review（v0.4），两份需一并确认；②仓库目录 `D:/Workspaces/buddy/terminal-tarui` 改名为 `lithterm`，在会话运行中无法完成（目录被工作区进程占用，`mv` 与 `Rename-Item` 均报被占用），需 OWNER 关闭会话后在外部终端执行，随后重跑 `link-skills.ps1` 修复技能链接。

## 4 下一步

1. OWNER 确认后：两份文档 `status: confirmed`、`confirmed_by: OWNER`、`confirmed_at: 2026-11-20`。
2. 跑 `python .harness/scripts/doc-lint.py --gate`，必须 0 error。
3. 任务卡置 `done`，工作日志写关单记录，按 S5 归档并登记 `archive/INDEX.md`，从 `tasks/INDEX.md` 移除。
4. 下一个交付物：按 DD-0001 的切片表开 S1 骨架编码任务（TASK-0004）。

## 5 不要做的事

- 不要按 `CMP` 把设计拆成多份；切片是开发单位，组件是结构索引。
- 不要在实现里改设计结论；需要改就升 DD 版本并重过 G2。
- 不要把具体色值写进文档或组件；只进 `tokens.css`。
- 不要漏登错误码与配置键；代码里出现的每个码都必须在 DD-0001 的注册表里。

## 6 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/tasks/INDEX.md`
3. `docs/03-implementation-design.md`（DD-0001，先读第 1 章的阅读地图）
4. `docs/02-architecture-design.md`（ARCH-0001 v1.6）
5. `docs/01-requirements.md`（REQ-0001 v1.5）
6. `docs/prototype/ui-prototype.html`（交互与视觉权威来源）

## 7 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER / 2026-11-20 |
| G2 设计 | 待确认 | — |
| G4 评审 | 未到 | — |
- 保活语义（D-017）：探针只标记「连接可疑」，不断开、不自动重连；断开只由远端 EOF、通道关闭与写入失败触发；重连入口统一为标签右键菜单「重新连接」，提示与覆盖层不放按钮。需求 v1.6、架构 v1.6、DD v0.4、原型均已同步。
