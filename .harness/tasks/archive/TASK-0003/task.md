---
template_version: 1.1
doc_id: TASK-0003
title: "实现设计（DD-0001）与设计文档形态调整"
status: done
stage: S2
owner: design-writer
stakeholder: OWNER
priority: P0
created: 2026-11-20
updated: 2026-11-20
related_tasks: ["TASK-0002"]
---

# 任务：实现设计（DD-0001）与设计文档形态调整

## 1 原始诉求

本项目诉求见 `TASK-0001/task.md` 的「原始诉求」节。本交付物对应的部分：

- 已有需求（REQ-0001）与架构（ARCH-0001）、交互原型（`docs/prototype/ui-prototype.html`），需要一份能直接指导 AI 写代码的详细设计。
- OWNER 认为既有 `103-module-design` 模板的「一模块一份」局限过大：除架构外还需要整体框架（工程骨架、跨层契约、界面组合），全拆到模块里无法指导开发。
- 约束：不要过度复杂，不要一次读很多份文档；优先一份。

## 2 目标与验收标准

- 目标：产出一份 `docs/03-implementation-design.md`（DD-0001），把需求与架构落到文件、结构、契约、流程与验收，使 S3 可按切片直接编码；同时把 `.harness` 中「一模块一份」的假设改为「一份实现设计、超阈值按切片拆分」。

- 验收标准：
  - 给定本任务完成后，`docs/03-implementation-design.md` 应包含工程骨架、共享模型与状态机、核心/宿主/界面三层实现设计、跨层契约与错误码、配置键、测试要点、交付切片与 FR 追溯。
  - 给定架构中的 14 个 `CMP`，应在实现设计中被引用且无遗漏、无多余。
  - 给定任一 `FR-001` 至 `FR-057`，应能在需求追溯表中定位到承接章节。
  - 给定 `doc-lint.py --gate` 与 `harness-check.py`，应 0 error。
  - 给定实现设计中的任一 IPC 命令，其错误码应在错误码表中登记。

## 3 范围边界

| 范围内 | 范围外 |
| --- | --- |
| 一份实现设计文档及其追溯、自检；项目定名后的全仓命名收敛 | 14 份模块设计的编写；归档任务的历史标题（归档不可改） |
| `.harness` 模板 103、`doc-lint.py`、`manifest.json`、`sdlc.md`、`design-writer` 技能、`docs/README.md` 的同步调整 | 源码实现与测试代码 |
| ARCH-0001 与需求中与本次设计冲突的三处回写（组件表列、动作域名、弱算法口径） | 需求范围的新增或删减 |
| 模板 102 的组件表列名同步 | 交互原型本身的修改 |

## 4 已知约束

- 设计必须基于已确认的 REQ-0001 v1.4 与 ARCH-0001 v1.3，不引入需求外功能。
- 界面视觉值不写入文档，只写取用规则与权威来源（OWNER 于 2026-11-20 决定）。
- 弱算法按 ARCH-0001 的 ADR-016 执行（OWNER 于 2026-11-20 决定），需求 Q-028 结论同步回写。
- 标题编号只能由 `markdown-number-fix.py` 生成；引用章节用标题名或 ID。

## 5 关联产物

| 阶段 | 文件 | 状态 |
| --- | --- | --- |
| S2 | `docs/03-implementation-design.md` | confirmed（v0.7） |
| S2 | `.harness/templates/103-implementation-design.md` | done |
| S2 | `.harness/scripts/doc-lint.py` | done |
| S2 | `.harness/manifest.json`、`.harness/workflow/sdlc.md`、`.harness/skills/design-writer/SKILL.md`、`docs/README.md` | done |
| S2 | `docs/02-architecture-design.md`（v1.8）、`docs/01-requirements.md`（v1.9） | confirmed |

## 6 阶段状态

| 阶段 | 状态 | 门禁 | 确认人 / 日期 |
| --- | --- | --- | --- |
| S2 设计 | done | G2 通过（doc-lint --gate 0 error / 0 warning） | OWNER / 2026-11-20 |

## 7 任务分解

