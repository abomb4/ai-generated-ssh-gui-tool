# 工作日志：TASK-0006

> 倒序：最新记录在最上面。

## 1 状态摘要

- 当前子任务：TASK-0006/S3-04（会话命令与事件、固定单 `group` 承载）——前置的有效值解析与输出流水线已完成
- 已完成并验证：会话相位状态机、`SessionInfo`、四态映射与非法迁移拒绝；SSH 传输与三类认证（`ssh/**` 六个文件，42 条用例）；输出批次、ack 背压与 4MB 原文环（19 条用例）；连接有效值解析（6 条用例）；输出流水线（8 条用例）
- 已写未验证：无
- 下一步：写 `crates/app/src/ipc/session.rs` 的会话命令与事件，把 `SshTransport`、`OutputPipeline` 组装成每会话一个任务

## 2 日志

- [2026-11-24 19:20] [S3] [code-generator-rust] 动作：落 S3-04 的第二块前置（输出流水线）；结果：①新增 `session/pipeline.rs`，把「先写原文环、再进聚合器、成批进待发队列、按 2MB 在途发送、按 ack 回收」的顺序收在一处，时间一律由调用方传入，便于用可暂停时钟做确定性测试；②`flush_ready` 在待发不足 4MB 时返回「可继续读」，越限返回「停读」且把超出部分留在聚合器，避免丢字节；③`OutputCredit` 补 `has_room`，入队前先判容量，杜绝「先取批再入队失败」的丢数据路径；④8 条用例覆盖原文环同步、余量留批、4MB 停读、ack 后恢复、2MB 在途闸门、3s/30s 闸门、序号连续、空输入；核心层 162 条全绿，clippy 与 fmt 无差异；下一步：会话任务与会话命令层

- [2026-11-24 18:10] [S3] [code-generator-rust] 动作：落 S3-04 的前置并收尾 ACL 决定；结果：①新增 `config/effective.rs`——按「连接值 → 全局值 → 内置默认」求 `EffectiveConnection`（超时、保活与静默周期、质询上限、主机密钥策略、登录后命令、私钥路径、编码、`TERM`、回滚行数、监听地址），越界夹取并 warn，编码只认 UTF-8、其它值回退并 warn；②把六组取值范围常量上移到 `config/mod.rs`，`validate.rs` 改为引用同一份常量，避免两处漂移；③6 条用例覆盖默认值、覆盖优先、越界夹取、编码回退、私钥路径优先级、空白文本按未设置；核心层 154 条、`clippy -D warnings`、`fmt` 全绿；④ACL 决定落账：OWNER 明确「少提醒就少提醒，不管」，按方案②处理——不改代码，设计条款（DD 4.1.2 第 4 条「Windows 查 ACL」）登记为偏离，与编码偏离同批做文档同步；下一步：会话管理器与命令层

- [2026-11-24 17:05] [S3] [task-coordinator] 动作：记录 OWNER 对两项范围的决定；结果：①编码——首版只支持 UTF-8，GBK 与编码切换延后，核心层不建独立解码器、原始字节直通前端，B-03 关闭为方案③，S3-03 关单（批次/背压/原文环 19 条用例已过）；②私钥检查——OWNER 表示无法判断 Windows ACL 一项，已按其「重要性低」的口径整理三个选项（补实现 / 改设计登记限制 / 折中启发式），推荐「改设计并在首版登记限制」，等一句确认后落账，不擅自改代码；③偏离提醒：`config/validate.rs` 仍允许 `encoding` 取 GBK，与「仅 UTF-8」不一致，该收窄属设计变更，待文档同步时一并处理，不在本次改代码

