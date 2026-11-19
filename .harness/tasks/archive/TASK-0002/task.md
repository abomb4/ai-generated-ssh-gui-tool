---
template_version: 1.1
doc_id: TASK-0002
title: "S2 架构设计：跨平台终端工具 terminal-tarui（ARCH-0001）"
status: done
stage: S2
owner: design-writer
stakeholder: OWNER
priority: P1
created: 2026-11-19
updated: 2026-11-19
related_tasks: ["TASK-0001"]
---

# 任务：S2 架构设计（ARCH-0001）

## 1 原始诉求

本项目诉求见 `tasks/archive/TASK-0001/task.md` 的「原始诉求」节，此处不复制原文。本任务承接其中与架构直接相关的部分：

- 形态与选型：跨平台桌面 GUI（Windows / macOS / Linux），排除 Qt（授权）与 Electron（内存），方向为 Tauri + xterm.js，须在设计里论证可行性与风险，不作为既定结论。
- 结构：左侧边栏（连接 / 会话 / 文件）+ 右侧多标签与分屏主区，菜单栏式经典工具软件风格。
- 能力面：连接管理与隧道、私钥与密码认证、批量输入、快捷命令、命令面板、明暗主题与终端主题定制。
- 规模与开销：8 会话常驻内存显著低于 Tabby；单窗格 10 万行回滚；启动时间与安装包体积有量化指标。

## 2 目标与验收标准

- 目标：产出 `docs/02-architecture-design.md`（ARCH-0001）并通过 G2，使 56 条 FR、29 条 NFR、9 条约束全部有组件级落点，为后续 14 份模块设计提供接口与依赖基线。
- 验收标准：
  - 给定需求基线 v1.1，设计文档中每条 `FR` / `NFR` / `C` 都能追溯到具体组件或设计章节，`doc-lint --gate` 0 error。
  - 给定 14 个 `CMP`，每个组件有职责边界、依赖方向与对应的模块设计编号（`MOD-0001-xx`）。
  - 给定任一关键技术选型（Tauri、russh、xterm.js、keyring、状态管理），有 `ADR` 记录备选方案、结论与负面代价。
  - 给定 `STRIDE` 威胁清单，每类威胁有落到具体组件的缓解措施。
  - 给定内存与吞吐预算，给出分场景估算表、超限判据与后路。

## 3 范围边界

| 范围内 | 范围外 |
| --- | --- |
| 架构设计文档 ARCH-0001：目标原则、上下文边界、组件划分、部署与运行视图、技术选型与 ADR、外部接口、关键机制、威胁建模、NFR 与约束落实、演进兼容、风险、需求追溯 | 14 份模块设计（G2 后按 `CMP` 另开任务） |
| 关键技术事实核实（框架版本、库能力边界、渲染与 IPC 吞吐） | 源码实现、原型出包与实测（S3） |
| 组件间契约与错误码体系的顶层约定 | UI 视觉稿与具体像素级布局 |

## 4 已知约束

- 需求基线 `REQ-0001` v1.1 已 `confirmed`（v1.1 为 OWNER 于 2026-11-19 补充确认便携适用范围与发布形态）；本任务不得静默改需求结论，发现矛盾必须记入 `Q-xxx` 并走需求变更，不得在设计里静默改口径。
- 技术栈方向为 Tauri 2 + React + xterm.js，但必须以 ADR 论证并写明负面代价。
- 终端渲染组件限定 xterm.js（需求硬约束 `C-xxx`）。
- 单人 + AI 协作，首版范围必须可收敛。

## 5 关联产物

| 阶段 | 文件 | 状态 |
| --- | --- | --- |
| S2 | `docs/02-architecture-design.md` | confirmed（v1.0 基线，G2 已确认） |

## 6 阶段状态

| 阶段 | 状态 | 门禁 | 确认人 / 日期 |
| --- | --- | --- | --- |
| S0 接手 | done | — | OWNER / 2026-11-19 |
| S2 设计 | done | G2 已确认 | OWNER / 2026-11-19 |

## 7 任务分解

