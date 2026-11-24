# 交接摘要：TASK-0005

## 1 一句话现状

S2 连接库已实现并通过全部校验门：核心层配置仓储（原子写、迁移链、分组树、校验、搜索）、凭据服务（内存降级）、17 条 IPC 命令、左侧连接清单与编辑器；只差 OWNER 目视验收。

## 2 上游与依据

- 需求：`docs/01-requirements.md` FR-001 至 FR-006
- 架构：`docs/02-architecture-design.md` CMP-011、CMP-012
- 设计：`docs/03-implementation-design.md` 3.1、4.1.5、4.1.6、4.3.5、4.3.6、5.1、8.1
- 上游任务：TASK-0004（S1 骨架，已归档）

## 3 已确定的实现口径

- 数据文件：`<config_dir>/connections.json`，载荷为 `{schema_version, groups, connections}`；版本常量 `CURRENT_SCHEMA_VERSION = 1`。
- 写入：单写者互斥 + 临时文件 → `fsync` → 改名替换；失败保留旧文件并报 `E-CFG-003`；`.tmp` 失败时清理。
- 迁移：版本低于当前逐级迁移，迁移前备份 `.bak`；版本高于当前报 `E-CFG-001`，只读内存、不覆盖原文件。
- 损坏：备份后回退默认值，不阻断启动（`E-CFG-002` 记入通知）。
- 端口在模型层用 `u32`，校验 1 至 65535，保证 65536 能被字段级校验拒绝而不是反序列化失败。
- 校验失败用 `E-CFG-004` / `E-CFG-005`，`hint_ref` 填字段路径（如 `conn.port`、`conn.tunnels[0].bind_port`），前端据此高亮字段。
- 时间一律 UTC 毫秒；标识用 UUIDv4 字符串，由核心层生成。
- 凭据：`Vault` 接口 + `MemoryVault` 降级；系统钥匙串后端与补偿队列落盘未在本轮引入（见「已记待办」节）。

## 4 当前卡点

无阻塞。校验门全绿（Rust 86 条、前端 26 条、首屏 85.6KB），启动实测 `cfg_read` 读出 3 分组 / 3 连接、`conn_list` 返回 3 条，待 OWNER 目视左侧清单与编辑器。

## 5 验收步骤（OWNER）

1. 左侧应显示「生产环境（含子分组 华东：web-01）」「实验室」与根级 `jump`，共 3 条连接。
2. 双击 `web-01` 打开编辑器，改备注后保存，重启应用应保留。
3. 右键连接「删除」，确认后该条消失；重启后仍不存在。
4. 搜索框输入 `db`，只剩 `db-01`；清空后恢复。
5. 右键空白处「新建分组」，建完可重命名、删除；删分组不会删掉里面的连接。

## 6 已记待办（不在本任务范围）

1. 引入 `keyring` 后端并把补偿队列落盘（DD 4.1.6 的完整实现）；当前走降级分支，密码只在本次运行有效。
2. 快速连接与「单击连接即发起会话」属 S3，本任务只做到清单与编辑器。
3. 面板迁移、视图拖动、工具栏属 S7；本轮左面板固定 264px。

## 7 下一步（具体到动作）

1. `cargo fmt --all --check`、`cargo clippy --workspace --all-targets -- -D warnings`、`cargo test --workspace`。
2. `node scripts/gen-types.mjs` 后跑 `pnpm --dir web exec tsc --noEmit`、`eslint`、`vitest run`、`build`、`check:size`。
3. 启动 `./target/debug/LithTerm.exe --config-dir .devdata/s2`，目视：左侧清单、新建连接、重启后保留、删除后凭据消失。
4. 通过后关单归档，开 S3（SSH 主链路）。
