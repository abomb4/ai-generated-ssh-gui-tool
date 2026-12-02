---
name: code-generator-rust
description: "在 S3 编码阶段按通用流程与 Rust 规范生成实现和测试，标注需求追溯，更新子任务状态。当进入编码阶段且目标语言为 Rust、需要写 Rust 模块或 crate 时使用。"
description_zh: "Rust 代码生成（需先过设计门禁）"
description_en: "Rust implementation generation"
version: 1.0.0
allowed-tools:
  - Read
  - Write
  - Edit
  - Glob
  - Grep
  - Bash
---

# Rust 代码生成器

流程、留痕与完成判据统一在 `workflow/coding.md`，规范统一在 `standards/`。**本文件只写阅读入口、交付物与高频错误提示；条款只在 `standards/` 存一份**——提示不是条款，与规范冲突时以规范为准。

## 1 使用前提

`docs/01-requirements.md`、`docs/02-architecture-design.md`、`docs/03-implementation-design.md` 均为 `confirmed`。未过 G1 / G2 直接停止，不得写业务代码。

## 2 阅读顺序

1. `workflow/coding.md` —— S3 流程与完成判据
2. `standards/_common.md` —— 语言无关的通用要求
3. `standards/rust.md` —— 错误处理、unsafe、所有权与并发边界
4. `docs/03-implementation-design.md` 中当前切片的「接口契约」，逐个 `API-xxx` 对齐

## 3 本语言交付物（通用交付物之外）

- `src/` 源码与 `tests/` 集成测试
- `Cargo.toml` / `Cargo.lock` 变更；新增依赖需在工作日志说明理由
- 静态检查命令与结果：`cargo fmt --check`、`cargo clippy -- -D warnings`、`cargo test`

## 4 高频错误自查

对照 `standards/rust.md` 的「不可让渡的硬约束」逐条过，最容易犯的是：

- 「错误」：可预期错误上没有 `unwrap` / `expect` / `panic!`
- 「unsafe」：每个 `unsafe` 都有 `// SAFETY:` 且作用域最小
- 「所有权」：没有用 `Rc<RefCell<T>>` 绕过借用检查
- 「并发」：`Arc<Mutex<T>>` 有锁边界说明，没有持锁跨 `.await`
- 「确定性」：稳定顺序用 `BTreeMap` / `Vec`，没依赖 `HashMap` 顺序

## 5 完成判据

见 `workflow/coding.md` 的「完成判据」；其中「硬约束逐条核对」一项，需在 `work-log.md` 写明已核对 `standards/rust.md` 的全部硬约束条目。
