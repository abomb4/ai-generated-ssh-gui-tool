---
template_version: 1.1
doc_id: TASK-0011
title: "需求变更：状态栏展示本程序内存占用（三平台设计、Windows 先实现）"
status: archived
stage: S1
owner: requirements-analyst
stakeholder: OWNER
priority: P1
created: 2026-11-25
updated: 2026-11-25
related_tasks: ["TASK-0001", "TASK-0006"]
---

# 任务：状态栏内存占用需求

## 1 原始诉求

以下为用户原话，逐字保留（含其中的实现方向；实现方向属 S2 设计输入，本阶段不据此定案）：

> 我需要提一个需求：在状态栏需要展示程序占用的内存。
> 我打开任务管理器发现 Lithterm.exe 本身占用内存是比较低的，但它存在很多 webview2 的进程，不容易看出用了多少内存；需求层面，我希望能实现各平台本程序使用的总内存。细节的话，多窗口不用太特殊处理，原则上按照进程统计就行。
> 先确认需求，确认完后，设计层面体现三个平台都要支持；
> 实现层面，本次先实现 windows ，另外两个平台全部预留。
>
> 可以通过代码调用，在 Tauri 的 Rust 后端实现跨平台的内存统计。核心思路是利用 sysinfo crate 统一读取进程内存，再针对三个平台 WebView 进程的不同归属方式做差异化处理。
>
> 🧭 核心思路：统一的 Rust 后端统计
>
> 建议在 Rust 侧（src-tauri）完成统计，而不是前端。原因有三：Rust 能直接访问操作系统进程信息；sysinfo 提供了跨平台的统一抽象；可以避免前端沙箱带来的限制。
>
> 基本流程是：获取当前 Tauri 主进程 PID → 枚举所有进程 → 根据平台规则找到归属本应用的 WebView 子进程 → 累加内存。
> 🪟 Windows：调用 WebView2 的专用 API
>
> Windows 上的关键，是拿到属于本应用的 msedgewebview2.exe 进程，而不是系统中所有的 WebView2 进程。
>
> WebView2 官方提供了 GetProcessInfos API，它返回使用同一用户数据文件夹的所有 WebView2 进程信息。在 Rust 中，可以通过 webview2-com crate 访问这个 COM 接口。拿到进程列表后，再用 sysinfo 或 GetProcessMemoryInfo 查询每个 PID 的私有内存。
>
> 一个已验证的实践是，使用 PrivateMemorySize64（或等价的私有字节数）作为 WebView2 进程的内存指标，因为它能更好地反映实际提交的内存。
> 🐧 Linux：依赖正常的父子进程树
>
> Linux 上的情况最简单。WebKitGTK 的子进程（WebKitWebProcess、WebKitNetworkProcess）会正常挂在 Tauri 主进程之下，保持标准的父子关系。
>
> 因此，你只需要用 sysinfo 从当前进程出发，沿着 parent() 关系向下遍历，就能找到所有相关的 WebKit* 进程，直接累加它们的 memory() 值即可。
> 🍎 macOS：绕过 PPID 陷阱，使用 Responsibility API
>
> macOS 是唯一需要特殊处理的平台。WKWebView 的渲染子进程（com.apple.WebKit.WebContent 等）是 XPC 服务，由 launchd 托管，父进程 ID 恒为 1。如果尝试沿进程树向下查找，会完全看不到它们。
>
> 解决方案是调用 macOS 的 Responsibility API。它能告诉你一个 XPC 进程实际是在“代表”哪个应用运行。在 Rust 中的实现要点：
>
>     动态加载符号：该 API 位于 libSystem 中，但属于私有 API。需要用 libc::dlsym(RTLD_DEFAULT, ...) 动态获取函数指针，并用 OnceLock 缓存，避免重复查找。
>
>     查询归属：遍历所有 com.apple.WebKit.* 进程，对每个 PID 调用 Responsibility 查询。如果返回的“负责 PID”等于你的 Tauri 主进程 PID，就说明它属于你的应用。
>
>     优雅降级：如果符号获取失败（例如未来 macOS 版本变动），就让子进程统计返回空，不影响主进程自身的内存读数。
>
> 一个实测案例显示，仅看宿主进程是 41 MB，连同三个 WebKit 子进程后，实际总内存约为 251 MB，可见归属查询的必要性。
> 💻 可参考的 Rust 代码结构
>
> 下面是一个简化的跨平台统计框架，展示了核心逻辑的组织方式：
> rust
>
> use sysinfo::{Pid, System};
> use std::collections::HashSet;
>
> pub struct MemorySnapshot {
>     pub self_rss: u64,
>     pub webview_rss: u64,
>     pub total_rss: u64,
>     pub process_count: usize,
> }
>
> pub fn take_snapshot() -> MemorySnapshot {
>     let mut system = System::new();
>     system.refresh_processes();
>
>     let root_pid = sysinfo::get_current_pid().expect("无法获取当前 PID");
>
>     // 1. 始终包含自身
>     let mut pids: HashSet<Pid> = HashSet::from([root_pid]);
>
>     // 2. 平台差异：查找 WebView 子进程
>     #[cfg(target_os = "linux")]
>     {
>         collect_linux_children(root_pid, &system, &mut pids);
>     }
>     #[cfg(target_os = "windows")]
>     {
>         collect_webview2_processes(root_pid, &mut pids); // 封装 GetProcessInfos
>     }
>     #[cfg(target_os = "macos")]
>     {
>         collect_macos_webkit_processes(root_pid, &system, &mut pids);
>     }
>
>     // 3. 累加内存
>     let mut self_rss = 0;
>     let mut webview_rss = 0;
>     for pid in &pids {
>         if let Some(proc) = system.process(*pid) {
>             let mem = proc.memory(); // 单位通常是字节，取决于 sysinfo 配置
>             if *pid == root_pid {
>                 self_rss = mem;
>             } else {
>                 webview_rss += mem;
>             }
>         }
>     }
>
>     MemorySnapshot {
>         self_rss,
>         webview_rss,
>         total_rss: self_rss + webview_rss,
>         process_count: pids.len(),
>     }
> }
>
> collect_macos_webkit_processes 的内部，就是遍历 com.apple.WebKit.* 进程并调用动态加载的 Responsibility 函数。
> 💡 补充：现成的插件选项
>
> 如果不想从零实现，可以关注 tauri-plugin-devdeck。它是一个 Tauri 开发者面板，提供了实时内存、CPU 和资源泄漏监控功能，本身就在独立窗口中运行。这可以作为一个开箱即用的参考或直接集成方案，尤其适合开发调试阶段。
> ⚠️ 需要注意的几点
>
>     内存指标的选择：RSS（常驻内存）会包含共享库的重复计算，跨进程累加时会高估总量。PrivateMemorySize64（私有字节）或 PSS 更准确，但获取 PSS 在跨平台上更复杂。实践中，Windows 社区方案常使用私有字节。
>
>     统计时机：内存读数波动较大，建议在应用空闲一段时间后（如 20 秒）再采样，或取多次采样的平均值，这样结果更稳定。
>
>     macOS 私有 API 的风险：Responsibility API 是 Apple 的私有符号，未来系统版本可能变动。务必做好符号不存在时的降级处理，确保主进程统计始终可用。

