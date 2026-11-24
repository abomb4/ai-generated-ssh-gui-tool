# 活跃任务索引

> 接手时只读本文件与 `active/` 目录。归档任务见 `archive/INDEX.md`，默认不检索。

| 任务 ID | 标题 | 阶段 | 状态 | 下一步 | 更新 |
| --- | --- | --- | --- | --- | --- |
| TASK-0006 | S3 SSH 主链路：连接、三类认证、PTY、输入输出与四态展示 | S3 | in_progress | S3-01 已过校验门；S3-02 的 `known_hosts`/`keys` 已写、20 条用例待跑（B-02：本会话无法编译）——请 OWNER 在终端跑 `cargo test -p lithterm-core ssh:: -- --test-threads=1` 并回贴，通过后写 `ssh/handler.rs` 与 `ssh/transport.rs` | 2026-11-24 |

<!-- 新任务按最大序号 +1 递增登记；一个任务只承载一个可验收交付物，关单后从本表移除并写入 archive/INDEX.md -->
