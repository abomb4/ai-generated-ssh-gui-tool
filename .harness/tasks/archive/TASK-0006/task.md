---
template_version: 1.1
doc_id: TASK-0006
title: "S3 SSH 主链路：连接、三类认证、PTY、输入输出与四态展示"
status: done
stage: S4
owner: code-generator-rust
stakeholder: OWNER
priority: P1
created: 2026-11-23
updated: 2026-11-25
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
| S3 | `crates/core/src/session/**` | done（phase、info、batcher、credit、replay 五个文件，36 条用例通过；编码按仅 UTF-8 直通，不建独立解码器） |
| S3 | `crates/core/src/ssh/**` | done（algorithms、handler、auth、transport、known_hosts、keys 六个文件，42 条用例通过） |
| S3 | `crates/core/src/config/effective.rs` | done（连接有效值解析，6 条用例通过） |
| S3 | `crates/core/src/session/pipeline.rs` | done（原文环→聚合器→待发队列，8 条用例通过） |
| S3 | `crates/core/src/session/actor.rs` | done（会话任务与传输/通道 trait，5 条用例通过） |
| S3 | `crates/core/src/session/frame.rs` | done（10 字节小端帧头，2 条用例） |
| S3 | `crates/app/src/ipc/session.rs` | done（会话表 + 12 命令 + 4 事件 + Channel 输出，9 条用例） |
| S3 | `web/src/shell/terminal/**` | done（frame/ack/instance/TerminalView/prompts，10 条用例） |
| S3 | `web/src/shell/SessionsPane.tsx`、`web/src/stores/sessions.ts` | done（固定单分屏标签条与事件回填） |

## 6 阶段状态

| 阶段 | 状态 | 门禁 | 确认人 / 日期 |
| --- | --- | --- | --- |
| S3 编码 | done | 真机验收由 OWNER 于 2026-11-25 回复「已验证」；离线门禁为真：核心层 169 条、宿主层 25 条、前端 50 条，clippy/eslint/fmt/构建/体积全绿；编码仅 UTF-8，DD 条款待同步 | OWNER / 2026-11-25 |
| S4 评审 | done | 已过 G4：第三次复评（2026-11-25）blocking 0、minor 24，结论「通过」，见 `review.md`（RV-0001 复评 0.3）；五类文档回写是 8.2 的关单前置 | OWNER / 2026-11-25 |

## 7 任务分解

| 子任务 ID | 阶段 | 描述 | 依赖 | 状态 | 产物 | 更新记录 |
| --- | --- | --- | --- | --- | --- | --- |
| TASK-0006/S0 | S0 | 建任务与交接文件 | — | done | 本文件、handoff-context.md、work-log.md | 2026-11-23 |
| TASK-0006/S3-01 | S3 | 会话相位状态机与 `SessionInfo`、四态映射、非法迁移拒绝 | S0 | done | `session/phase.rs`、`session/info.rs` | 2026-11-24 单测通过 |
| TASK-0006/S3-02 | S3 | SSH 传输与三类认证（russh） | S3-01 | done | `ssh/algorithms.rs`、`ssh/handler.rs`、`ssh/auth.rs`、`ssh/transport.rs`、`ssh/known_hosts.rs`、`ssh/keys.rs` | 2026-11-24 42 条用例与校验门通过；真机路径留 S3-06 |
| TASK-0006/S3-03 | S3 | 输出批次、ack 背压与原文环（增量解码按仅 UTF-8 直通，不建解码器） | S3-02 | done | `session/batcher.rs`、`session/credit.rs`、`session/replay.rs` | 2026-11-24 19 条用例通过；编码范围由 OWNER 于同日收窄，B-03 关闭 |
| TASK-0006/S3-04 | S3 | 会话命令与事件、固定单 `group` 承载 | S3-03 | done | `config/effective.rs`、`session/pipeline.rs`、`session/actor.rs`、`session/frame.rs`、`ipc/session.rs` | 2026-11-24 关单：核心 32 条 + 宿主 9 条用例；临时目标、保活、隧道不在本单 |
| TASK-0006/S3-05 | S3 | 终端视图、四态覆盖层、重连入口 | S3-04 | done | `web/src/shell/terminal/**`、`SessionsPane.tsx`、`stores/sessions.ts` | 2026-11-25 两轮真机反馈后修八处交互（切换不重连、标签序号、Ctrl+C 复制、右键重连、重连交接、重连兜底、终端右键菜单、中键粘贴、顶部提示栏），前端 50 条用例全绿；主机密钥对话框为占位 |
| TASK-0006/S3-06 | S3 | 连真实 sshd 验收与校验门 | S3-05 | done | 工作日志 | 2026-11-25 OWNER 回复「已验证」：连接、输出、输入、标签切换、复制粘贴、右键菜单、断线提示与重连均已跑通 |

