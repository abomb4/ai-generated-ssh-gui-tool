---
name: code-generator-java
description: "在 S3 编码阶段按通用流程与 Java 规范生成实现和测试，标注需求追溯，更新子任务状态。当进入编码阶段且目标语言为 Java、需要写 Java 类或接口时使用。"
description_zh: "Java 代码生成（需先过设计门禁）"
description_en: "Java implementation generation"
version: 1.0.0
allowed-tools:
  - Read
  - Write
  - Edit
  - Glob
  - Grep
  - Bash
---

# Java 代码生成器

流程、留痕与完成判据统一在 `workflow/coding.md`，规范统一在 `standards/`。**本文件只写阅读入口、交付物与高频错误提示；条款只在 `standards/` 存一份**——提示不是条款，与规范冲突时以规范为准。

## 1 使用前提

`docs/01-requirements.md`、`docs/02-architecture-design.md`、`docs/03-implementation-design.md` 均为 `confirmed`。未过 G1 / G2 直接停止，不得写业务代码。

## 2 阅读顺序

1. `workflow/coding.md` —— S3 流程与完成判据
2. `standards/_common.md` —— 语言无关的通用要求
3. `standards/java.md` —— Java 硬约束与通用条款落地
4. `docs/03-implementation-design.md` 中当前切片的「接口契约」，逐个 `API-xxx` 对齐

## 3 本语言交付物（通用交付物之外）

- Java 源码与同包路径下的测试类
- 构建文件变更（`pom.xml` / `build.gradle`）；新增依赖需在工作日志说明理由
- 静态检查命令与结果：`mvn -q spotless:check checkstyle:check`（Gradle 用等价任务）

## 4 高频错误自查

对照 `standards/java.md` 的「不可让渡的硬约束」逐条过，最容易犯的是：

- 「线程池」：确认没有 `Executors.newXxx`，`ThreadPoolExecutor` 参数与线程名前缀显式
- 「数值与相等性」：`BigDecimal` 由 `String` 构造、比较用 `compareTo`
- 「资源」：`AutoCloseable` 走 `try-with-resources`，没有手写 `finally close()`
- 「不可变优先」：对外没返回内部可变集合，值对象优先 `record`
- 「时间」：`java.time`，没有 `Date` / `SimpleDateFormat`

## 5 完成判据

见 `workflow/coding.md` 的「完成判据」；其中「硬约束逐条核对」一项，需在 `work-log.md` 写明已核对 `standards/java.md` 的全部硬约束条目。
