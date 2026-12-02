---
name: code-generator-shell
description: "在 S3 编码阶段按通用流程与 Shell 规范生成脚本和验证用例，标注需求追溯，更新子任务状态。当进入编码阶段且需要写 bash 脚本、构建脚本、运维脚本时使用。"
description_zh: "Shell 脚本生成（需先过设计门禁）"
description_en: "Shell script generation"
version: 1.0.0
allowed-tools:
  - Read
  - Write
  - Edit
  - Glob
  - Grep
  - Bash
---

# Shell 脚本生成器

流程、留痕与完成判据统一在 `workflow/coding.md`，规范统一在 `standards/`。**本文件只写阅读入口、交付物与高频错误提示；条款只在 `standards/` 存一份**——提示不是条款，与规范冲突时以规范为准。

## 1 使用前提

`docs/01-requirements.md`、`docs/02-architecture-design.md`、`docs/03-implementation-design.md` 均为 `confirmed`。未过 G1 / G2 直接停止，不得写业务代码。

## 2 阅读顺序

1. `workflow/coding.md` —— S3 流程与完成判据
2. `standards/_common.md` —— 语言无关的通用要求
3. `standards/shell.md` —— 默认只打印帮助、`set -euo pipefail`、引用与资源释放
4. `docs/03-implementation-design.md` 中当前切片的「接口契约」，逐个 `API-xxx` 对齐（含输入、输出、退出码、副作用、幂等要求）

## 3 本语言交付物（通用交付物之外）

- `.sh` 脚本（可执行权限）与验证用例
- `--help` 实际输出样例，含末尾「常用用法」区块
- 静态检查结果：`shellcheck -S error <脚本>`

## 4 高频错误自查

对照 `standards/shell.md` 的「不可让渡的硬约束」逐条过，最容易犯的是：

- 「默认只打印帮助」：无参数时不出帮助而直接执行动作
- 「`set -euo pipefail`」：开头缺少或只写了一半
- 「引用与展开」：变量未加双引号、用 `[ ]` 代 `[[ ]]`、解析 `ls` 输出
- 「资源释放」：`mktemp` 后没有 `trap` 清理，锁未释放
- 「安全」：命令行明文传密钥、`eval` 处理外部输入

## 5 完成判据

见 `workflow/coding.md` 的「完成判据」；其中「硬约束逐条核对」一项，需在 `work-log.md` 写明已核对 `standards/shell.md` 的全部硬约束条目。