## 2 目标与验收标准

- 目标：在需求基线中补齐「状态栏展示本程序内存占用」的可验证需求；设计覆盖 Windows、Linux、macOS 三平台，首个版本只交付 Windows，Linux 与 macOS 预留实现位置并给出可见的降级表现。
- 验收标准：
  - 给定 Windows 上运行含 WebView2 的实例，状态栏内存项显示的值等于本程序宿主进程与归属本应用的 WebView2 进程内存口径之和。
  - 给定系统中同时运行其它 WebView2 应用，本程序状态栏数值不包含这些外部进程的内存。
  - 给定多窗口同时存在，数值覆盖本程序全部窗口相关进程，不只统计当前窗口。
  - 给定 Linux 或 macOS 构建，界面不出现崩溃或空白字段；按已确认需求给出明确的未支持表现。
  - 需求文档 `doc-lint --gate` 为 0 error，并经 `OWNER` 确认。

## 3 范围边界

| 范围内 | 范围外 |
| --- | --- |
| `docs/01-requirements.md` 的需求条目（状态栏字段、平台覆盖、展示规则、验收标准、待确认问题） | 架构设计与实现设计（S2 另开任务） |
| 三平台能力口径与首版 Windows 交付边界 | 代码实现、依赖引入（`sysinfo`、`webview2-com` 等选型在 S2 决定） |
| 状态栏字段与既有 FR-037、NFR-006、NFR-007 的一致性 | 原型 `docs/prototype/ui-prototype.html` 的样式改动 |
| 需求变更留痕（版本 +0.1、退回 review、重走 G1） | 设置界面、命令面板、快捷键等入口 |