| 子任务 ID | 阶段 | 描述 | 依赖 | 状态 | 产物 | 更新记录 |
| --- | --- | --- | --- | --- | --- | --- |
| TASK-0003/S0 | S0 | 建任务卡与交接文件，定文档形态 | — | done | 本文件、handoff-context.md、work-log.md | 2026-11-20 建卡 |
| TASK-0003/S2-01 | S2 | 调整 .harness：模板 103 改为实现设计、doc-lint 映射、manifest、sdlc、技能、docs/README | S0 | done | 上述资产 | 2026-11-20 完成 |
| TASK-0003/S2-02 | S2 | 写工程骨架与共享模型（含状态机） | S2-01 | done | docs/03-implementation-design.md | 2026-11-20 完成 |
| TASK-0003/S2-03 | S2 | 写核心层、宿主层、界面层实现设计 | S2-02 | done | 同上 | 2026-11-20 完成 |
| TASK-0003/S2-04 | S2 | 写跨层契约、错误码、配置键、测试、切片、追溯 | S2-03 | done | 同上 | 2026-11-20 完成 |
| TASK-0003/S2-05 | S2 | 编号、doc-lint --gate、harness-check，提交 G2 | S2-04 | done | 同上（status=review） | 2026-11-20 提交确认 |
| TASK-0003/S2-06 | S2 | 按 `review.md` 处理 8 条 blocking 与 22 条 minor：补动作注册表与数据面命令、冷区降级、断线语义、按键解析顺序、私钥枚举与 known_hosts 移除接口，原型同步校正 | S2-05 | done | `docs/03-implementation-design.md`、`docs/01-requirements.md`、`docs/02-architecture-design.md`、`docs/prototype/ui-prototype.html`、`review.md` | 2026-11-20 OWNER 逐条裁定后完成 |
| TASK-0003/S2-07 | S2 | 回写 `review.md` 逐条处置结果，重排接口编号使阅读顺序连续，跑 markdown-number-fix、harness-check 与 doc-lint --gate | S2-06 | done | `review.md`、`task.md`、`work-log.md`、`handoff-context.md` | 2026-11-20 处置回写完成，等 G2 确认 |
| TASK-0003/S2-08 | S2 | 按「全局体系一变就大改」的口径自查，补齐组合键规范形式、焦点归属、视图标识与出厂归属、设置项索引，重划 S6/S9 边界 | S2-07 | done | `docs/03-implementation-design.md`（v0.6）、`review.md`（3.4） | 2026-11-20 自查补齐，等 G2 确认 |
| TASK-0003/S2-09 | S2 | 按 OWNER 确认补 FR-058「设置项即配置项」并完成 G2 确认动作：两设计文档置 `confirmed` 并填确认人与日期 | S2-08 | done | `docs/01-requirements.md`（v1.9）、`docs/02-architecture-design.md`（v1.8）、`docs/03-implementation-design.md`（v0.7）、`review.md` | 2026-11-20 G2 通过 |

## 8 阻塞项

| ID | 原因 | 影响子任务 | 解除条件 | 状态 |
| --- | --- | --- | --- | --- |
|  | 无 |  |  | closed |

## 9 变更记录

| 日期 | 变更 | 作者 |
| --- | --- | --- |
| 2026-11-20 | 初始建任务（基于模板 v1.1）；设计形态定为「一份实现设计，超阈值按切片拆分」 | OWNER |
| 2026-11-20 | 评审 30 条问题处置完毕；B-03/B-04/B-06/B-07 经 OWNER 裁定改了需求口径并登记 NV-001 至 NV-006；接口编号按阅读顺序重排（命令 001–065、事件 066–088、内部接口 089–108、前端 109–115）；待 G2 确认 | design-writer |
| 2026-11-20 | G2 通过：ARCH-0001 v1.8 与 DD-0001 v0.7 置 `confirmed`（OWNER / 2026-11-20）；补 FR-058「设置项与配置键一一对应」（REQ-0001 v1.9），登记 NV-007 不做内置 JSONC 编辑器；快捷键预设方案经 OWNER 裁定不做 | OWNER |

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-19 | 任务粒度改为「一个任务一个可验收交付物」：`stage` 只填单阶段，`related_tasks` 只记上游；原始诉求仅根任务保留、下游引用；关联产物与阶段状态只列本任务；任务卡与分解合并、日志倒序、stakeholder 与确认人固定 OWNER、节引用用标题名 |
