# C++ 代码规范

基于 `_common.md`。本文件只写两件事：**C++ 特有的硬约束** 与 **通用条款在 C++ 的落地方式**。通用条款不变，本文件不得放宽；未覆盖处按通用条款执行。

## 1 不可让渡的硬约束

违反以下任一条即为 blocking。

- **对外接口用纯 C**：凡是跨模块、跨进程、供外部（含其他语言）调用的边界，一律 `extern "C"`。
  - 只暴露 POD、定长整数（`int32_t` / `uint64_t`）、不透明句柄（`typedef struct xxx_t xxx_t;`）。
  - 不暴露 STL 容器、模板、引用、C++ 类布局、异常、`std::string`。
  - 头文件必须能被 C 编译器直接包含：`extern "C"` 声明段用 `#ifdef __cplusplus` 包裹，文件内不出现 C++ 专属语法（类、模板、引用、命名空间）。
  - 错误用返回码 + 出参传递；**禁止异常跨越 ABI 边界**。
  - 跨边界的字符串与缓冲区，要么由调用方提供容量与长度，要么由库分配并由库提供的 `xxx_destroy` 释放，不得让调用方猜分配器。
- **对内实现用 RAII**：资源在构造函数获取、析构函数释放，禁止手工配对 `init` / `cleanup`。禁止裸 `new` / `delete` / `malloc` / `free` 管理所有权，用 `std::make_unique` / `std::unique_ptr`；`std::shared_ptr` 仅用于确实共享所有权的场景。
- **谁分配谁回收**：分配与释放必须在同一模块、同一分配器内配对；同一块内存不得在一个 DLL / so 里分配、在另一个里释放（不同 CRT / 堆不可互操作）。
  - 需要把所有权交给调用方时，提供成对 API：`xxx_create` / `xxx_destroy`，句柄只由创建方销毁。
  - 只在模块内使用时，一律 RAII，不把裸指针传出去。
- **生命周期**：`std::string_view` / `std::span` / 引用不得跨出被引用对象的生命周期；禁止返回指向局部变量、临时对象或已释放内存的引用 / 指针。
- **const 正确**：不修改的参数用 `const&`，不修改的成员函数加 `const`；单参数构造与转换运算符必须 `explicit`；遵守 Rule of Five / Rule of Zero。
- **并发**：多锁固定加锁顺序并在注释写明；`std::atomic` 的内存序必须写理由；不在持锁期间调用外部回调。
- **安全**：禁用 `gets` / `strcpy` / `strcat` / `sprintf` / `alloca`；格式化串不得来自外部输入；外部输入做长度与范围校验，注意整数溢出与有符号 / 无符号转换。

## 2 通用条款的落地

| 通用要求 | C++ 落地方式 |
| --- | --- |
| 依赖倒置 | 依赖抽象基类 / concept / 函数指针注入；不在实现里直接构造具体类型 |
| 依赖注入 | 构造函数注入引用或 `unique_ptr`，构造时校验非空；不用全局单例代替注入 |
| 慎用全局变量 | 禁止可变全局与函数内 `static` 可变状态；常量用 `constexpr` |
| 大括号 | **换行（Allman）**，左大括号独占一行；由 clang-format `BreakBeforeBraces: Allman` 强制 |
| 常量与魔法值 | `constexpr` / `enum class`；禁止 `#define` 定义常量（宏仅用于条件编译） |
| 谁分配谁回收 | RAII + 智能指针；跨边界用 `create` / `destroy` 成对接口 |
| 确定性 | `std::map` / `std::vector`；不用 `unordered_map` 遍历顺序做业务判断 |
| 错误处理 | 全项目统一策略：启用异常则按值抛、按 `const&` 捕获；禁用异常则统一 `expected<T, E>` 或返回码。禁止空 `catch` |
| 命名 | 类型 / 枚举 `PascalCase`、函数 / 变量 `snake_case`、常量 `kPascalCase`、宏 `UPPER_SNAKE_CASE`；文件 `snake_case`，测试 `*_test.cpp` |

## 3 格式与工具

- 默认 C++17（项目另有基线以 CMake 为准）；统一 CMake 构建，不提交 IDE 工程文件。
- 头文件用 `#pragma once`；声明与实现分离，**禁止在头文件写非内联实现**。
- clang-format 统一格式化，提交前必须执行；格式规则随仓库提交。

## 4 测试

- GoogleTest；覆盖正常 / 边界 / 异常，测试不依赖全局状态与执行顺序。
- 涉及内存、未定义行为、并发的模块，必须能通过 ASan / UBSan / TSan（至少在 CI 中开启）。

## 5 静态检查

- 编译选项至少 `-Wall -Wextra -Wpedantic`，CI 中加 `-Werror`；告警必须清零，不允许通过关闭告警绕过。
- clang-tidy（或等价工具）按仓库配置执行，error 级问题必须修复。
