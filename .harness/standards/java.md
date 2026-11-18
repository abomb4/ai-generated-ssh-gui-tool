# Java 代码规范

基于 `_common.md`。本文件只写两件事：**Java 特有的硬约束** 与 **通用条款在 Java 的落地方式**。通用条款不变，本文件不得放宽；未覆盖处按通用条款执行。

## 1 不可让渡的硬约束

违反以下任一条即为 blocking，不接受「先这样、以后改」。

- **线程池**：禁止用 `Executors.newFixedThreadPool` / `newCachedThreadPool` / `newSingleThreadExecutor` / `newScheduledThreadPool` / `newWorkStealingPool` 等工厂方法创建线程池——队列或线程数无界，故障时会拖垮进程。必须 `new ThreadPoolExecutor(...)` 显式给出 core / max / keepAlive / 队列容量 / 拒绝策略，并用命名 `ThreadFactory` 指定线程名前缀。使用虚拟线程执行器时，必须说明任务是否会长时间阻塞（pinning）以及并发上限的来源。
- **数值与相等性**：`BigDecimal` 一律用 `String` 或 `valueOf` 构造，禁止 `new BigDecimal(double)`；比较用 `compareTo`，禁止 `equals`。`equals` / `hashCode` 必须成对重写；可变对象不得作为 `Map` 的键。
- **Optional**：只作返回值，不作参数、字段、集合元素；禁止未经 `isPresent` 就 `get()`。可选行为用重载或空对象表达，不用 nullable 参数。
- **时间**：统一 `java.time`；禁止 `Date` / `Calendar` / `SimpleDateFormat`（可变且非线程安全）。
- **资源**：实现 `AutoCloseable` 的一律用 `try-with-resources`；禁止手写 `finally { close(); }`。
- **字符串**：`equals` 常量在前或 `Objects.equals`；禁止用 `==` 比较字符串内容。
- **异常**：业务异常继承项目统一基类且为 unchecked；禁止 `catch (Throwable)`；禁止用异常做正常流程控制；受检异常不得穿透到对外接口。
- **不可变优先**：值对象用 `record`；对外只返回 `List.copyOf` / `Map.copyOf` 等不可变副本，不返回内部可变集合。
- **并发**：不得用公共 `ForkJoinPool` 跑阻塞任务；`CompletableFuture` 必须带超时；`ThreadLocal` 必须在 `finally` 中 `remove`。
- **日志**：统一 SLF4J 占位符 `{}`，禁止字符串拼接、`System.out`、`printStackTrace`。
- **switch 穷尽**：对枚举的 `switch` 必须覆盖全部常量，`default` 抛异常而不是静默返回。

## 2 通用条款的落地

| 通用要求 | Java 落地方式 |
| --- | --- |
| 依赖倒置 | 面向接口编程；高层通过接口持有下层，具体实现由装配层提供 |
| 依赖注入 | 构造器注入 + `final` 字段；`Objects.requireNonNull` 校验；禁止字段注入 |
| 慎用全局变量 | 禁止可变 `static`；`static` 字段必须 `final` 且不可变；工具类只放无状态纯函数 |
| 大括号 | **行尾（K&R）**，语句体必带；单行 `if (x) return;` 禁止 |
| 常量与魔法值 | `private static final` 常量或 `enum`；互斥有限值用 `enum` |
| 谁分配谁回收 | `try-with-resources`；返回 `copyOf` 副本；连接池、执行器由创建方关闭 |
| 确定性 | `LinkedHashMap` / `TreeMap`；不依赖 `HashMap` 遍历顺序；遍历中删除用 `removeIf` |
| 错误处理 | 统一异常基类 + 边界层转换；错误码在设计中登记 |
| 配置外部化 | 前缀不互相包含；集中绑定并校验，不散落取值 |
| 命名 | 类型 `PascalCase`、方法 / 变量 `camelCase`、常量 `UPPER_SNAKE_CASE`；接口不加 `I` 前缀 |

## 3 格式与工具

- 默认 JDK 17 基线（项目另有基线以 `pom.xml` / `build.gradle` 为准）；源码 UTF-8。
- 包名反向域名全小写；一个文件一个 `public` 类，文件名与类名一致。
- Spotless（或 google-java-format）+ Checkstyle 统一格式化与检查，提交前必须通过。
- **总体以《阿里巴巴 Java 开发手册》为基线**；本文件与手册冲突时以本文件为准，未覆盖处遵循手册。

## 4 测试

- JUnit 5 + AssertJ / Mockito；命名 `shouldXxxWhenYyy`。
- 每个需求至少一条对应用例，覆盖正常 / 边界 / 异常。
- 时钟通过 `Clock` 注入，不直接读系统时间；不依赖网络与执行顺序。

## 5 静态检查

- Checkstyle + SpotBugs（或等价工具）零 error；安全告警逐条处理，禁止批量关闭。
- 编译告警零容忍，不允许用 `@SuppressWarnings` 掩盖问题（确需抑制时写明理由与范围）。