- [2026-11-24 16:20] [S3] [code-generator-rust] 动作：落 S3-03 的离线部分（批次、背压、原文环）；结果：①`session/batcher.rs`——累计 64KB 或距上批 16ms 成批，单批上限 256KB，余量留待下批，序号从 1 自增；②`session/credit.rs`——待发上限 4MB（超限返回 false 由调用方停读）、在途上限 2MB、`term_ack` 按 `seq` 整体移出在途并以累计 `bytes` 覆盖已用额度（不按批累加）、3s 转暂停 30s 转停止的两档闸门、`E-IPC-002` 错误构造；③`session/replay.rs`——4MB 固定环，写覆盖最早字节，`first_line` 随被覆盖的换行递增，`snapshot` 按最早到最新一次取出；④核心层 148 条用例（新增 19 条）全过，`clippy -D warnings` 与 `fmt` 无差异；⑤编码模块未动：本地 registry 无 `encoding_rs` 缓存，GBK 解码依赖需 OWNER 决定，登记 B-03；下一步：等 B-03 的决定

- [2026-11-24 15:40] [S3] [code-generator-rust] 动作：验证 S3-02 离线部分并补齐传输与认证；结果：①跑 `cargo test -p lithterm-core ssh::` 发现 4 条失败——用例传的是截断 blob（`AAAAC3Nza`），与判定要求的「整串相等」不符，改为完整 blob 常量后 19 条全过，B-02 解除（本会话可编译，单作业单线程口径不变）；②`algorithms.rs`：四组三级清单（推荐/兼容/已废弃）+ 架构默认清单 + `sanitized` 去未知去重 + 转 russh `Preferred`（某组为空报 `E-NET-301`）+ `NegotiatedAlgorithms::risk()` 给出本次实际使用的已废弃算法；③`handler.rs`：`ClientHandler` 实现 russh 回调，`check_server_key` 交 `known_hosts::check` 判定——`Trusted` 接受，`Changed`/`Revoked` 阻断（`E-HOST-002`/`003`），`Unknown` 按策略询问（严格模式或没有确认入口直接 `E-HOST-001`），确认后写失败只 warn（`E-HOST-004` 不阻断本次连接），`kex_done` 记录协商结果，`classify` 映射 russh 错误到错误码表；④`auth.rs`：密码、公钥、keyboard-interactive 回退三类认证，私钥读取前检查权限（Unix 组与其他位），RSA 用 SHA-256，每轮往返 30s 超时且等待用户应答不计入，质询轮次上限 8；⑤`transport.rs`：`lookup_host` 解析（`E-NET-003`）、按超时建 TCP（`E-NET-001`/`002`）、握手、`wait_handshake`、`authenticate`、`open_pty`（列行下界 1）、`write`/`resize`/`next_event`/`close`、`disconnect`；⑥依赖新增 `tokio`（net/time/sync）；⑦校验门：`cargo fmt` 无差异，`cargo clippy -p lithterm-core --all-targets -j 1 -- -D warnings` 通过，核心层 129 条（新增 42 条）与宿主层 16 条全过；遗留：Windows 私钥 ACL 只确认可读、未做细查，已登记；真机 sshd 验收属 S3-06；下一步：S3-03 输出批次与背压

