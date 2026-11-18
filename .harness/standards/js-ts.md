# JavaScript / TypeScript 代码规范

基于 `_common.md`。本文件只写两件事：**JS / TS 特有的硬约束** 与 **通用条款在本语言的落地方式**。通用条款不变，本文件不得放宽；未覆盖处按通用条款执行。

## 1 不可让渡的硬约束

违反以下任一条即为 blocking。

- **强类型**：TypeScript 必须开启 `strict`，并至少包含 `noImplicitAny`、`strictNullChecks`、`noUncheckedIndexedAccess`、`exactOptionalPropertyTypes`。
- **禁止 `any`**：包括显式 `any`、隐式 `any`（未标注的参数与返回值）、`as any`、`<any>` 断言。不确定的类型用 `unknown` + 类型守卫收窄。禁止 `@ts-ignore`；`@ts-expect-error` 必须写明理由，且应尽量消除而不是长期保留。禁止 `as unknown as T` 这类双重断言绕过检查。
- **边界必须运行时校验**：类型只存在于编译期。HTTP 响应、JSON、存储、环境变量、消息体，必须经过运行时校验（如 zod / 手写守卫）后才能当作内部类型使用；禁止 `JSON.parse(raw) as Foo`。
- **Promise 不得悬空**：每个 Promise 要么 `await`，要么显式 `catch`；禁止在 `forEach` 里丢 async 任务（用 `for...of` 顺序执行或 `Promise.all`）；不混用回调与 Promise 风格。
- **禁止 `var` / 禁止 `==`**：一律 `const`，需要重新赋值用 `let`；相等比较用 `===`（仅 `x == null` 同时判断 null / undefined 时例外）。
- **资源释放**：文件句柄、定时器、事件监听、连接、订阅，注册与注销必须成对；用 `try/finally` 或 `using` 释放；异步取消用 `AbortController` 并在超时后触发。
- **不导出可变对象**：对外返回 `Readonly<T>` / 冻结副本 / `as const`；模块级可变状态必须封装在函数或类内部。
- **前端安全**：禁止 `eval` / `new Function` / 不可信模板渲染；DOM 输出默认转义，拼接 HTML 必须走白名单净化；密钥不得进入前端产物。

## 2 通用条款的落地

| 通用要求 | 落地方式 |
| --- | --- |
| 依赖倒置 | 依赖以接口类型声明，实现由调用方注入；不在模块内部直接 `new` 具体依赖 |
| 依赖注入 | 构造函数 / 参数 / 工厂注入；不读隐式全局变量 |
| 慎用全局变量 | 禁止模块级可变状态；跨模块共享用显式容器或 Context 注入 |
| 大括号 | **行尾（K&R）**，语句体必带；由 Prettier 统一 |
| 常量与魔法值 | `const` / `as const` / `enum`（或联合字面量类型）；禁止裸字面量表达业务语义 |
| 谁分配谁回收 | `try/finally` / `using` 释放；`AbortController` 取消；监听器与定时器成对注销 |
| 确定性 | 不依赖对象键顺序（除 `Map` 插入序）；排序显式 `sort` 并传比较函数 |
| 错误处理 | 抛 `Error` 子类，不抛字符串；边界层统一转换为对外错误形态；不吞错误 |
| 配置外部化 | 集中读取并对校验；不散落 `process.env` / `import.meta.env` 判断 |
| 命名 | 类型 / 组件 `PascalCase`、变量 / 函数 `camelCase`、常量 `UPPER_SNAKE_CASE`；文件 `kebab-case` |

## 3 格式与工具

- 新代码优先 TypeScript + ESM；`tsconfig` 与 ESLint 配置随仓库提交，不本地覆盖。
- ESLint + Prettier 统一风格，提交前零 error。
- 目录名全小写；一个文件一个主要导出，避免超大 barrel 文件。

## 4 测试

- Vitest / Jest；命名 `shouldXxxWhenYyy`。
- 覆盖正常 / 边界 / 异常；时钟用 fake timers，网络用 MSW 之类拦截，不依赖真实外部服务。
- 交互测试聚焦用户可见行为，不断言实现细节。

## 5 静态检查

- `tsc --noEmit` 零错误；ESLint 零 error。
- 依赖锁定版本并定期 `npm audit` / `pnpm audit`，高危漏洞必须处理或有明确豁免记录。
