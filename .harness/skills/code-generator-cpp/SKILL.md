---
name: code-generator-cpp
description: "在 S3 编码阶段按通用流程与 C++ 规范生成实现和测试，标注需求追溯，更新子任务状态。当进入编码阶段且目标语言为 C++、需要写 C++ 源码、头文件或 C ABI 接口时使用。"
description_zh: "C++ 代码生成（需先过设计门禁）"
description_en: "C++ implementation generation"
version: 1.0.0
allowed-tools:
  - Read
  - Write
  - Edit
  - Glob
  - Grep
  - Bash
---

# C++ 代码生成器

流程、留痕与完成判据统一在 `workflow/coding.md`，规范统一在 `standards/`。**本文件只写阅读入口、交付物与高频错误提示；条款只在 `standards/` 存一份**——提示不是条款，与规范冲突时以规范为准。

## 1 使用前提

`docs/01-requirements.md`、`docs/02-architecture-design.md`、`docs/03-implementation-design.md` 均为 `confirmed`。未过 G1 / G2 直接停止，不得写业务代码。

## 2 阅读顺序

1. `workflow/coding.md` —— S3 流程与完成判据
2. `standards/_common.md` —— 语言无关的通用要求
3. `standards/cpp.md` —— C++ 硬约束（对外纯 C、对内 RAII、谁分配谁回收）与通用条款落地
4. `docs/03-implementation-design.md` 中当前切片的「接口契约」，逐个 `API-xxx` 对齐；同时确认 `docs/02-architecture-design.md` 中本模块的边界是内部还是对外

## 3 本语言交付物（通用交付物之外）

- 头文件 / 源文件与对应测试（`*_test.cpp`）
- CMake 变更；新增编译选项或依赖需在工作日志说明理由
- 跨模块边界的模块，额外给出可被 C 编译器包含的对外头文件，并说明句柄生命周期由谁销毁
- 静态检查结果：编译告警为零，`clang-format --dry-run -Werror` 通过；涉及内存 / 并发的模块附 sanitizer 运行记录

## 4 高频错误自查

对照 `standards/cpp.md` 的「不可让渡的硬约束」逐条过，最容易犯的是：

- 「对外接口用纯 C」：边界头文件无 STL / 模板 / 引用 / 异常；能被 C 编译器直接包含
- 「对内实现用 RAII」：没有裸 `new` / `delete` / `malloc` / `free` 管所有权
- 「谁分配谁回收」：分配与释放同模块同一分配器，跨边界用 `xxx_create` / `xxx_destroy` 成对
- 「生命周期」：没有返回局部对象引用，`string_view` / `span` 不越出被引用对象生命期
- 「大括号」：换行（Allman），不是行尾

## 5 完成判据

见 `workflow/coding.md` 的「完成判据」；其中「硬约束逐条核对」一项，需在 `work-log.md` 写明已核对 `standards/cpp.md` 的全部硬约束条目。