- [2026-11-24 11:20] [S3] [task-coordinator] 动作：按 OWNER 要求核对并按实况补齐留痕；结果：①发现 `handoff-context.md` 与 `tasks/INDEX.md` 仍停在 11-23「编译卡死、待机器恢复」的旧结论，未反映 S3-01 已过校验门、S3-02 离线部分已写、以及本会话编译被安全策略阻断；②已重写交接摘要为八节（现状、依据、已验证、已写未验证、卡点、下一步到具体动作、跨任务遗留、环境口径），补登 B-02 阻塞项与具体解除命令；③任务卡关联产物与阶段状态更新为实况，变更记录补两条；④索引下一步改写为「先由 OWNER 跑 ssh 单测」；下一步：等 OWNER 回贴单测结果
- [2026-11-24 10:55] [S3] [code-generator-rust] 动作：落地 S3-02 的离线部分（known_hosts 与私钥发现）；结果：①新增 `crates/core/src/ssh/known_hosts.rs`——按 OpenSSH 行语义解析（标记、主机列表、类型、base64），匹配顺序 `[host]:port` → 裸主机 → 通配符 → `|1|salt|hash` 哈希行，`@revoked` 优先阻断，`!` 排除项优先于正向模式；提供 `check`/`learn`/`forget`/`count`，写入走临时文件改名；②新增 `crates/core/src/ssh/keys.rs`——只读 `~/.ssh` 一层，按首 200 字节判型，OpenSSH 容器解出 `cipher` 字段判加密，PEM 查 `Proc-Type`，算法名取同目录 `.pub` 首字段，固定名优先排序；③`ssh/mod.rs` 与 `lib.rs` 已导出，新增 `sha1` 依赖（与 russh 共用同一份，仅用于 HMAC-SHA1）；④共 20 条用例待跑（known_hosts 13 条、keys 6 条、通配 1 条）；⑤本会话沙箱会终止 rustc（退出码 143），且绕过沙箱的调用被安全策略拒绝，按约定停手交 OWNER 验证；下一步：OWNER 跑 `cargo test -p lithterm-core ssh:: -- --test-threads=1` 回贴结果，通过后接入 russh 握手与认证
- [2026-11-24 09:20] [S3] [code-generator-rust] 动作：查清编译「卡死」根因并跑通 S3-01 校验；结果：①OWNER 在自己终端执行 `cargo build --lib` 8 秒、`cargo test --no-run` 23 秒完成，证明代码与工具链无问题；②工具侧并行拉起 rustc 与测试线程时被沙箱以 SIGTERM 终止，改为单作业与单线程后正常；③`lithterm-core` 87 条用例单线程全过（含状态机 6 条、1000 条搜索、并发写、迁移备份），`lithterm-app` 16 条用例全过；④`cargo clippy --workspace --all-targets -j 1 -- -D warnings` 通过（8m20s），`cargo fmt` 无差异；⑤根因与后续命令口径写入 B-01 并关闭；下一步：S3-02 引入 russh 做传输与认证（先确认依赖可下载）
- [2026-11-24 08:55] [S3] [code-generator-rust] 动作：重试单测并做定位实验；结果：①`cargo check -p lithterm-core` 59 秒通过；②`cargo test --no-run`、`cargo build --lib` 均在 rustc 启动约 0.4 秒 CPU 后停滞，3 至 12 分钟无输出；③临时移除 `session` 模块后同样停滞，说明与本次新增代码无关；④`CARGO_INCREMENTAL=0`、独立目标目录、换一个终端执行均同样停滞；⑤`rustc` 单独编译临时文件 2.8 秒正常，磁盘剩 62GB、可用内存 11GB；已恢复 `lib.rs`、终止全部编译进程、未改任何环境设置；下一步：请 OWNER 决定是否重启会话或机器后重试
- [2026-11-23 20:14] [S3] [code-generator-rust] 动作：跑 S3-01 单测时本机编译卡死，按 OWNER「工具异常要停下反馈」的约定停止重试；结果：`cargo check -p lithterm-core` 1m47s 通过（库代码可编译），`cargo test -p lithterm-core --lib --no-run` 三次尝试均在「Compiling lithterm-core」处停滞 3 至 12 分钟，进程里 12 个 rustc 的 CPU 合计不足 6 秒（属阻塞而非算力不足），换独立 `CARGO_TARGET_DIR` 同样卡；已终止全部相关任务，未改动任何环境设置；影响：S3-01 的 6 条状态机用例尚未运行，任务保持 in_progress，待机器恢复后重跑；下一步：重试单测，通过后再引入 russh
- [2026-11-23 19:15] [S3] [code-generator-rust] 动作：按 8.1 的 S3 范围建任务并实现第一块不依赖网络的基石——会话相位状态机；结果：新增 `session/phase.rs`（九个相位、事件到迁移的映射、非法事件返回 `E-INTL-001`）与 `session/info.rs`（`SessionInfo`、四态映射、`suspect` 与尺寸下界），用例覆盖全部合法迁移与非法事件；下一步：引入 russh 实现传输与认证
