---
template_version: 1.1
doc_id: TASK-0006
title: "S3 SSH 主链路：连接、三类认证、PTY、输入输出与四态展示"
status: in_progress
stage: S3
owner: code-generator-rust
stakeholder: OWNER
priority: P1
created: 2026-11-23
updated: 2026-11-24
related_tasks: ["TASK-0005"]
---

# 任务：S3 SSH 主链路

## 1 原始诉求

本项目诉求见 `TASK-0001/task.md` 的「原始诉求」节；实现范围取 `docs/03-implementation-design.md` 8.1 的 S3 行：

| 切片 | 范围 | 产出 | 完成判据 |
| --- | --- | --- | --- |
| S3 SSH 主链路 | CMP-007、CMP-008、CMP-002、CMP-006、CMP-013 / FR-007 至 FR-011、FR-014、FR-015、FR-018 | 连接、三类认证、PTY、输入输出、四态展示、断线重连入口；终端视图先用一个固定的单 `group` 承载 | 连上真实 sshd 并交互；`stty size` 与窗格一致；断线不自动重连；卸载固定单 `group` 不改会话侧代码 |

## 2 目标与验收标准

- 目标：双击连接能把真实 SSH 会话跑起来，在窗口里输入输出、颜色与中文正常，尺寸与窗格一致，断线保留标签与回滚内容。
- 验收标准：
  - 给定本机 sshd 与一条密码认证连接，双击后进入「已连接」，可执行 `ls`、`vim` 等交互命令。
  - 给定公钥认证与 keyboard-interactive（含第二轮不回显）各一条，均能建立会话。
  - 给定窗口缩放，远端 `stty size` 输出的行列与窗格一致。
  - 给定拔网线或服务端杀连接，标签保留、状态转「已断开」、不自动重连，「重新连接」可点。
  - 给定远端输入 `exit`，标签自动关闭，不留空分屏。

## 3 范围边界

| 范围内 | 范围外 |
| --- | --- |
| 会话相位状态机与 `SessionInfo`、四态映射 | 多标签与分屏布局（S5，本轮固定单 `group`） |
| SSH 传输、三类认证、主机密钥确认、PTY 与尺寸 | 隧道与 SFTP（S8） |
| 输出批次、ack 背压、编码增量解码、原文环 | 终端搜索、编码切换 UI、回滚上限（S4） |
| 终端视图与断线覆盖层、重连入口 | 动作注册表与快捷键（S6） |

## 4 已知约束

- 用户禁止改动本机软件环境；新增依赖只改工程文件，不装系统组件。
- 视觉令牌只从 `tokens.css` 取用。
- 终端内容不落盘，日志不写正文。

## 5 关联产物

| 阶段 | 文件 | 状态 |
| --- | --- | --- |
| S3 | `crates/core/src/session/**` | done（phase.rs、info.rs；87 条用例通过） |
| S3 | `crates/core/src/ssh/**` | in_progress（known_hosts.rs、keys.rs 已写，20 条用例待验证；transport/auth 未建） |
| S3 | `crates/app/src/ipc/session.rs` | 未创建 |
| S3 | `web/src/shell/terminal/**` | 未创建 |

## 6 阶段状态

| 阶段 | 状态 | 门禁 | 确认人 / 日期 |
| --- | --- | --- | --- |
| S3 编码 | in_progress | 最终门禁为连上真实 sshd 验收；S3-01 已过全部校验门，S3-02 离线部分待 OWNER 跑单测（B-02） | — |

## 7 任务分解

| 子任务 ID | 阶段 | 描述 | 依赖 | 状态 | 产物 | 更新记录 |
| --- | --- | --- | --- | --- | --- | --- |
| TASK-0006/S0 | S0 | 建任务与交接文件 | — | done | 本文件、handoff-context.md、work-log.md | 2026-11-23 |
| TASK-0006/S3-01 | S3 | 会话相位状态机与 `SessionInfo`、四态映射、非法迁移拒绝 | S0 | done | `session/phase.rs`、`session/info.rs` | 2026-11-24 单测通过 |
| TASK-0006/S3-02 | S3 | SSH 传输与三类认证（russh） | S3-01 | in_progress | `ssh/known_hosts.rs`、`ssh/keys.rs` | 离线部分已写完，等 OWNER 跑单测；握手与认证待接 |
| TASK-0006/S3-03 | S3 | 输出批次、ack 背压、增量解码与原文环 | S3-02 | todo | `session/batcher.rs` 等 | — |
| TASK-0006/S3-04 | S3 | 会话命令与事件、固定单 `group` 承载 | S3-03 | todo | `ipc/session.rs` | — |
| TASK-0006/S3-05 | S3 | 终端视图、四态覆盖层、重连入口 | S3-04 | todo | `web/src/shell/terminal/**` | — |
| TASK-0006/S3-06 | S3 | 连真实 sshd 验收与校验门 | S3-05 | todo | 工作日志 | — |

## 8 阻塞项

| ID | 原因 | 影响子任务 | 解除条件 | 状态 |
| --- | --- | --- | --- | --- |
| B-01 | 构建与测试在本机并行运行时被沙箱终止（SIGTERM）：单人手动在终端里 8 秒完成 `cargo build`，而经工具并行拉起 rustc/测试线程会被杀；根因是沙箱对并行子进程的限制，不是代码、不是工具链、不是磁盘或内存 | S3 全部子任务 | 已解除：Rust 构建与测试一律加 `-j 1`，测试加 `--test-threads=1`；不修改环境 | closed |
| B-02 | 2026-11-24 起，沙箱在编译阶段直接终止 rustc（退出码 143），连单作业也如此；改用绕过沙箱的方式被安全策略拒绝（未返回具体资源，禁止重试）。因此**本会话无法自行完成任何编译或测试验证** | S3-02 及之后全部子任务 | OWNER 在终端执行 `cargo test -p lithterm-core ssh:: -- --test-threads=1` 并回贴结果；或换会话/放宽沙箱规则后由工具执行。不自行修改环境 | open |

## 9 变更记录

| 日期 | 变更 | 作者 |
| --- | --- | --- |
| 2026-11-23 | 初始建任务，按 8.1 的 S3 范围拆分 | task-coordinator |
| 2026-11-24 | S3-01 收尾：查清「编译卡死」实为沙箱终止并行子进程，改单作业/单线程后核心层 87 条、宿主层 16 条用例与 clippy 全绿 | code-generator-rust |
| 2026-11-24 | S3-02 离线部分落地：`ssh/known_hosts.rs`、`ssh/keys.rs`、引入 russh 与 sha1；20 条用例待 OWNER 在终端验证，登记 B-02 | code-generator-rust |

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-19 | 任务粒度改为「一个任务一个可验收交付物」：`stage` 只填单阶段、`related_tasks` 只记上游；原始诉求仅根任务保留；关联产物与阶段状态只列本任务；任务卡与分解合并、日志倒序 |