| 子任务 ID | 阶段 | 描述 | 依赖 | 状态 | 产物 | 更新记录 |
| --- | --- | --- | --- | --- | --- | --- |
| TASK-0002/S0 | S0 | 按「一交付物一任务」粒度从 TASK-0001 拆出，建卡与交接文件 | — | done | 本文件、handoff-context.md、work-log.md | 2026-11-19 建卡 |
| TASK-0002/S2-01 | S2 | 架构主体：目标原则、上下文边界、14 组件、部署与运行视图、内存预算 | S0 | done | docs/02-architecture-design.md | 2026-11-19 完成 |
| TASK-0002/S2-02 | S2 | 技术选型与 13 条 ADR（每条含备选方案与负面代价） | S2-01 | done | docs/02-architecture-design.md | 2026-11-19 完成 |
| TASK-0002/S2-03 | S2 | 9 个外部接口、并发与流控、错误码体系、12 条 STRIDE 威胁 | S2-02 | done | docs/02-architecture-design.md | 2026-11-19 完成 |
| TASK-0002/S2-04 | S2 | 29 条 NFR 与 8 条约束逐条落实、56 条 FR 追溯、完成度自检 | S2-03 | done | docs/02-architecture-design.md | 2026-11-19 完成，doc-lint 0 error |
| TASK-0002/S2-06 | S2 | 补充配置目录解析与便携模式判定（三平台路径表、`portable-config` 标记、ADR-014、R-09） | S2-03 | done | docs/02-architecture-design.md（v0.2） | 2026-11-19 OWNER 追问后补充，doc-lint 0 error |
| TASK-0002/S2-07 | S2 | 补充发布物形态：安装包与免安装包双变体、`BUILD_FLAVOR` 判定、便携仅免安装包；同步需求 v1.1 的 C-009 | S2-06 | done | docs/02-architecture-design.md（v0.3）、docs/01-requirements.md（v1.1） | 2026-11-19 OWNER 确认出双包后补充，doc-lint 0 error |
| TASK-0002/S2-08 | S2 | 按 OWNER 对第二轮自审的八条答复修订：ack 背压闭环、吞吐口径、行数分档与内存提示、缺包指向 README、实例隔离按数据目录、新窗口重建语义、窗口几何退出时写、算法 allow list；新增命名契约与验证计划两章、ADR-015~017、R-10~R-12 | S2-07 | done | docs/02-architecture-design.md（v0.4） | 2026-11-19 完成，doc-lint 0 error / 15 warning（均为未建 MOD 引用） |
| TASK-0002/S2-09 | S2 | 按 OWNER 第三轮意见修订：吞吐去指标化（只承诺体验）、冷区改落磁盘（参照 Konsole）、ADR-015 补官方插件说明与选型、ADR-016 改三级风险标注 | S2-08 | done | docs/02-architecture-design.md（v0.5） | 2026-11-19 完成，doc-lint 0 error / 15 warning |
| TASK-0002/S2-10 | S2 | 按 OWNER 意见补冷区落盘加密：ADR-018（每会话内存密钥 + ChaCha20-Poly1305 分块认证加密）、密钥生命周期、错误码 `E-PLAT-201/202`、T-013/R-13/SPIKE-B 同步 | S2-09 | done | docs/02-architecture-design.md（v0.6） | 2026-11-19 完成，doc-lint 0 error |
| TASK-0002/S2-05 | S2 | 提交 G2 确认；确认后置 `confirmed` / v1.0 | S2-10 | done | docs/02-architecture-design.md（status=confirmed，v1.0） | 2026-11-19 G2 确认，`doc-lint --gate` 0 error |

## 8 阻塞项

| ID | 原因 | 影响子任务 | 解除条件 | 状态 |
| --- | --- | --- | --- | --- |
| 无 | — | — | — | — |

## 9 变更记录

| 日期 | 变更 | 作者 |
| --- | --- | --- |
| 2026-11-19 | 初始建任务（基于模板 v1.1）：从 TASK-0001 拆出 S2 架构设计，承接已完成的 v0.1 草稿，等待 G2 | OWNER |
| 2026-11-19 | 补 S2-06：配置目录与便携模式由一句 `data/` 展开为路径表 + 判定语义 + ADR-014 + 风险 R-09，设计升 v0.2 | design-writer |
| 2026-11-19 | 补 S2-07：按 OWNER 确认（出 zip 与安装包、密码不随包迁移可接受）回写需求 v1.1（FR-053 收敛、新增 C-009），设计升 v0.3 并新增 4.2 发布物形态 | design-writer |
| 2026-11-19 | 补 S2-08：自审问题按 OWNER 逐条答复落地，设计升 v0.4。新增 4.3 实例模型、4.4 多窗口语义、7.7 回滚缓冲、第 8 章命名契约、第 12 章验证计划；ADR-005/006/007/014 重写结论，新增 ADR-015~017；背压由单向队列改为 ack 信用闭环 | design-writer |

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-19 | 任务粒度改为「一个任务一个可验收交付物」：`stage` 只填单阶段，`related_tasks` 改为单向记录上游；原始诉求仅根任务保留、下游引用；关联产物与阶段状态只列本任务，不再预写下游 |