## 4 已知约束

- 需求文档已处于 `confirmed`（v1.10），本次为需求变更：版本 +0.1、状态退回 `review`、变更记录写明受影响 ID，重走 G1。
- 设计必须覆盖三平台；首个版本只实现 Windows，Linux 与 macOS「全部预留」。
- 多窗口不做逐窗口归属，按进程统计即可。
- 既有内存口径：`NFR-006`、`NFR-007` 的「应用全部进程（含 WebView 渲染进程）」，以及 `Q-025` 的结论，本次展示值需与其对齐或明确差异。
- Windows 进程归属判定必须限定在本应用，不能把系统中其它 WebView2 进程计入。
- macOS 侧依赖私有符号，必须可降级；首版不实现，但需求要写明降级语义。

## 5 关联产物

| 阶段 | 文件 | 状态 |
| --- | --- | --- |
| S1 | `docs/01-requirements.md` | confirmed（v1.11） |
| S1 | 本文件、`handoff-context.md`、`work-log.md` | 已创建 |

## 6 阶段状态

| 阶段 | 状态 | 门禁 | 确认人 / 日期 |
| --- | --- | --- | --- |
| S1 需求 | done（v1.11） | G1 已确认 | OWNER / 2026-11-25 |

## 7 任务分解

| 子任务 ID | 阶段 | 描述 | 依赖 | 状态 | 产物 | 更新记录 |
| --- | --- | --- | --- | --- | --- | --- |
| TASK-0011/S0 | S0 | 建任务与交接文件 | — | done | 本文件、handoff-context.md、work-log.md | 2026-11-25 |
| TASK-0011/S1-01 | S1 | 拷问并确认内存口径、展示规则、平台降级与刷新策略 | S0 | done | 本文件「变更记录」与需求文档 `Q-050` ~ `Q-058` | 2026-11-25 |
| TASK-0011/S1-02 | S1 | 回写需求文档：状态栏字段、平台覆盖、NFR、约束/假设/待确认问题、验收清单 | S1-01 | done | `docs/01-requirements.md` | 2026-11-25 |
| TASK-0011/S1-03 | S1 | `doc-lint --gate` 清零并提交 G1 | S1-02 | in_progress | `docs/01-requirements.md`（status=review） | 2026-11-25 |

## 8 阻塞项

无。

| ID | 原因 | 影响子任务 | 解除条件 | 状态 |
| --- | --- | --- | --- | --- |
| — | 无 | — | — | closed |

## 9 变更记录

| 日期 | 变更 | 作者 |
| --- | --- | --- |
| 2026-11-25 | G1 确认：OWNER 确认 `REQ-0001` v1.11 作为新基线，任务关单并归档 | OWNER |
| 2026-11-25 | 四轮追问完成（Q-050 ~ Q-058），回写 `REQ-0001` v1.11：新增 FR-059、FR-060、SC-011、NFR-031 ~ NFR-033、C-010、C-011、A-007 ~ A-009 与内存采样快照数据项；`doc-lint` 草稿模式 0 error | requirements-analyst |
| 2026-11-25 | 初始建任务：状态栏内存占用需求变更，S1 阶段，重走 G1 | task-coordinator |

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-19 | 任务粒度改为「一个任务一个可验收交付物」：`stage` 只填单阶段、`related_tasks` 只记上游；原始诉求仅根任务保留、下游引用；关联产物与阶段状态只列本任务；任务卡与分解合并、日志倒序 |