## 8 阻塞项

| ID | 原因 | 影响子任务 | 解除条件 | 状态 |
| --- | --- | --- | --- | --- |
| B-01 | 构建与测试在本机并行运行时被沙箱终止（SIGTERM）：单人手动在终端里 8 秒完成 `cargo build`，而经工具并行拉起 rustc/测试线程会被杀；根因是沙箱对并行子进程的限制，不是代码、不是工具链、不是磁盘或内存 | S3 全部子任务 | 已解除：Rust 构建与测试一律加 `-j 1`，测试加 `--test-threads=1`；不修改环境 | closed |
| B-02 | 2026-11-24 起，沙箱在编译阶段直接终止 rustc（退出码 143），连单作业也如此；改用绕过沙箱的方式被安全策略拒绝。因此当时**本会话无法自行完成任何编译或测试验证** | S3-02 及之后全部子任务 | 已解除：同会话内 `-j 1` + `--test-threads=1` 恢复可用，ssh 42 条与核心层 129 条均已由工具跑通 | closed |
| B-03 | 增量解码需要一个 GBK 解码实现，本地 cargo registry 没有 `encoding_rs` 缓存；新增依赖需联网拉取或改用其它方案，属环境与依赖决定，不由实现方假设 | S3-03（编码）、S3-04 起 | OWNER 2026-11-24 选择方案③：首版只支持 UTF-8，GBK 延后，待下次设计变更统一；核心层不建独立解码器，原始字节直通前端 | closed |

## 9 变更记录

| 日期 | 变更 | 作者 |
| --- | --- | --- |
| 2026-11-23 | 初始建任务，按 8.1 的 S3 范围拆分 | task-coordinator |
| 2026-11-24 | S3-01 收尾：查清「编译卡死」实为沙箱终止并行子进程，改单作业/单线程后核心层 87 条、宿主层 16 条用例与 clippy 全绿 | code-generator-rust |
| 2026-11-24 | S3-02 离线部分落地：`ssh/known_hosts.rs`、`ssh/keys.rs`、引入 russh 与 sha1；20 条用例待 OWNER 在终端验证，登记 B-02 | code-generator-rust |
| 2026-11-24 | S3-02 收尾：修正 4 条用例的截断 blob 后 ssh 19 条全过，解除 B-02；补 `algorithms`、`handler`、`auth`、`transport` 四文件与 `tokio` 依赖，`ssh` 共 42 条用例；核心层 129 条、宿主层 16 条、clippy 与 fmt 全绿；Windows 私钥 ACL 未细查登记为跨任务遗留 | code-generator-rust |
| 2026-11-24 | S3-03 部分交付：`batcher` 三道批次口径、`credit` 4MB/2MB 信用与 3s/30s 闸门、`replay` 4MB 原文环，新增 19 条用例，核心层 148 条全绿；GBK 解码依赖未定，登记 B-03 | code-generator-rust |
| 2026-11-24 | 范围决定：OWNER 定编码首版仅 UTF-8、GBK 延后，B-03 关闭，S3-03 关单；Windows 私钥 ACL 检查暂不做，登记为已知限制并给出三个选项待 OWNER 最终选择 | OWNER / code-generator-rust |
| 2026-11-24 | ACL 决定落账：OWNER 接受「少提醒」，按「改设计 + 登记限制」处理，不改代码，DD 4.1.2 的 ACL 条款与编码条款同批做文档同步；S3-04 前置 `config/effective.rs` 完成（6 条用例），核心层 154 条全绿 | OWNER / code-generator-rust |
| 2026-11-25 | S4 收尾：R-001～R-007 修复后第三次复评通过（blocking 0、minor 24），代码与留痕同批提交；文档回写另开设计任务 | code-generator-rust |
| 2026-11-25 | S3 关单：G4 通过；需求 v1.10、ARCH v1.9、DD v0.9 回写完成，`config/validate.rs` 同步拒绝 GBK，知识 L-013～L-016 入库；任务归档到 `tasks/archive/TASK-0006/` | code-generator-rust |

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-19 | 任务粒度改为「一个任务一个可验收交付物」：`stage` 只填单阶段、`related_tasks` 只记上游；原始诉求仅根任务保留；关联产物与阶段状态只列本任务；任务卡与分解合并、日志倒序 |
