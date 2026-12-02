---
name: code-generator-js-ts
description: "在 S3 编码阶段按通用流程与 JS/TS 规范生成实现和测试，标注需求追溯，更新子任务状态。当进入编码阶段且目标语言为 JavaScript 或 TypeScript、需要写前端或 Node 代码时使用。"
description_zh: "JavaScript / TypeScript 代码生成（需先过设计门禁）"
description_en: "JavaScript / TypeScript implementation generation"
version: 1.0.0
allowed-tools:
  - Read
  - Write
  - Edit
  - Glob
  - Grep
  - Bash
---

# JavaScript / TypeScript 代码生成器

流程、留痕与完成判据统一在 `workflow/coding.md`，规范统一在 `standards/`。**本文件只写阅读入口、交付物与高频错误提示；条款只在 `standards/` 存一份**——提示不是条款，与规范冲突时以规范为准。

## 1 使用前提

`docs/01-requirements.md`、`docs/02-architecture-design.md`、`docs/03-implementation-design.md` 均为 `confirmed`。未过 G1 / G2 直接停止，不得写业务代码。

## 2 阅读顺序

1. `workflow/coding.md` —— S3 流程与完成判据
2. `standards/_common.md` —— 语言无关的通用要求
3. `standards/js-ts.md` —— 强类型（禁 `any`）、边界校验、异步与资源释放
4. `docs/03-implementation-design.md` 中当前切片的「接口契约」，逐个 `API-xxx` 对齐

## 3 本语言交付物（通用交付物之外）

- TS / JS 源码与测试文件
- `tsconfig` / ESLint 配置变更（只允许收紧，放宽需说明理由）
- 静态检查命令与结果：`tsc --noEmit`、`eslint .`、`prettier --check .`

## 4 高频错误自查

对照 `standards/js-ts.md` 的「不可让渡的硬约束」逐条过，最容易犯的是：

- 「禁止 any」：无显式 / 隐式 `any`、无 `as any`、无 `@ts-ignore`
- 「边界必须运行时校验」：没有 `JSON.parse(x) as Foo`，外部数据先过校验再收窄
- 「Promise 不得悬空」：没有在 `forEach` 里丢 async，没有未 `await` 也未 `catch` 的 Promise
- 「资源释放」：监听器 / 定时器 / 连接成对释放，取消走 `AbortController`
- 「不导出可变对象」：对外是只读类型或副本

## 5 完成判据

见 `workflow/coding.md` 的「完成判据」；其中「硬约束逐条核对」一项，需在 `work-log.md` 写明已核对 `standards/js-ts.md` 的全部硬约束条目。
