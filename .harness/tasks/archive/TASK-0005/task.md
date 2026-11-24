---
template_version: 1.1
doc_id: TASK-0005
title: "S2 连接库：连接与分组增删改查、凭据引用、连接清单视图"
status: done
stage: S3
owner: code-generator-rust
stakeholder: OWNER
priority: P1
created: 2026-11-23
updated: 2026-11-23
related_tasks: ["TASK-0004"]
---

# 任务：S2 连接库

## 1 原始诉求

本项目诉求见 `TASK-0001/task.md` 的「原始诉求」节。本交付物对应其中「连接管理」部分，并沿用 OWNER 在 2026-11-23 的指示：不关注实现路线与细节，按流程自行推进实现。

DD-0001 8.1 的 S2 行：

| 切片 | 范围 | 产出 | 完成判据 |
| --- | --- | --- | --- |
| S2 连接库 | CMP-011、CMP-012、CMP-004、CMP-005 / FR-001 至 FR-006 | 连接与分组增删改查、搜索、凭据引用、连接清单视图 | 重启后数据保留；删除连接后凭据条目消失；搜索 1000 条在 200ms 内 |

## 2 目标与验收标准

- 目标：用户可以在左侧面板新建、编辑、复制、删除、移动连接与分组，数据落在 `connections.json`，重启后原样恢复；连接清单支持按名称、主机、用户名搜索。
- 验收标准：
  - 给定全新数据目录，启动后自动生成 `connections.json`（`schema_version` 为当前版本），连接清单显示空状态与「新建连接」入口。
  - 给定新建一条连接并重启应用，清单仍显示该连接，字段逐一相等。
  - 给定同一分组内新建重名连接，保存被拒并指出冲突项；端口为 0 或 65536 时被拒并指出字段。
  - 给定 1000 条连接，输入搜索串，`conn_list` 返回耗时不超过 200ms。
  - 给定删除连接且同时删凭据，`cred_exists` 返回假。
  - 给定把分组拖入自己的子孙，操作被拒；删除含子分组与连接的分组，子项上移到父级。
  - 给定 `schema_version` 为 0 的旧文件，启动时逐级迁移并留 `.bak`；版本高于当前时报 `E-CFG-001` 且不覆盖原文件。

## 3 范围边界

| 范围内 | 范围外 |
| --- | --- |
| 连接、分组、隧道规则的模型与校验；`connections.json` 单写者原子写与迁移链 | 会话、SSH 连接（S3） |
| 凭据引用的保存、删除、存在性查询与钥匙串不可用降级 | 快捷命令、快捷键、终端主题、设置六类（S6/S9） |
| `conn_*`、`group_*`、`cred_*`、`cfg_read` 命令与 `conn:changed` 事件 | 面板迁移、拖动视图、状态栏扩展（S7） |
| 左侧连接清单视图、搜索、右键菜单、连接编辑器三页签 | 快速连接与会话发起（S3） |
| 搜索与排序、最近使用查询 | 导出导入（S9）、多窗口 |

## 4 已知约束

- 用户明确禁止改动本机软件环境；构建只用现有工具链。
- 系统钥匙串后端（keyring）不在本轮引入：按 DD 4.1.6 第 4 条的降级分支实现，密码只保存在进程内存并提示「本次运行有效」；持久化钥匙串与补偿队列落盘待后续任务补齐，已记入交接摘要。
- 视觉令牌只从 `tokens.css` 取用，组件样式不写字面量。

## 5 关联产物

| 阶段 | 文件 | 状态 |
| --- | --- | --- |
| S3 | `crates/core/src/config/**` | done |
| S3 | `crates/core/src/credential/**` | done |
| S3 | `crates/app/src/ipc/conn.rs`、`crates/app/src/ipc/cred.rs` | done |
| S3 | `web/src/shell/connections/**`、`web/src/stores/connections.ts` | done |
| S3 | `web/src/ipc/gateway.ts`、`web/src/ipc/parse.ts`、`web/src/locales/zh-CN.json` | done |
| S3 | `web/src/styles/shell.css` | done |

## 6 阶段状态

| 阶段 | 状态 | 门禁 | 确认人 / 日期 |
| --- | --- | --- | --- |
| S3 编码 | done | 校验门全绿（Rust 86 条 / 前端 26 条 / 首屏 85.6KB）；启动实测读到 3 分组 3 连接；OWNER 关闭窗口未反馈异常 | OWNER / 2026-11-23 |

## 7 任务分解

| 子任务 ID | 阶段 | 描述 | 依赖 | 状态 | 产物 | 更新记录 |
| --- | --- | --- | --- | --- | --- | --- |
| TASK-0005/S0 | S0 | 建任务与交接文件 | — | done | 本文件、handoff-context.md、work-log.md | 2026-11-23 |
| TASK-0005/S3-01 | S3 | 领域模型与校验：连接、分组、隧道、覆盖项、字段级错误 | S0 | done | `config/model.rs`、`config/validate.rs` | 2026-11-23 |
| TASK-0005/S3-02 | S3 | 配置仓储：单写者原子写、迁移链、分组树与 CRUD、搜索 | S3-01 | done | `config/store.rs`、`config/migrate.rs`、`config/group.rs` | 2026-11-23 |
| TASK-0005/S3-03 | S3 | 凭据服务：Vault 接口、内存降级、补偿队列 | S0 | done | `credential/**` | 2026-11-23 |
| TASK-0005/S3-04 | S3 | 宿主 IPC：`conn_*`、`group_*`、`cred_*`、`cfg_read`、`conn:changed` | S3-02、S3-03 | done | `ipc/conn.rs`、`ipc/cred.rs` | 2026-11-23 |
| TASK-0005/S3-05 | S3 | 界面：连接清单、右键菜单、连接编辑器三页签、错误提示 | S3-04 | done | `web/src/shell/connections/**` | 2026-11-23 |
| TASK-0005/S3-06 | S3 | 校验门与手工验收：fmt/clippy/test/tsc/lint/vitest/build、1000 条搜索、重启保留 | S3-05 | done | 工作日志自查记录 | 2026-11-23 全绿 |

## 8 阻塞项

| ID | 原因 | 影响子任务 | 解除条件 | 状态 |
| --- | --- | --- | --- | --- |
| — | 无 | — | — | closed |

## 9 变更记录

| 日期 | 变更 | 作者 |
| --- | --- | --- |
| 2026-11-23 | 初始建任务，锁定 S2 切片范围 | task-coordinator |
| 2026-11-23 | S2 关单：连接库、凭据降级、17 条命令、连接清单与编辑器落地；校验门全绿；设计差异回写 DD v0.8 | code-generator-rust |

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-19 | 任务粒度改为「一个任务一个可验收交付物」：`stage` 只填单阶段，`related_tasks` 只记上游；原始诉求仅根任务保留、下游引用；关联产物与阶段状态只列本任务；任务卡与分解合并、日志倒序、stakeholder 与确认人固定 OWNER、节引用用标题名 |
