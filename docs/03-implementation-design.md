---
template_version: 2.1
doc_id: DD-0001
doc_type: design
design_level: implementation
stage: S2
status: confirmed
stakeholder: OWNER
related_tasks: ["TASK-0003", "TASK-0013", "TASK-0014", "TASK-0016"]
owner: design-writer
based_on: ["ARCH-0001", "REQ-0001"]
scope: ["CMP-001", "CMP-002", "CMP-003", "CMP-004", "CMP-005", "CMP-006", "CMP-007", "CMP-008", "CMP-009", "CMP-010", "CMP-011", "CMP-012", "CMP-013", "CMP-014"]
version: 1.9
updated: 2026-12-02
author: code-generator-js-ts
confirmed_by: OWNER
confirmed_commit: 9b8d94b1539433117d1f6c1879e44d31a3eb2530
confirmed_at: 2026-12-02
---

# 实现设计：Lithium Terminal（LithTerm）—— 跨平台 SSH 终端客户端

## 1 定位与阅读地图

### 1.1 与需求、架构的分工

三份文档各管一件事，不互相抄：

| 文档 | 唯一负责 | 不负责 |
| --- | --- | --- |
| `REQ-0001` | 要做成什么样：功能、指标、边界与验收标准 | 实现方式 |
| `ARCH-0001` | 全局结构与取舍：三层划分、技术选型、部署形态、关键机制、安全策略、ADR | 文件级结构、字段、函数、组件树 |
| 本文 `DD-0001` | 从文档到代码：工程骨架、数据结构、状态迁移、接口签名、算法步骤、组件与样式规则、切片顺序 | 重新论证架构取舍、新功能 |

架构已经定死的机制，本文只引用标题名，不再复述：并发与线程模型、背压与 ack 信用窗口、回滚上限与内存守卫、编码转换、配置原子写、实例与数据目录、算法策略、安全威胁与数据分级。架构里关于冷区分层与 spill 文件的部分首版不实现，以 8.3 的 NV-001 为准，实现时不要照 7.7 的冷区段落动手。凡本文写「见 ARCH-0001 的某节」，实现时以架构为准。

本文的写法有两条硬规则：

1. **只有一份文档，章节按层与组件展开，交付顺序按切片**。组件是结构划分，切片是开发单位（第 8 章）；阅读地图按切片给入口，一个编码任务只需读 3 至 4 节，不必按组件顺序开发。
2. **横切内容只写一次**。命令、事件、错误码、配置键、设计令牌各一张表，切片里只引 ID。

### 1.2 阅读地图

接一个编码任务时，只读对应行，不读全文。

| 任务 / 切片 | 必读章节 | 产出 |
| --- | --- | --- |
| 建仓与空窗口（S1） | 工程骨架、共享模型、宿主层、外壳与状态 | 可编译、可启动、有一个空窗口 |
| 连接库与配置读写（S2） | 领域模型、核心层配置、界面层编辑器、跨层命令、配置键表 | 连接增删改查与持久化 |
| SSH 主链路（S3） | 会话状态机、会话引擎、SSH 传输、终端视图、跨层命令、事件 | 能连上远端并交互 |
| 终端完善（S4） | 会话引擎的编码与回滚、终端视图、配置键表 | 搜索、编码切换、大输出不卡 |
| 布局与多标签（S5） | 领域模型的布局节点、外壳、布局树、动作注册表 | 标签、嵌套分屏、标签右键菜单 |
| 动作面（S6） | 动作注册表、按键解析、跨层命令 | 菜单、快捷键、命令面板、右键同源 |
| 面板与工具栏（S7） | 面板与视图、前端存储 | 三面板、视图迁移、发送记录 |
| 隧道与 SFTP（S8） | 隧道管理、SFTP 服务、面板与视图 | 三类转发与文件传输 |
| 设置与发布（S9） | 偏好服务、样式与令牌、宿主层、构建与打包 | 主题、缩放、多窗口、六产物 |
| 排查某个错误码 | 错误码表 + 触发它的切片 | 定位到触发条件与建议动作 |
| 新增一个动作 | 动作注册表、切片表 | 四类入口同时生效 |
| 新增一个配置项 | 配置键表、偏好服务 | 默认值、范围、生效时机齐全 |
| 新增一个测试 | 测试要点、边界值台账 | 用例编号与判据可追溯到 `TP-` |
| 确认某能力为何没有 | 首版不实现的范围（8.3） | 判断是有意不做还是漏做，以及后续怎么补 |

### 1.3 术语补充

| 术语 | 定义 | 出处 |
| --- | --- | --- |
| 切片 | 一次可验收的纵向交付，跨组件但不跨阶段；编码任务以切片为单位 | 本文 |
| 相位 | 会话内部的九个状态，与界面的四态是映射关系，不并存两套状态 | 本文 |
| 热区 | xterm 内存中的回滚行，上限由 `term.scrollback` 决定（首版生效上限 30 万行） | 本文 |
| 原文环 | 每会话 4MB 的原始字节环，只服务编码切换重放，不落盘 | 本文 |
| 视图 | 面板内的一个可移动内容单元（连接清单、会话、文件、发送记录、传输、通知） | 本文 |
| 窗口根 | 一个窗口独立持有的布局树、面板与工具栏状态 | 本文 |
| 令牌 | 颜色、尺寸、字体的命名变量，具体值只存在于一个样式文件 | 本文 |
| 作用域 | 动作与快捷键的生效范围：全局、窗口、终端聚焦、面板聚焦 | 本文 |

## 2 工程骨架

### 2.1 命名与标识

产品对外叫 `Lithium Terminal`，对内一律用简称 `LithTerm`；凡是会落到文件系统、包管理器、注册表或钥匙串的地方，统一用全小写路径令牌 `lithterm`，不用空格、不用大小写混合（Linux 文件系统大小写敏感，`LithTerm` 与 `lithterm` 会变成两个目录）。下表是命名的唯一来源，其他文档与代码只引用不另起。

| 用途 | 取值 | 说明 |
| --- | --- | --- |
| 产品全名 | `Lithium Terminal` | 「关于」对话框、安装包显示名、文档标题、README 首行 |
| 简称 | `LithTerm` | 标题栏品牌区、窗口标题、日志前缀、发布说明 |
| 路径令牌 | `lithterm` | 数据目录、缓存目录、便携标记目录的父名、钥匙串服务名、命名互斥体前缀 |
| 仓库根目录 | `lithterm/` | 本地检出目录名与远端仓库名，不带产品后缀 |
| crate 名 | `lithterm-core`、`lithterm-app` | 与路径令牌同源；`lithterm-core` 不含 `tauri` 依赖（NFR-023） |
| 可执行文件 | `LithTerm.exe` / `LithTerm` / `LithTerm.app` | Tauri `productName` 取简称，安装后显示名取产品全名 |
| 安装包文件名 | 原生安装器 `LithTerm_<版本>_<架构>_<语言>.<扩展名>`；压缩包与免安装包 `LithTerm-<版本>-<平台>-<架构>-<变体>.<扩展名>` | 前者沿用 Tauri bundler 规则（如 `LithTerm_0.1.0_x64_en-US.msi`、`LithTerm_0.1.0_aarch64.dmg`），后者由 `scripts/package.mjs` 生成（如 `LithTerm-0.1.0-windows-x64-portable.zip`） |
| bundle identifier | `com.lithterm.app` | 打包元数据，仅用于系统标识与 WebView 数据目录派生，不参与实例判定（见 ARCH-0001 的 4.3） |
| 窗口标题 | `LithTerm` + 当前会话名 | 无会话时只显示 `LithTerm`；便携模式追加「（便携）」 |
| 日志文件名 | `lithterm-<YYYYMMDD>.log` | 落在「日志根」：用户模式为平台日志根下的 `lithterm/logs/`，便携模式为 `portable-config/logs/`，与配置根分离（见 ARCH-0001 的 4.1） |

命名禁止事项：文档与代码中不出现 `tarui`、`terminal-tarui` 等旧名；不出现 `LithiumTerminal`（中间无空格）这类只差大小写的变体；不新增第二套产品名缩写（如 `LT`、`Lith`）。品牌图形元素用首字母 `L`，与简称为同一套。

### 2.2 目录结构

架构给到 crate，这里给到文件。目录名用域名单数，不按技术分层再切（不出现 `handlers/`、`services/` 这类空壳目录）。

```text
lithterm/
├── Cargo.toml                     # workspace，members = ["crates/*"]，resolver 2
├── rust-toolchain.toml            # channel = "1.100.0"，components = rustfmt、clippy
├── rustfmt.toml
├── deny.toml                      # cargo-deny：许可证白名单与重复版本检查
├── .gitattributes
├── crates/
│   ├── core/                      # crate lithterm-core，不依赖 tauri
│   │   ├── Cargo.toml
│   │   └── src/
│   │       ├── lib.rs             # 只做模块声明与公开导出
│   │       ├── error.rs           # AppError、类别、稳定性约定
│   │       ├── ids.rs             # 各类标识的新建与解析
│   │       ├── event.rs           # EventSink trait 与事件枚举
│   │       ├── session/
│   │       │   ├── mod.rs
│   │       │   ├── actor.rs       # 每会话一个任务与邮箱
│   │       │   ├── phase.rs       # 相位枚举与迁移表
│   │       │   ├── batcher.rs     # 输出批次聚合与信用窗口
│   │       │   ├── keepalive.rs
│   │       │   ├── encoding.rs    # 增量解码与切换重放
│   │       │   ├── replay.rs      # 4MB 原文环，供编码切换重放
│   │       │   └── guard.rs       # 单会话内存估算与截断
│   │       ├── ssh/
│   │       │   ├── mod.rs
│   │       │   ├── handler.rs     # russh 客户端回调
│   │       │   ├── auth.rs        # 密码、私钥、质询
│   │       │   ├── keys.rs        # ~/.ssh 候选私钥枚举与头部解析
│   │       │   ├── algorithms.rs  # 三级算法清单与白名单转换
│   │       │   └── known_hosts.rs # OpenSSH 行语义匹配、追加与删除
│   │       ├── tunnel/
│   │       │   ├── mod.rs
│   │       │   ├── manager.rs     # 按会话持有规则任务
│   │       │   ├── local.rs
│   │       │   ├── remote.rs
│   │       │   └── socks5.rs
│   │       ├── sftp/
│   │       │   ├── mod.rs
│   │       │   ├── browse.rs
│   │       │   ├── transfer.rs    # 分块、续传、进度节流
│   │       │   └── ops.rs
│   │       ├── config/
│   │       │   ├── mod.rs
│   │       │   ├── model.rs       # 连接、分组、快捷命令、快捷键、主题
│   │       │   ├── group.rs       # 分组树、层级与同级排序
│   │       │   ├── snippet.rs     # 快捷命令与危险标记
│   │       │   ├── keymap.rs      # 默认绑定与用户绑定合并
│   │       │   ├── theme.rs       # 内置与自定义终端主题
│   │       │   ├── store.rs       # 单写者队列与原子写
│   │       │   ├── migrate.rs
│   │       │   ├── validate.rs
│   │       │   └── transfer.rs    # 导出导入白名单
│   │       ├── credential/
│   │       │   ├── mod.rs
│   │       │   ├── vault.rs       # keyring 绑定
│   │       │   └── fallback.rs    # 钥匙串不可用时的会话内记忆
│   │       └── prefs/
│   │           ├── mod.rs
│   │           ├── resolve.rs     # 全局值 + 连接覆盖求有效值
│   │           ├── theme.rs
│   │           └── font.rs
│   └── app/                       # crate lithterm-app，bin
│       ├── Cargo.toml
│       ├── build.rs               # tauri-build
│       ├── tauri.conf.json
│       ├── capabilities/default.json
│       └── src/
│           ├── main.rs            # 入口：参数、目录、单实例、运行时、窗口
│           ├── lib.rs
│           ├── single_instance.rs # 互斥体 / flock + 参数转交
│           ├── window.rs
│           ├── menu.rs            # macOS 系统应用菜单三项
│           ├── ipc/
│           │   ├── mod.rs         # 命令注册与错误序列化
│           │   ├── app.rs
│           │   ├── win.rs
│           │   ├── conn.rs
│           │   ├── session.rs
│           │   ├── term.rs
│           │   ├── tun.rs
│           │   ├── sftp.rs
│           │   ├── cfg.rs
│           │   ├── pref.rs
│           │   ├── cred.rs
│           │   └── diag.rs
│           ├── platform/
│           │   ├── mod.rs         # 平台能力实现并注入核心层
│           │   ├── paths.rs
│           │   ├── fonts.rs
│           │   ├── theme.rs       # 系统主题事件订阅
│           │   ├── clipboard.rs
│           │   └── memory/
│           │       ├── mod.rs     # 采样器、快照类型、窗口可见性门控
│           │       ├── windows.rs # WebView2 归属与私有工作集
│           │       ├── linux.rs   # 预留：进程树 + PSS
│           │       └── macos.rs   # 预留：Responsibility + phys_footprint
│           └── diag.rs            # 日志、指标、诊断包
├── web/
│   ├── package.json
│   ├── vite.config.ts
│   ├── tsconfig.json
│   ├── index.html
│   └── src/
│       ├── main.tsx
│       ├── App.tsx                # 组合外壳，不写业务
│       ├── shell/
│       │   ├── Shell.tsx          # 菜单栏、面板、窗格区、工具栏、状态栏的骨架
│       │   ├── MenuBar.tsx
│       │   ├── StatusBar.tsx
│       │   └── ToolbarHost.tsx
│       ├── layout/
│       │   ├── tree.ts            # 切分、关闭、迁移、归一化
│       │   ├── drop.ts            # 拖拽命中区与落点计算
│       │   ├── LayoutView.tsx
│       │   ├── SlotView.tsx
│       │   ├── TabStrip.tsx
│       │   └── Resizer.tsx
│       ├── terminal/
│       │   ├── TerminalView.tsx
│       │   ├── instance.ts        # xterm 实例与插件装配
│       │   ├── fit.ts
│       │   ├── channel.ts         # 帧解析、rAF 消费、ack
│       │   ├── input.ts           # 按键归属与输入法处理
│       │   ├── clipboard.ts
│       │   └── search.ts
│       ├── actions/
│       │   ├── registry.ts        # 动作清单
│       │   ├── keys.ts            # 组合键解析与冲突检测
│       │   ├── resolve.ts         # 作用域与优先级
│       │   ├── menu.ts            # 由注册表生成菜单模型
│       │   └── context.ts         # 右键菜单模型
│       ├── palette/
│       │   ├── Palette.tsx
│       │   └── search.ts          # 模糊匹配与排序
│       ├── panels/
│       │   ├── PanelHost.tsx
│       │   ├── PanelTabs.tsx
│       │   └── views/
│       │       ├── Connections.tsx
│       │       ├── Sessions.tsx
│       │       ├── Files.tsx
│       │       ├── SendLog.tsx
│       │       ├── Transfers.tsx
│       │       └── Notices.tsx
│       ├── editors/
│       │   ├── ConnectionEditor.tsx
│       │   ├── SettingsDialog.tsx
│       │   ├── QuickConnect.tsx
│       │   ├── QuickCommandEditor.tsx
│       │   ├── KeybindingEditor.tsx
│       │   └── ThemeEditor.tsx
│       ├── stores/
│       │   ├── layout.ts
│       │   ├── panels.ts
│       │   ├── sessions.ts
│       │   ├── prefs.ts
│       │   └── ui.ts
│       ├── ipc/
│       │   ├── gateway.ts         # 命令封装与错误对象
│       │   └── errors.ts          # 错误类别到提示组件
│       ├── styles/
│       │   ├── tokens.css         # 唯一允许出现具体视觉值的地方
│       │   ├── base.css
│       │   └── shell.css
│       ├── locales/
│       │   └── zh-CN.json
│       └── types/
│           └── generated/         # ts-rs 产物，禁止手改
├── scripts/
│   ├── gen-types.mjs              # 生成 TS 类型并比对
│   ├── check-size.mjs             # 首屏产物与安装包体积
│   ├── smoke.mjs                  # 启动与关键路径冒烟
│   └── package.mjs                # 六产物打包
├── docs/
└── .harness/
```

### 2.3 依赖与版本

版本只在一处声明，升级走独立提交。表中「锁文件」表示不在此处写版本，由 `Cargo.lock` / `pnpm-lock.yaml` 决定。

| 依赖 | 版本 | 用途 | 约束 |
| --- | --- | --- | --- |
| Rust 工具链 | 1.100.0 | 编译 | `rust-toolchain.toml` 钉死，CI 用同一文件 |
| Node / pnpm | 26 LTS / 10 | 前端构建 | `engines` 与 `packageManager` 双钉 |
| tauri | 2.12 | 宿主、窗口、IPC | 只用显式命令与五个官方插件能力 |
| tauri-plugin-clipboard-manager | 锁文件 | 终端复制粘贴的宿主剪贴板 | 只开 `read-text` 与 `write-text` 两项能力，不接图片、HTML 与 secret |
| tauri-plugin-dialog | 锁文件 | 确认类对话框的系统原生消息框 | 只用 Rust 侧 `MessageDialog` 的 `blocking_show`，走宿主命令封装；不启用插件的文件选择 JS API |
| @tauri-apps/plugin-clipboard-manager | 锁文件 | 前端剪贴板调用 | 与宿主插件同源，不直接用 `navigator.clipboard` |
| russh | 0.65.2 | SSH 传输 | 0.x 无 semver 保证，锁小版本，API 只经 `ssh/` 封装 |
| russh-sftp | 锁文件 | SFTP v3 | 同上，只经 `sftp/` 封装 |
| keyring | 4.2 | 系统钥匙串 | 不可用时降级路径必须可测 |
| encoding_rs | 延后 | 增量解码 | 首版仅 UTF-8、原始字节直通，不引入解码器；恢复 GBK 切换时再启用 |
| tokio | 1 | 异步运行时 | 工作线程数取 `min(4, CPU 核数)` |
| tracing / tracing-appender | 锁文件 | 结构化日志 | 字段白名单见架构 |
| serde / serde_json | 1 | 配置序列化 | 字段顺序固定，未知字段保留 |
| ts-rs | 锁文件 | 由 Rust 生成 TS 类型 | 生成物进仓库并在 CI 比对 |
| dirs | 6 | 平台目录根 | 只取根，产品子目录自行拼接 |
| webview2-com | 锁文件（随 Tauri 2.12 依赖树） | Windows 内存统计：WebView2 环境与 `GetProcessInfos` | 只用于 `cfg(windows)` 的 `platform/memory/windows.rs`，不引入第二套 WebView2 版本 |
| windows-core | 锁文件（与 `webview2-com` 同版本） | Windows 内存统计：`Interface::cast` 把 `ICoreWebView2Environment` 转成 `ICoreWebView2Environment8` | 只用于 `cfg(windows)`；版本必须与 `webview2-com` 依赖树一致 |
| windows-sys | 0.59 | Windows 进程内存读取（`QueryWorkingSet`、`QueryWorkingSetEx`、`OpenProcess`） | 只增所需 feature，不整包启用 |
| thiserror | 2 | 宿主层内部错误枚举（`MemoryError`） | 只用于内存采样模块；错误不跨模块边界，也不对外暴露 |
| @xterm/xterm | 6.0 | 终端引擎 | 不替换，不自研 VT 解析 |
| @xterm/addon-fit / search / unicode11 / webgl | 与 xterm 6.0 配套 | 尺寸、搜索、字宽、渲染 | 版本随 xterm 主版本对齐 |
| react | 19 | 界面 | 组件不直接调 IPC，只经 store 与 gateway |
| zustand | 5 | 状态 | 按字段订阅，不整树订阅 |
| @tanstack/react-virtual | 锁文件 | 长列表 | 连接清单、会话列表、传输列表共用 |
| @dnd-kit/core | 锁文件 | 拖拽 | 标签排序、标签入分屏、视图迁移 |
| react-resizable-panels | 锁文件 | 分隔条 | 只提供拖动交互，布局树由自己维护 |
| vite / typescript | 6 / 5 | 构建与类型 | `strict` 开启，禁止 `any` |

许可证白名单与 `cargo-deny` 配置见架构的约束落实；本文不重复。

### 2.4 构建与打包

- **构建变体**：编译期常量 `BUILD_FLAVOR` 取 `installer` 或 `portable`，由 `scripts/package.mjs` 通过 `TAURI_CONFIG` 注入；运行期只读，用于便携判定与设置页展示。
- **资源内嵌**：`web/dist` 全部打进可执行文件，运行期不读外部前端资源；`tauri.conf.json` 的 `frontendDist` 指向 `../web/dist`，`devUrl` 指向 `http://localhost:1420`。
- **能力最小化**：`capabilities/default.json` 只放窗口、菜单（macOS 系统项）、剪贴板、对话框、单实例五类；不启用通用 shell、通用文件系统、任意 URL 打开、窗口状态。
- **首屏预算**：路由级代码分割后首屏产物不超过 500KB gzip；xterm 与 SFTP 面板按需加载，不进首屏 chunk。
- **六产物**：三平台 × 两变体，命名规则见「命名与标识」——原生安装器 `LithTerm_<版本>_<架构>_<语言>.<扩展名>`，压缩包与免安装包 `LithTerm-<版本>-<平台>-<架构>-<变体>.<扩展名>`；`tauri.conf.json` 的 `productName` 固定为 `LithTerm`，`version` 与 workspace 同源。Windows 优先静态链接 CRT，失败则按架构的发布约定写 `README.txt`。
- **打包后自检**：每个产物启动一次，校验 `BUILD_FLAVOR` 与解析出的数据目录，两者写入诊断包首行。

### 2.5 生成物与校验门

| 生成物 / 校验 | 命令 | 失败后果 |
| --- | --- | --- |
| TS 类型 `web/src/types/generated/` | `pnpm gen:types --check` | CI 失败，禁止合并 |
| Rust 格式与静态检查 | `cargo fmt --check`、`cargo clippy -D warnings` | CI 失败 |
| 核心层不依赖 Tauri | `cargo tree -p lithterm-core` 输出中无 tauri | CI 失败 |
| 依赖许可证 | `cargo deny check`、`pnpm licenses list` | CI 失败 |
| 前端类型与规范 | `pnpm tsc --noEmit`、`pnpm lint` | CI 失败 |
| 单元与集成测试 | `cargo test --workspace`、`pnpm test` | CI 失败 |
| 首屏与安装包体积 | `pnpm check:size` | 超过预算阻断发布，不阻断开发 |
| 三平台冒烟 | `pnpm smoke` | 任一项失败视为未完成 |

### 2.6 开发命令

```bash
pnpm install                                   # 前端依赖
pnpm gen:types                                 # 生成 TS 类型
pnpm dev                                       # 前端开发服务器（1420）
cargo run -p lithterm-app -- --config-dir .devdata # 宿主 + 前端，隔离数据目录
cargo test -p lithterm-core -- --nocapture         # 核心层测试，无 GUI 环境可跑
pnpm test                                       # 前端组件与逻辑测试
pnpm package -- --flavor portable               # 打免安装包
```

`--config-dir` 是测试与多实例调试的唯一入口；所有测试数据落在 `.devdata/`，不进用户目录。

## 3 共享模型

### 3.1 领域模型

字段列只写语义与类型，不抄 Rust 语法；生成的 TS 类型以 Rust 为唯一来源（`ARCH-0001` 的类型契约）。

| 模型 | 字段 | 约束 / 不变量 | 持久化 |
| --- | --- | --- | --- |
| `Connection` | `id`、`name`、`host`、`port`、`user`、`auth`、`group_id`、`color`、`note`、`tunnels`、`overrides`、`order`、`created_at`、`updated_at`、`last_used_at` | `port` 取 1 至 65535；`name` 非空且同一分组内不重名；`host` 非空；删除连接时同事务删除其凭据引用 | `connections.json` |
| `Group` | `id`、`name`、`parent_id`、`order`、`collapsed` | 父子关系不成环；层级不限；删除分组时子分组与连接上移到父级，不级联删除 | `connections.json` |
| `TunnelRule` | `id`、`kind`、`bind_addr`、`bind_port`、`target_host`、`target_port`、`enabled` | `kind` 取 local、remote、dynamic；`bind_addr` 默认 `127.0.0.1`；同一连接内三元组 `kind + bind_addr + bind_port` 唯一 | `connections.json` |
| `AuthConfig` | `kind`、`password_ref`、`key_path`、`passphrase_ref`、`remember` | `kind` 取 password、publickey；`remember=false` 时引用为空；配置里不出现密文 | `connections.json` |
| `ConnectionOverrides` | 十二个可选项：连接超时、保活间隔、静默判定周期、私钥路径、质询等待上限、主机密钥策略、密码保存、编码、`TERM`、回滚行数、登录后命令、监听地址 | 每项为 `Option`，`None` 表示继承全局；序列化时省略 `None`，不写默认值。断线行为不是覆盖项：网络断开一律保留标签与缓冲，见 3.2 | `connections.json` |
| `QuickCommand` | `id`、`name`、`content`、`group`、`order`、`danger` | `content` 保留换行与制表符；`danger` 在保存时按模式表计算，不由用户输入 | `snippets.json` |
| `Keybinding` | `action_id`、`combos`、`scope` | `combos` 上限 4；同一动作内不重复；跨动作在相同作用域内不重复 | `keybindings.json` |
| `TerminalTheme` | `id`、`name`、`builtin`、`bg`、`fg`、`cursor`、`selection`、`ansi` | `ansi` 恰 16 项且顺序固定；`builtin=true` 不可删除，可复制 | `themes.json` |
| `UiPrefs` | 主题模式、界面缩放、默认回滚行数、默认编码、字体族、字号、行高、字重、连字、标签关闭叉、粘贴确认、选中即复制 | 缩放取 80 至 150；回滚行数取 1000 至 1000000；首版不落盘，回滚内容只存在内存（NV-001） | `config.json` |
| `SessionInfo` | `id`、`conn_id`、`title`、`phase`、`state`、`exit`、`since`、`error`、`algo_risk`、`suspect`、`tunnels`、`rtt_ms`、`encoding`、`cols`、`rows` | `state` 由 `phase` 推导，不单独存储；`exit` 取 `user`、`remote-normal`、`remote-abnormal`、`error` 四值之一，只在 `closed` 与 `failed` 时有值，用来决定标签提示与重连可用性（见 3.2）；`cols`、`rows` 不小于 1；`tunnels` 只含已绑定的规则；`algo_risk` 为空数组表示全部使用推荐算法，非空时元素是本次连接启用的已废弃算法名，界面据此在标签标题后显示持续风险标记；`suspect` 为真表示连续静默周期达到阈值，收到任意入站数据或探针应答即转假，它不改变 `phase` 与界面态 | 不持久化 |
| `TunnelState` | `rule_id`、`status`、`bound_addr`、`error` | `status` 取 pending、active、failed、released；`bound_addr` 仅在 active 时有值 | 不持久化 |
| `TransferTask` | `id`、`session_id`、`direction`、`local_path`、`remote_path`、`size`、`transferred`、`status`、`speed`、`error` | `transferred` 不超过 `size`；`size` 未知时记 `-1`；续传以远端 `stat` 的当前大小为准 | 不持久化 |
| `WindowLayout` | `window_id`、`geometry`、`root`、`panels`、`toolbars`、`active_panel` | 一个窗口一个根节点；`geometry` 取启动默认值（1280×800，主屏居中），运行期只随拖动变化 | 不持久化 |
| `LayoutNode` | `kind`、`direction`、`children`、`ratios`、`group_id`、`tabs`、`active` | `split` 至少 2 个子且 `ratios` 和为 1；`group` 为空即删除；根节点可为 `group`；嵌套层数不设上限 | 不持久化 |
| `Tab` | `id`、`session_id`、`title`、`activity` | 一个标签恰好一个会话；`session_id` 必填，标签在会话标识下发后才创建，因此不存在「未连接」的标签实例；`activity` 仅在非激活标签收到输出时置真 | 不持久化 |
| `PanelState` | `visible`、`views`、`active`、`size` | `views` 为空时 `visible` 必须为假；`active` 必在 `views` 内；宽度取 200 至 600，高度取 120 至 600 | 不持久化 |
| `ToolbarState` | `send`、`quick`、`dock`、`order`、`locked` | `order` 恰含两条工具栏且不重复；`dock` 取 top 或 bottom | 不持久化 |
| `ActionDescriptor` | `id`、`title_key`、`group`、`default_combos`、`enabled_when`、`checked_when`、`scope` | `id` 发布后只增不改；`title_key` 必须存在于文案表 | 代码内注册表 |
| `AppError` | `code`、`category`、`message`、`hint`、`hint_ref`、`retryable`、`detail` | `code` 必须在错误码表内；`detail` 只进日志，不进界面 | 不持久化 |
| `MemorySnapshot` | `status`、`platform_supported`、`self_bytes`、`webview_bytes`、`total_bytes`、`process_count`、`sampled_at_ms` | `status` 取 `ok`、`failed`、`unsupported`；`unsupported` 时三项字节与 `process_count` 均为 0；`failed` 时字节只含成功读取的进程；`total_bytes = self_bytes + webview_bytes`；`process_count` 统计宿主之外的 WebView 进程数 | 不持久化 |

### 3.2 会话状态机

相位是唯一真相，界面四态由它推导。

```mermaid
stateDiagram-v2
  [*] --> resolving
  resolving --> tcp: 名称解析成功
  resolving --> failed: 名称解析失败
  tcp --> handshake: TCP 已连接
  tcp --> failed: 拒绝或超时
  handshake --> auth: 握手与算法协商完成
  handshake --> failed: 算法不兼容或主机密钥阻断
  auth --> pty: 认证通过
  auth --> failed: 认证失败或取消
  pty --> ready: PTY 与 shell 就绪
  pty --> failed: PTY 申请失败
  ready --> closing: 用户关闭标签或关闭窗口
  ready --> closed: 远端正常结束（exit-status 或 EOF）
  ready --> closed: 传输层错误或通道异常关闭
  closing --> closed: 通道释放完成
  failed --> resolving: 用户重连（重建会话）
  failed --> closing: 用户关闭标签
  closed --> resolving: 用户重连（异常断开）
  closed --> closing: 用户关闭标签
  closing --> [*]
```

| 当前状态 | 事件 | 下一状态 | 动作 / 副作用 |
| --- | --- | --- | --- |
| `resolving` | 解析成功 | `tcp` | 发起 TCP 连接，启动 10s 超时 |
| `resolving` | 解析失败 | `failed` | 报 `E-NET-003`，`exit=error`，不建窗格 |
| `tcp` | 连接建立 | `handshake` | 构造 russh 客户端，加载算法白名单 |
| `tcp` | 拒绝或超时 | `failed` | 报 `E-NET-001` 或 `E-NET-002`，`exit=error` |
| `handshake` | 协商完成且主机密钥通过 | `auth` | 进入认证，按认证方式发起 |
| `handshake` | 主机密钥未知 | `handshake` | 发 `session:hostkey-prompt`，等待 `session_hostkey_reply` |
| `handshake` | 主机密钥变更或已吊销 | `failed` | 报 `E-HOST-002` 或 `E-HOST-003`，不建立会话，`exit=error` |
| `handshake` | 无共同算法 | `failed` | 报 `E-NET-301`，附被禁用的算法名，`exit=error` |
| `auth` | 认证成功 | `pty` | 申请 PTY，下发列行数与 `TERM` |
| `auth` | 需要质询 | `auth` | 发 `session:auth-prompt`，按轮提交应答 |
| `auth` | 认证失败 | `failed` | 报 `E-AUTH-001` 或 `E-AUTH-002`，不写凭据，`exit=error` |
| `auth` | 用户取消 | `failed` | 报 `E-AUTH-202`，不重试，`exit=error` |
| `pty` | PTY 就绪 | `ready` | 打开输出读取，启动保活与隧道绑定 |
| `pty` | 申请失败 | `failed` | 报 `E-NET-101`，界面提示该主机不支持交互式会话，`exit=error` |
| `ready` | 用户关闭标签、关闭窗口 | `closing` | 停止读取，取消隧道与传输，`exit=user`，销毁缓冲区 |
| `ready` | 收到 exit-status 或通道 EOF 后正常关闭 | `closed` | `exit=remote-normal`：远端 shell 已退出（用户输入 `exit`、`Ctrl+D` 或登录脚本结束）。标签**保留**并显示「已结束」，缓冲与回滚内容保留，「重新连接」可用；首版不提供自动关闭选项（NV-005） |
| `ready` | 传输层读写错误、连接重置、通道未正常关闭即断、写入失败 | `closed` | `exit=remote-abnormal`：保留标签、缓冲与回滚内容，「重新连接」变为可用，不自动重连，也不自动关标签 |
| `ready` | 连续静默周期达到阈值 | `ready` | 置 `suspect` 并发 `session:state`，标签显示「连接可能已中断」；相位与界面态不变，缓冲、隧道与传输都不释放，也不自动重连 |
| `closing` | 资源释放完成 | `closed` | 发 `session:exit`，销毁缓冲区与原文环 |
| `closed` | 用户重连（`remote-abnormal`） | `resolving` | 复用连接参数新建会话，原标签保留，回滚内容保留 |
| `failed` | 用户重连 | `resolving` | 复用连接参数新建会话，原标签保留；旧会话条目从会话表移除 |

**正常结束与异常断开的判定**（`exit` 的唯一来源）：SSH 通道层收到 `exit-status` 或 `eof`，或收到完整的 `close` 通道消息，且此前没有发生本地读写错误，判为 `remote-normal`；传输层返回 `io::Error`（连接重置、超时、对端消失）、通道在未收到上述消息时被判定失效、或本地写入返回错误，判为 `remote-abnormal`。判定只做一次，写在 `SessionInfo.exit`，界面不重复推断。

界面四态映射：`resolving` 至 `pty` 为「连接中」，`ready` 为「已连接」，`closed` 为「已断开」，`failed` 为「失败」。映射只在前端一处实现，标签、会话列表、状态栏读同一份 `SessionInfo`。`suspect` 不新增界面态，只在「已连接」上叠加提示，避免多出一个需要用户处理的状态；`exit=remote-normal` 同样归入「已断开」，标签保留并标注已结束。

### 3.3 隧道与传输状态机

| 对象 | 当前状态 | 事件 | 下一状态 | 动作 / 副作用 |
| --- | --- | --- | --- | --- |
| 隧道规则 | `pending` | 会话就绪 | `binding` | 创建监听或发起远端转发请求 |
| 隧道规则 | `binding` | 绑定成功 | `active` | 记录实际绑定地址，状态栏计数加一 |
| 隧道规则 | `binding` | 端口占用或拒绝 | `failed` | 报 `E-TUN-001` 至 `E-TUN-003`，只影响本条规则 |
| 隧道规则 | `active` | 会话关闭 | `releasing` | 关闭监听、取消远端转发 |
| 隧道规则 | `releasing` | 释放完成 | `released` | 从状态栏计数移除 |
| 隧道规则 | `failed` | 会话关闭 | `released` | 无需释放动作，只更新状态 |
| 传输任务 | `queued` | 用户开始 | `preparing` | 打开 SFTP 子系统，`stat` 远端文件 |
| 传输任务 | `preparing` | 就绪 | `transferring` | 按 256KB 分块传输，进度按 100ms 节流 |
| 传输任务 | `transferring` | 全部完成 | `verifying` | 校验字节数，与源文件比对大小 |
| 传输任务 | `verifying` | 校验通过 | `done` | 进度置 100%，从活动队列移除 |
| 传输任务 | `transferring` | 网络或磁盘错误 | `failed` | 记录已传字节，保留续传入口 |
| 传输任务 | `transferring` | 用户取消或会话关闭 | `cancelled` | 停止分块，关闭远端句柄 |
| 传输任务 | `failed` | 用户续传 | `preparing` | 从 `transferred` 偏移继续，不重传 |
| 传输任务 | `cancelled` | 用户重新开始 | `queued` | 清空已传字节，从 0 开始 |

### 3.4 标识与不变量

| 项 | 规则 | 违反后果 |
| --- | --- | --- |
| 持久化标识 | 连接、分组、快捷命令、主题使用 UUIDv4 字符串；由创建方生成，导入时保留原值 | 导入合并无法判重，出现重复条目 |
| 运行时标识 | 会话 `s-0001` 起递增，窗口 `w-1` 起递增，传输 `t-0001` 起递增；进程内唯一，不落盘 | 事件归错会话，日志无法关联 |
| 时间 | 一律 UTC 毫秒整数；界面按本地时区渲染；只有「最近使用」排序读取系统时间 | 配置比对出现跨时区漂移 |
| 集合顺序 | 连接按 `order` 再按 `name`，会话按创建序，视图按 `views` 数组序；不依赖哈希或插入顺序 | 重启后列表顺序跳动 |
| 字节序 | IPC 帧头小端；文本统一 UTF-8；`known_hosts` 按 OpenSSH 行语义读写 | 前端解析错位，帧长读错 |
| 标签与会话 | 一个标签恰好一个会话；一个会话至多属于一个标签 | 关闭标签后会话泄漏，或一个会话被两处渲染 |
| 标签生命周期 | 标签只在两种情况下销毁：用户关闭标签、用户关闭所在窗口。网络与传输层异常（`exit=remote-abnormal`）与远端正常结束（`exit=remote-normal`）都只把会话置为已断开或已结束，标签与回滚内容保留 | 网络抖动或远端退出导致历史输出与重连入口一起消失 |
| 分屏树 | `split` 至少两个孩子；`group` 无标签即删除；单孩子 `split` 用孩子替换自身 | 出现空分屏或零宽窗格 |
| 面板视图 | 一个视图同一时刻只属于一块面板；面板无视图即隐藏 | 同一视图在两块面板重复渲染 |
| 动作标识 | 发布后只增不改；改语义时新增 ID 并给旧 ID 保留别名 | 用户快捷键绑定失效 |
| 组合键形式 | 存储与比较只用 4.3.4 的规范形式；修饰键固定顺序、主键取物理键位、字母不分大小写 | 同一组合写成两种字符串，冲突漏检、跨平台绑定失效 |
| 焦点归属 | 任一时刻只有一个 `focus`；「当前聚焦会话」只由「焦点分屏的激活标签」派生 | 快捷键作用域判定不一致，SFTP 与快捷命令操作到不同会话 |
| 配置写入 | 单写者串行；写临时文件后改名；失败保留旧文件 | 配置文件被截断 |
| 原文环 | 每会话一个，容量固定 4MB，按字节先进先出；只存本次会话收到的原始字节，不落盘、不进日志；编码切换时只读不写 | 切换编码时重放出错，或第 5 个会话起内存超预算 |
| 错误对象 | 只有一份 `AppError`；界面只读前六项，`detail` 只进日志 | 内部细节泄露到界面 |

## 4 实现设计

核心层与宿主层按组件写，每个组件固定三段：文件与职责、关键流程（编号步骤）、边界与错误；有自定义数据结构的组件补一段「数据结构」。界面层按组件区域写，写清结构、交互步骤与边界。流程写确定性步骤，实现时按步骤落地，不自行增删分支。

### 4.1 核心层

#### 4.1.1 会话引擎（CMP-007）

**文件与职责**：`session/actor.rs` 持有每会话一个任务与命令邮箱；`phase.rs` 定义相位与合法迁移；`batcher.rs` 负责输出批次与信用窗口；`keepalive.rs` 负责保活与往返时延；`encoding.rs` 负责增量解码与切换重放（首版不建，编码仅 UTF-8、字节直通）；`replay.rs` 持有原文环并按编码重放（首版只写不重放）；`guard.rs` 估算单会话内存并在超限时截断。本切片不直接碰 russh，只通过 `SshTransport` 接口取数据与写数据。

**数据结构**：

- `SessionHandle`：会话标识、命令发送端、只读状态快照（`Arc<RwLock<SessionInfo>>`）、取消令牌。
- `SessionCommand`：打开、写入、改尺寸、切换编码、重连、关闭六种，全部投递到邮箱，由同一任务串行处理，会话内不需要锁。
- `OutputCredit`：`queued_bytes`（待发，上限 4MB）、`inflight`（已发未确认，按批次序号记录字节数，上限 2MB）、`acked_seq`（累计确认位点）。
- `ReplayRing`：固定 4MB 字节环、写指针、已用字节、首字节对应的行号；写入时覆盖最早字节，读取时按「最早可达字节 → 最新字节」一次取出。

**关键流程**：

1. 打开：生成会话标识 → 创建输出缓冲区与原文环 → 建邮箱并 spawn 任务 → 按相位推进连接 → 就绪后先执行登录后命令、再启动输出泵。
2. 输出泵：`select` 等待四件事——SSH 通道读到数据、邮箱来命令、ack 通知、16ms 定时。读到数据先进聚合器；满足「累计 64KB」或「距上批 16ms」即冲刷，单批上限 256KB，超出部分留在聚合器等下一批。同一批字节在入队前先写入原文环，再交解码器。
3. 发送闸门：仅当「在途 + 本批 ≤ 2MB 且待发队列非空」才发送；发送后该批记入在途，额度不立即释放。
4. 确认结算：`term_ack` 携带的 `seq` 是已确认的最大批序号、`bytes` 是该点之前的累计已确认字节数；收到后把序号不大于 `seq` 的批次整体移出在途，并以 `bytes` 覆盖已用额度（不按批次累加，避免乱序重复计数）；额度释放后若队列有货，立即恢复读取。
5. 输入：`term_input` 直接写 SSH 通道，不参与批合并；写失败按 `E-NET-302` 处理并把 `exit` 置为 `remote-abnormal`，会话转 `closed`。
6. 保活：按会话有效值（全局默认 60s）发送 `SSH_MSG_GLOBAL_REQUEST` 的 `keepalive@openssh.com`（`want-reply` 为真），往返时延取最近一次应答的往返时间。计数规则：一个周期内收到应答或任意入站数据即清零；整个周期没有任何入站数据才加一。累计达到 `conn.keepalive_silent_cycles`（默认 3）时置 `suspect` 并发 `session:state`，相位保持 `ready`，缓冲、隧道与传输都不释放，也不自动重连；标记期间继续按周期探测，恢复入站数据即清零并撤除标记。真正的断开只由正常结束判定或传输层错误触发，见 3.2。
7. 登录后命令：会话就绪且有效值中的登录后命令非空时，按会话编码转码并以一行文本写入通道（按规定追加换行），不等待回显；写入失败只记 warn 日志，不改变相位。
8. 编码切换（首版不实现，编码仅 UTF-8、字节直通；恢复时按下列步骤）：停读 → 丢弃旧解码器 → 用新编码重放原文环 → 重放完成恢复读取。重放期间发 `session:state` 的 `replaying` 子状态给界面显示进度；环内最早字节之前的行无法重绘，前端保留原解码结果并在查找条位置提示「更早内容按原编码保留」。
9. 关闭：置取消令牌 → 停止读取与保活 → 取消隧道与传输 → 释放原文环与缓冲区 → 发 `session:exit`（带 `exit` 取值）→ 条目保留在会话表供标签重连读取连接标识 → 标签关闭时才从会话表移除。

**边界与错误**：ack 超过 3s 未到，停止读取并在状态栏标「输出暂停」（`E-IPC-002`）；超过 30s 结束读取任务但保留缓冲。原文环与缓冲区分配失败（`E-PLAT-205`）时按「不保留回滚」降级：会话继续可用，`scrollback` 临时按 1000 行生效并提示一次。

**原文环与回滚上限**：首版不做冷区，终端回滚由 xterm 内存缓冲独自承载，上限 30 万行；`term.scrollback` 允许配置到 100 万，超过 30 万的值按 30 万生效，设置页在该值旁常显「本版本上限 30 万行」并说明原因（分层档位延期，见 8.3）。原文环只服务编码切换，不影响可滚动行数；环被写满后，更早字节不可重放，属已登记的限制。

**内存守卫**：每 5s 采样一次本会话的估算占用（`回滚行数 × 平均行长 × 1.2KB` + 环容量 + 通道缓冲），超过 `min(600MB, 可用物理内存 × 40%)` 时从最早的行开始截断，状态栏提示「已按内存上限丢弃 N 行最早的输出」并写一条 warn 日志；平均行长取最近 200 行的实测均值与 100 字符中的较大者。守卫只影响当前会话，不改写用户配置。

#### 4.1.2 SSH 传输与认证（CMP-008）

**文件与职责**：`handler.rs` 实现 russh 客户端回调；`auth.rs` 处理三类认证；`algorithms.rs` 把三级算法清单转换成 russh 的偏好列表；`keys.rs` 枚举 `~/.ssh` 下的候选私钥并解析头部；`known_hosts.rs` 按 OpenSSH 行语义匹配、追加与删除。对上只暴露 `SshTransport` 的六个方法与两条主机侧查询命令，russh 的类型不出本目录。

**关键流程**：

1. 建立：按连接有效值取超时，`TcpStream::connect` 成功后构造客户端配置，算法列表按用户顺序去重后传入；协商完成后把实际使用的算法与三级清单比对，凡命中「已废弃」的算法名写入会话快照的 `algo_risk`，供界面显示持续风险标记。
2. 主机密钥：握手阶段拿到服务端密钥，先算 SHA256 指纹，再按顺序匹配——先 `[host]:port` 精确，再裸主机名，再通配符，再哈希主机名；命中 `@revoked` 直接阻断。未命中时发确认请求并等待应答，确认后追加标准行写入文件。用户从阻断对话框点「移除旧记录」时调用 `ssh_forget_host`：按主机与端口逐行比对（含哈希行用同盐值重算比对），命中行删除后整文件原子替换，返回删除行数；删除成功后才允许用户重新发起连接，不自动重试。
3. 私钥发现：`ssh_list_keys` 只读 `~/.ssh`，不做递归。候选集为固定文件名 `id_ed25519`、`id_rsa`、`id_ecdsa`、`id_dsa` 与其它匹配 `id_*` 且不是 `.pub` 的文件；每个文件只读首 200 字节判定类型（`BEGIN OPENSSH PRIVATE KEY` 或 `BEGIN RSA/EC/DSA PRIVATE KEY`）与是否加密（OpenSSH 格式查 `cipher` 字段是否为 `none`，PEM 格式查是否带 `Proc-Type: 4,ENCRYPTED`），不解析私钥主体、不写入任何文件。目录不存在或不可读时返回空数组与一条 notice，不报错。
4. 认证：密码与私钥口令从 `CredentialStore` 取引用；私钥在读取前检查权限（Unix 检查组与其他位；Windows 首版只校验文件可读，ACL 细查延后并登记为已知限制）；服务端发起质询时把提示文本原样交给界面，按轮提交应答，等待用户应答的时长不计入认证超时。
5. 通道：认证通过后开一个 session 通道，`request_pty` 传 `TERM` 与列行数，`request_shell` 启动登录 shell；尺寸变化用 `window_change`，列行数下界为 1。
6. 释放：断开时先关通道再关连接；释放顺序固定，避免 russh 在 drop 时补发关闭包造成二次错误。

**边界与错误**：TCP 拒绝 `E-NET-001`，超时 `E-NET-002`，名称解析失败 `E-NET-003`，握手失败 `E-NET-101`，无共同算法 `E-NET-301`，服务端主动关闭 `E-NET-302`。认证失败 `E-AUTH-001`，私钥不可用 `E-AUTH-002`，口令错误 `E-AUTH-003`，认证方式不支持 `E-AUTH-004`，超时 `E-AUTH-201`。主机密钥首次确认 `E-HOST-001`，变更 `E-HOST-002`，吊销 `E-HOST-003`，写入失败 `E-HOST-004` 但本次连接继续，删除失败 `E-HOST-005` 并保持阻断。

#### 4.1.3 隧道管理（CMP-009）

**文件与职责**：`manager.rs` 按会话持有规则任务集合，负责批量建立与释放；`local.rs` 本地转发；`remote.rs` 远程转发；`socks5.rs` 动态转发。

**关键流程**：

1. 会话进入 `ready` 后，管理器取出该连接启用的规则，为每条规则 spawn 一个任务，互不等待。
2. 本地转发：绑定 `bind_addr:bind_port`；接受连接后开 `direct-tcpip` 通道指向目标，双向拷贝，单连接空闲 10 分钟关闭。
3. 远程转发：向服务端发 `tcpip_forward`；服务端回调 `server_channel_open_forwarded_tcpip` 时连接本地目标并拷贝；释放时先 `cancel_tcpip_forward` 再关本地连接。
4. 动态转发：本地监听后按 SOCKS5 处理——只接受无认证、只支持 CONNECT、地址类型支持 IPv4、域名、IPv6；握手失败按协议回错误码后关闭，不影响其它连接。
5. 释放：会话关闭时并行取消全部规则任务，等待最多 2s，超时记为释放失败并写 warn 日志。

**边界与错误**：端口占用 `E-TUN-001`，绑定被拒 `E-TUN-002`，远端拒绝 `E-TUN-003`，SOCKS5 协商失败 `E-TUN-004`。单条规则失败只把该规则置 `failed`，主会话与其它规则不受影响，状态栏计数只统计 `active`。

#### 4.1.4 SFTP 服务（CMP-010）

**文件与职责**：`browse.rs` 列目录与路径跳转；`transfer.rs` 分块传输、续传与进度；`ops.rs` 新建目录、重命名、删除、改权限与属主。

**关键流程**：

1. 打开：向所属会话申请新通道并打开 `sftp` 子系统；会话未就绪时不建立，界面显示不可用原因。
2. 列目录：一次 `read_dir`，目录在前、文件在后，同类按名称升序；默认按 `file.show_hidden` 决定是否显示以点开头的条目，面板内的开关只在运行期记忆（不落盘）。
3. 传输：本地按 `file.transfer_chunk_kb`（默认 256KB）读一块，写入远端后确认，最多 4 块在途；进度按 100ms 节流上报，速度取最近 3s 的滑动平均。
4. 续传：开始前 `stat` 远端目标；远端大小小于源大小时从该偏移继续；大于源大小时按覆盖处理并要求确认。
5. 释放：任务结束关闭句柄；会话关闭时所有任务转 `cancelled` 并保留已传字节。

**边界与错误**：无权限 `E-FILE-001`，空间不足 `E-FILE-002`，路径不存在 `E-FILE-003`，目标是目录 `E-FILE-004`，IO 错误 `E-FILE-005`，子系统不可用 `E-FILE-006`。单文件失败只影响该项，队列其余项继续。

#### 4.1.5 配置仓储（CMP-011）

**文件与职责**：`model.rs` 定义连接、分组、快捷命令、快捷键、终端主题的数据结构；`group.rs` 维护分组树、层级与同级排序；`snippet.rs` 管理快捷命令与保存时的危险标记计算；`keymap.rs` 把出厂默认绑定与用户绑定合并成生效表；`theme.rs` 管理内置与自定义终端主题；`store.rs` 单写者队列与原子写；`migrate.rs` 版本迁移链；`validate.rs` 校验；`transfer.rs` 导出导入。

每个数据文件只有一个写入方，命令与文件的对应关系固定：

| 文件 | 写入方 | 对应命令 |
| --- | --- | --- |
| `connections.json` | 连接条目与 `group.rs` | `conn_*`、`group_*` |
| `snippets.json` | `snippet.rs` | `snippet_*` |
| `keybindings.json` | `keymap.rs` | `key_*` |
| `themes.json` | `theme.rs` | `theme_*` |
| `config.json` | 偏好服务（CMP-014） | `pref_update`、`pref_reset` |

**关键流程**：

1. 启动加载：数据目录由宿主注入 → 文件不存在则写默认值 → 读 `schema_version` → 逐版本迁移并在迁移前备份 `.bak` → 结构校验 → 建内存索引。五个文件各自独立加载，任一损坏只回退该文件，不牵连其余文件。
2. 写入：所有修改转成写命令投递到单写者队列；写临时文件 → `fsync` → 改名替换 → Unix 下 `fsync` 目录；失败保留旧文件并报 `E-CFG-003`。写命令带域标识，同一域的写入串行，不同域可并行。
3. 校验：端口范围、同组重名、分组不成环且父子不同级、隧道三元组唯一、快捷命令名称非空且同组不重名、主题 16 色齐全且色值合法、快捷键组合格式合法且同一作用域内不重复、算法清单非空且每项都在三级清单内（未知算法名拒绝，不静默丢弃）、回滚行数范围；任一项失败拒绝整份写入并返回字段级错误。
4. 默认绑定合并：`keymap.rs` 读取注册表导出的默认组合与 `keybindings.json` 的用户绑定，按动作 ID 合并；用户删除某动作全部组合即视为「显式不绑定」，不再回落到默认值；动作 ID 在注册表中不存在时保留该条并标记 `stale`，快捷键编辑器把它列在末尾提示删除，不静默丢弃。
5. 删除连接：先删配置条目并落盘，再删凭据；凭据删除失败时写入补偿队列，下次启动重试并写 warn 日志。
6. 导出：按字段白名单序列化连接、分组、快捷命令、快捷键、终端主题；凭据字段不参与序列化。导入：逐条校验，跳过项按原因汇总返回，不整批回滚。

**边界与错误**：迁移失败 `E-CFG-001`（保留旧文件，用默认配置启动），文件损坏 `E-CFG-002`（备份后回退），写入失败 `E-CFG-003`，导入条目无效 `E-CFG-004`，分组层级成环或重名 `E-CFG-005`。

#### 4.1.6 凭据服务（CMP-012）

**文件与职责**：`vault.rs` 封装 keyring，条目键为「服务名 + 连接标识 + 凭据类型」；`fallback.rs` 在钥匙串不可用时提供进程内记忆。

**关键流程**：

1. 保存：写入系统钥匙串成功后再更新配置中的引用；配置写失败时回删钥匙串条目。
2. 读取：按引用取密文，单次超时 5s，失败重试一次；仍失败则转手工输入并置 `E-CRED-001`。
3. 删除：连接删除时成对删除；条目不存在视为成功（`E-CRED-002` 只在读取路径出现）。
4. 降级：钥匙串不可用时，密码只保存在进程内存，界面提示「本次运行有效，退出即忘」，禁止写任何文件。

#### 4.1.7 偏好与主题服务（CMP-014）

**文件与职责**：`resolve.rs` 把全局值与连接覆盖合成有效值；`theme.rs` 解析界面主题与终端配色；`font.rs` 枚举等宽字体并给出回退链。

**关键流程**：

1. 有效值：逐项取「连接覆盖值 → 全局值 → 内置默认」的第一个非空项；未改动项在编辑器中显示继承值，不写入连接配置。
2. 界面主题：`auto` 时订阅系统主题事件，事件到达后 200ms 内切换；切换只改变根节点属性，不重建组件树。
3. 终端配色：把主题的 16 色与前背景写入 xterm 的 `theme` 选项；已存在的终端实例即时更新，不重建。
4. 字体：启动时枚举一次系统等宽字体并缓存；选择不含目标字形的字体时，按回退链追加系统等宽字体，保证列宽不塌陷。
5. 缩放：界面缩放只改根字号与间距令牌，终端字号独立计算；终端列行数按 CSS 像素重新计算后再下发。

**边界与错误**：字体枚举失败 `E-PLAT-203`（按系统等宽回退并提示），主题读取失败按亮色处理，配置值越界时夹到边界并写 warn 日志。

### 4.2 宿主层

#### 4.2.1 启动与退出（CMP-013）

**启动顺序**（与架构的启动预算对齐，任一步失败都要有明确出口）：

1. 解析命令行：`--config-dir <路径>` 优先；未知参数忽略并记 debug 日志。
2. 解析数据目录：按 `ARCH-0001` 的目录解析规则，安装版忽略便携标记；解析结果写入只读诊断项。
3. 单实例判定：Windows 用命名互斥体，macOS 与 Linux 在数据目录加 `flock`；已有实例则经命名管道或本地 socket 转交参数后退出。
4. 初始化日志：滚动 5 个文件、每个 2MB、总量 10MB；先写一条启动记录，含版本、变体、数据目录。
5. 建 tokio 运行时：工作线程数取 `min(4, CPU 核数)`。
6. 加载配置与偏好：与窗口创建并行；配置读取失败时按 `E-CFG-002` 备份并回退默认值，不阻断启动。
7. 创建主窗口：窗口不可见时先建，前端首帧完成后再显示，避免白屏。
8. 注册 IPC 命令：按域注册，注册表与前端 `gateway.ts` 的命令名一一对应，启动时比对一次，缺项写 error 日志。
9. 建默认布局：不读取任何布局文件，每个窗口新建一个空 `group`，面板、工具栏、窗口尺寸全部取默认值（见 4.3.5），窗格区显示空状态「拖入标签或新建会话」。

**退出**：收到退出请求 → 停止接受新会话 → 关闭全部会话（释放隧道、传输与原文环）→ 退出。不写任何布局文件；正常退出与异常退出后的下一次启动表现一致，都是默认单窗口。

#### 4.2.2 窗口、菜单与平台能力（CMP-013）

- **窗口**：每个窗口一个窗口根；新窗口复用同一份配置与会话表，只新增布局根。窗口尺寸与位置不持久化，每次启动按默认 1280×800 在主屏居中；最大化状态同样不记忆。
- **菜单**：业务菜单由前端注册表生成并在 WebView 内渲染，固定「文件、编辑、视图、会话、窗口、帮助」六个，条目与子菜单的归属见 4.3.4 的映射表，保证四类入口同源；macOS 的系统应用菜单只保留「关于」「服务」「退出」三项，由宿主固定创建，不进入动作注册表。这是对 `ARCH-0001` 的 ADR-012 中平台条款的收敛：系统级动作不属于业务动作，其余全部动作仍由注册表生成。
- **平台能力**：以 trait 注入核心层——路径解析、字体枚举、系统主题事件、剪贴板、页锁定。核心层不写平台分支；宿主按平台提供实现，缺失能力时返回 `E-PLAT` 类错误而不是 panic。
- **单实例转交**：命令行参数只认三种——`--config-dir <路径>`、`--open-connection <连接标识>`、`--new-window`，每个最多出现一次；其余参数忽略并记 debug 日志。转交端点收到参数后只做两件事：打开对应连接（标识不存在则忽略并回一条 notice），或新建窗口；不递归转交。
- **诊断包**：版本、平台、变体、数据目录、脱敏配置摘要、最近 2MB 日志、进程与内存快照；导出为单个压缩文件，导出前提示内容范围。

#### 4.2.3 IPC 注册与错误序列化（CMP-013）

- 每个命令一个函数，签名与「接口契约」表一致；参数用生成类型反序列化，校验失败返回 `E-IPC-001`。
- 命令返回 `Result<T, AppError>`；序列化为 `{code, category, message, hint, hint_ref, retryable, detail}`，`detail` 只在日志级别为 debug 时填充。
- 输出通道按会话建 `Channel`，只发原始字节；帧由核心层的批次直接写入，宿主不做二次缓冲。
- 事件按域分频道名，一次事件只带变化字段，前端按会话标识合并。

#### 4.2.4 进程内存采样（CMP-013）

**模块与生命周期**：`platform::memory::Sampler` 是进程内单实例，在窗口创建完成后注册到 `HostState`，随进程退出结束。采样在 `spawn_blocking` 中执行——进程枚举与工作集查询都是同步系统调用，不占宿主主线程与异步工作线程。固定 5 秒一个周期，不读配置、不新增配置键。

**可见性门控**：每个周期先检查 `app.webview_windows()`，只有全部窗口都不可见或最小化时才暂停；只要还有一个窗口可见，就继续采样。暂停期间不推送事件，前端保留上一帧；任一窗口恢复可见时由 `WindowEvent::Resized`、`WindowEvent::Focused` 与窗口可见性变化触发一次立即采样，不等下一个周期。多窗口共用同一份快照，不做逐窗口分摊。

**Windows 归属与指标**（`platform/memory/windows.rs`）：

1. 从任一窗口的 `with_webview` 取 `ICoreWebView2Controller`，经 `CoreWebView2` 转到 `ICoreWebView2Environment5`；调 `GetProcessInfos` 拿到该环境（即本应用用户数据目录）的 `ICoreWebView2ProcessInfoCollection`。
2. 逐项取进程标识与类型，去重并排除宿主自身；集合里的浏览器、渲染、GPU、工具进程全部计入，不再按进程名或类型二次筛选。外部 WebView2 应用使用别的用户数据目录，不会出现在该集合里。
3. 对宿主 PID 与每个 WebView2 PID 调 `OpenProcess(PROCESS_QUERY_INFORMATION)` + `QueryWorkingSet` 枚举工作集页地址，再对每页调 `QueryWorkingSetEx`，按系统页大小累加 `Shared == 0` 的私有驻留页字节。`QueryWorkingSet` 要求 `PROCESS_QUERY_INFORMATION`，`PROCESS_QUERY_LIMITED_INFORMATION` 不保证可用，因此申请前者；仍不申请读写进程内存的权限。不用 `GetProcessMemoryInfo` 的 `WorkingSetSize`（含共享页，跨进程累加会高估），也不用 `PrivateUsage`（是私有提交，与任务管理器「内存」列不同口径）。
4. `self_bytes` 取宿主私有工作集；`webview_bytes` 取其余进程之和；`total_bytes` 为两者之和；`process_count` 只统计成功读取的 WebView2 进程数。
5. 任一 PID 打开或查询失败（进程刚退出、权限不足）时跳过该 PID，并把本帧标记为 `failed`；不把 0 当作有效值，也不因为单个失败丢弃整帧。

不引入 `sysinfo`：它的 `memory()` 在 Windows 是工作集、在 Linux 是 RSS，均不是本需求口径，也无法判定 WebView2 归属；平台模块直接调用系统接口，避免为一个字段引入一层不可控的抽象。

**Linux 与 macOS 预留**（`platform/memory/linux.rs`、`macos.rs`）：首版编译为 `platform_supported = false`，启动后立即推送一帧 `unsupported`；窗口可见时每 5 秒重发一帧，不发起任何进程枚举。周期重发是必要的——前端在页面加载完成后才订阅事件，单帧会丢失。后续接入点固定为：Linux 读 `/proc/<pid>/smaps_rollup` 的 `Pss` 并按宿主 PID 的父子关系归属 `WebKitWebProcess`、`WebKitNetworkProcess`；macOS 用 `proc_pid_rusage` 的 `phys_footprint` 作指标，遍历 `com.apple.WebKit.*` 进程并用 `dlsym(RTLD_DEFAULT, ...)` 取 Responsibility 查询做归属，符号缺失时只报宿主内存并标记 `failed`。两条路径都必须复用同一个 `MemorySnapshot` 与失败语义，不另建事件。

**推送与日志**：采样结果经 `app:mem` 事件推送到全部窗口（API-116）；启动后先推一帧初始结果（Windows 为首次采样，非 Windows 为 `unsupported`），避免前端等满 5 秒。失败日志按 30 秒窗口限流，只记失败的进程数量与原因，不记具体 PID、命令行与进程内容；宿主自身读取失败单独限流。

### 4.3 界面层

#### 4.3.1 应用外壳与状态切片（CMP-001、CMP-006）

**组件树**：

```text
App
├── Shell
│   ├── MenuBar            # 由动作注册表生成，二级菜单浮层
│   ├── ToolbarHost        # 命令发送、快捷命令两条，可停靠顶部或底部
│   ├── PanelHost left     # 面板容器
│   ├── LayoutView         # 递归渲染布局树
│   │   └── SlotView       # 一个分屏：标签条 + 终端区
│   │       ├── TabStrip
│   │       └── TerminalView
│   ├── PanelHost right
│   ├── PanelHost bottom
│   └── StatusBar
├── Palette                 # 命令面板，浮层
├── Dialogs                 # 连接编辑器、设置、快捷键、主题、快速连接；确认类对话框走系统原生消息框（4.3.1）
└── Toasts                  # 通知，右下角堆叠
```

**状态切片**（`CMP-006`，前端权威）：

| 切片 | 持有 | 写入方 | 读取方 |
| --- | --- | --- | --- |
| `layout` | 窗口根、布局树、焦点分屏、标签与会话标识 | 布局操作、标签操作 | `LayoutView`、`TabStrip`、状态栏 |
| `panels` | 三块面板的可见性、视图列表、激活视图、尺寸、工具栏状态 | 面板与视图操作 | `PanelHost`、菜单勾选态 |
| `sessions` | 后端会话快照的只读副本，按标识索引 | 事件 `session:state`、`session:exit` | 标签、会话视图、状态栏 |
| `prefs` | 偏好快照与有效值 | `pref_snapshot`、`prefs:changed` | 全界面 |
| `mem` | 最近一帧内存快照与连续失败计数 | 事件 `app:mem` | 状态栏 |
| `ui` | 命令面板、查找条、对话框、通知、拖拽预览 | 交互 | 对应浮层 |

规则：会话状态只有一个来源，前端不回写；布局状态只在前端，按需落盘；两个切片之间不互相引用，跨切片读取走选择器。

**确认对话框（系统原生消息框）**：

确认类对话框（连接删除、分屏关闭、窗口与退出关闭确认）不用页内居中浮层，改为宿主命令 `confirm_dialog` 封装的**系统原生消息对话框**（`tauri-plugin-dialog` 的 `MessageDialog`：Windows 为 MessageBox，macOS 为 NSAlert，Linux 为 GTK 消息框）；连接编辑器、设置、快捷键、主题与快速连接等编辑器类对话框仍为页内浮层。形态与行为固定为五条：

1. **形态与模态**：独立操作系统模态窗口，自带系统标题栏可拖动，父窗口阻塞由系统保证；外观跟随系统主题，不跟随应用明暗主题，作为已知取舍登记（自建主题化窗口的两轮实测分别引入约 3s 的渲染进程创建延迟与 Windows 卡死，见 v1.2 至 v1.4 变更记录）。
2. **应答语义**：命令携带标题、正文与确认、取消两枚按钮的自定义文案，用户点确认返回 `true`，取消、`Esc` 或关闭一律返回 `false`；调用方以 Promise 等待结果。
3. **线程模型**：插件的 `blocking_show` 不允许在主线程调用（会冻结应用），命令用 async 加 `spawn_blocking` 把阻塞等待放到独立线程；等待期间 UI 线程照常泵消息，多个确认请求自然按到达顺序各自阻塞等待，不需要前端排队机制。
4. **权限**：`blocking_show` 全部在 Rust 侧完成，不经插件 JS API，`capabilities/default.json` 无需新增对话框权限；插件仅注册，`windows` 维持 `main` 单值。
5. **内存与体积**：对话框在宿主进程内由系统组件渲染，无额外渲染进程，不计入 WebView 进程组内存。

#### 4.3.2 布局树（CMP-001）

**数据结构**：`split` 与 `group` 两类节点。`group` 持有标签标识数组与激活标签；`split` 持有方向（行或列）、子节点、比例数组。比例是相对权重，渲染时归一化为百分比。

**操作与不变量**：

1. 切分：在目标 `group` 的位置插入一个 `split`，新 `group` 按方向放在前或后；若父节点方向与本次相同，直接把新 `group` 插入父节点的相邻位置，不再多套一层。
2. 关闭分屏：删除叶子；父节点只剩一个孩子时用该孩子替换父节点；根被删空时创建一个空 `group`，界面显示「拖入标签或新建会话」。
3. 移动标签：从原分屏标签数组移除，插入目标分屏的指定位置；原分屏变空即按上一条关闭。
4. 比例归一：每个比例夹在 0.1 至 0.9，再按总和归一；拖动分隔条只改相邻两个比例。
5. 焦点循环：按深度优先顺序遍历 `group`，焦点在最后一个时回到第一个。
6. 拖拽落点：目标分屏内缘 22% 为切分区，按落点在左、右、上、下生成对应方向；中间区域为并入标签条，按横向位置计算插入序号；拖拽期间只画预览，不修改树。
7. 深嵌套：切分、遍历与命中计算一律用显式栈，不递归；不对层数设上限（FR-013），极深嵌套导致窗格过窄时只保证分隔条可拖回，不额外阻断切分。节点结构非法（`split` 少于两个孩子、比例数量不匹配、标签引用不存在）时整份重建为空 `group`，并写一条 warn 日志。

**渲染**：节点按树递归渲染组件，节点级记忆化，只有比例或子节点变化的分支重渲染。标签切换只改可见性，不销毁终端实例。

**标签条细节**：非激活标签收到输出时，在状态点右下角叠加一个活动圆点，圆点用绝对定位绘制、不占布局宽度，出现与消失都不改变标签宽度与相邻位置；会话的 `algo_risk` 非空时，在标签标题后显示风险图标，悬浮列出被启用的算法名；`suspect` 为真时状态点由实心改为空心环、颜色不变，悬浮说明「已连续 3 个周期以上未收到对端数据，可在标签右键菜单中重新连接」，说明只陈述事实与去处，不含按钮。

**标签右键菜单**：按出现顺序为「重新连接」（`session.reconnect`，`Ctrl+Shift+R`）、「在新窗口打开」（`win.move-tab-to-new-window`，无键位）、「重命名标签…」、「向左 / 向右 / 向上 / 向下分屏并复制此会话」、「关闭标签」（`Ctrl+Shift+W`）、「关闭此分屏的其他标签」。所有键位提示一律读注册表，不在菜单里写死字符串。「重新连接」在 `exit=remote-abnormal`、`failed` 或 `suspect` 时可用，其余状态置灰；它是断开、失败与可疑三种状态的统一重连入口，走 `session_reconnect`，重连失败只更新标签提示，不弹模态框。`exit=remote-normal` 的标签保留为已结束，同样可重连；`exit=user` 由用户操作触发，不需要重连入口。

#### 4.3.3 终端视图（CMP-002）

**生命周期**：标签首次激活时创建 xterm 实例与插件；切换标签只切可见性；关闭标签销毁实例并通知后端关会话。终端实例创建不早于会话进入 `pty` 相位，避免空实例占用内存；首版为在发起会话前测量窗格尺寸，允许先创建实例再开会话，实例随标签存在、关标签即销毁，不跨标签复用。

**断线提示栏**：`exit=remote-abnormal`、`exit=remote-normal` 与 `failed` 时在窗格顶部显示提示栏，写清原因与错误码，并提供「重新连接」与「关闭」两个按钮；两处按钮与标签右键菜单指向同一动作，不新增语义。首版按 OWNER 要求提供按钮（早期版本曾规定「只提示、不放按钮」，本次改回）。

**远端正常结束**：收到 `session:exit` 且 `exit=remote-normal`（远端 shell 退出，用户输入 `exit` 或按 `Ctrl+D`）时，标签保留并显示「已结束」，历史输出仍可查看，提示栏提供「重新连接」与「关闭」；首版不做自动关闭，也不提供自动关闭配置（NV-005）。标签最终仍由用户关闭，分屏与窗口的空状态按 FR-013 在最后一个标签被关闭时出现。

**装配**：

- 选项：字体族、字号、行高、字重、连字、光标闪烁来自偏好有效值；`scrollback` 等于当前热区行数；主题取终端配色。首版字体、字号与回滚行数取固定默认值，偏好接入随 S9 落地。
- 插件：`fit` 负责尺寸，`search` 负责查找，`unicode11` 负责字宽；渲染器在 Windows 与 macOS 用 WebGL，Linux 用 DOM，上下文丢失时回退 DOM 并提示一次。
- 尺寸：`ResizeObserver` 触发 → `fit` 计算列行 → 80ms 去抖 → `session_resize`；列行下界为 1。

**输出消费**：Channel 帧按 10 字节帧头解析，校验版本与序号；每帧从待写队列取不超过 128KB 写入终端，写完在下一帧 `requestAnimationFrame` 里发累计 `term_ack`；待写队列超过 1MB 时停止 ack，把压力回传后端。

**输入**：`onData` 直接发 `term_input`，不合并。输入法组合期间（`compositionstart` 至 `compositionend`）不拦截按键，全部交给终端；`Ctrl+C` 有选区时复制并清除选区，无选区时下发中断。

**其它交互**：查找条用 `search` 插件高亮全部命中并逐个跳转；滚轮按行滚动，`Shift+PageUp` 与 `Shift+PageDown` 翻页，`Ctrl+Home` 到顶——这三个由 xterm 原生处理，不下发远端，也不进动作注册表；滚到底部恢复跟随，向上滚动即停止跟随；粘贴多行时按偏好决定是否确认，确认框显示行数；编码切换时先清屏再等后端重放，重放期间显示进度条。

#### 4.3.4 动作、按键与菜单（CMP-003）

**注册表**：每个动作一条描述，字段见领域模型。动作标识按「域名.动作名」命名，域取 `app`、`win`、`session`、`term`、`view`、`split`、`conn`、`sftp`、`tun`、`pref`、`cfg`、`help`。注册表在模块加载时构建一次，导出为只读数组，运行时不再增删；连接、快捷命令、终端主题、界面缩放档位这类动态条目在命令面板里按数据生成，不进入注册表。

下表是动作清单的唯一来源：标题键统一为 `action.<动作 ID>`，`keybindings.json` 只存动作 ID 与组合键，不存标题；`default_combos` 为空表示不设出厂绑定，只能从菜单、右键或命令面板进入。

| 动作 ID | 菜单 / 子菜单 | 默认键位 | 作用域 | 启用条件 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `app.quit` | 文件 / — | 无 | 全局 | 始终 | 有活动会话时先弹退出确认 |
| `app.export-diagnostics` | 帮助 / — | 无 | 全局 | 始终 | 导出诊断包（NFR-025） |
| `app.command-palette` | 视图 / — | `F1`、`Ctrl+Shift+A` | 全局 | 始终 | 打开命令面板；出厂绑定含 `F1`，是唯一同时给两个组合的动作 |
| `win.new-window` | 窗口 / — | 无 | 全局 | 始终 | 新窗口建独立布局根，不复制会话 |
| `win.close-window` | 窗口 / — | `Alt+F4`（Win/Linux）、`Cmd+W`（macOS） | 全局 | 始终 | 有活动会话时二次确认，开关读 `win.confirm_on_close` |
| `win.move-tab-to-new-window` | 标签右键 | 无 | 窗口 | 存在激活标签 | 在新窗口重建同参数会话（架构 4.4），原标签保留 |
| `session.new-tab` | 会话 / — | `Ctrl+Shift+T` | 全局 | 始终 | 打开快速连接对话框，成功后建标签 |
| `session.close-tab` | 会话 / —、标签右键 | `Ctrl+Shift+W` | 窗口 | 存在激活标签 | 用户主动关闭，销毁会话与缓冲 |
| `session.close-other-tabs` | 标签右键 | 无 | 窗口 | 当前分屏标签数大于 1 | 只关闭本分屏内的其它标签 |
| `session.next-tab` | 视图 / 标签 | `Ctrl+Shift+PageDown` | 窗口 | 当前分屏标签数大于 1 | 循环激活 |
| `session.prev-tab` | 视图 / 标签 | `Ctrl+Shift+PageUp` | 窗口 | 当前分屏标签数大于 1 | 反向循环 |
| `session.rename-tab` | 标签右键 | 无 | 窗口 | 存在激活标签 | 只改显示名，不改连接名 |
| `session.reconnect` | 会话 / —、标签右键 | `Ctrl+Shift+R` | 窗口 | 会话处于 `closed`、`failed` 或 `suspect` | 唯一重连入口，走 `session_reconnect` |
| `session.encoding-utf8` | 会话 / 编码 | 无 | 窗口 | 会话处于 `ready` | 勾选态读当前编码 |
| `session.encoding-gbk` | 会话 / 编码 | 无 | 窗口 | 首版不启用（编码仅 UTF-8） | 编码切换恢复后启用 |
| `term.copy` | 编辑 / —、终端右键 | `Ctrl+C` | 终端聚焦 | 存在选区 | 出厂唯一的裸 Ctrl 绑定，语义见 4.3.3 |
| `term.paste` | 编辑 / —、终端右键 | `Ctrl+Shift+V` | 终端聚焦 | 会话处于 `ready` | 多行按偏好确认 |
| `term.find` | 编辑 / — | `Ctrl+Shift+F` | 终端聚焦 | 会话处于 `ready` | 打开查找条 |
| `term.clear` | 编辑 / — | `Ctrl+Shift+K` | 终端聚焦 | 会话处于 `ready` | 只清显示，不影响回滚上限 |
| `term.select-all` | 编辑 / —、终端右键 | 无 | 终端聚焦 | 会话处于 `ready` | 选中当前屏与回滚区 |
| `view.layout-left` | 视图 / — | `Ctrl+Alt+1` | 全局 | 始终 | 勾选态读面板可见性 |
| `view.layout-bottom` | 视图 / — | `Ctrl+Alt+2` | 全局 | 始终 | 同上 |
| `view.layout-right` | 视图 / — | `Ctrl+Alt+3` | 全局 | 始终 | 同上 |
| `view.show-connections` | 视图 / 面板视图 | 无 | 全局 | 面板含该视图或可从隐藏恢复 | 激活连接清单视图 |
| `view.show-sessions` | 视图 / 面板视图 | 无 | 全局 | 同上 | 激活会话视图 |
| `view.show-files` | 视图 / 面板视图 | 无 | 全局 | 同上 | 激活文件视图，无已连接会话时显示空状态 |
| `view.show-sendlog` | 视图 / 面板视图 | 无 | 全局 | 同上 | 激活发送记录视图 |
| `view.show-transfers` | 视图 / 面板视图 | 无 | 全局 | 同上 | 激活传输视图 |
| `view.show-notices` | 视图 / 面板视图 | 无 | 全局 | 同上 | 激活通知视图 |
| `view.toolbar-send` | 视图 / 工具栏 | 无 | 全局 | 始终 | 勾选态为工具栏可见 |
| `view.toolbar-quick` | 视图 / 工具栏 | 无 | 全局 | 始终 | 同上 |
| `view.toolbar-lock` | 视图 / 工具栏 | 无 | 全局 | 至少一条工具栏可见 | 勾选态为已锁定 |
| `view.dock-top` | 视图 / 工具栏 | 无 | 全局 | 至少一条工具栏可见 | 与 `view.dock-bottom` 互斥 |
| `view.dock-bottom` | 视图 / 工具栏 | 无 | 全局 | 至少一条工具栏可见 | 同上 |
| `view.theme-light` | 视图 / 界面主题 | 无 | 全局 | 始终 | 勾选态读 `ui.theme` |
| `view.theme-dark` | 视图 / 界面主题 | 无 | 全局 | 始终 | 同上 |
| `view.theme-auto` | 视图 / 界面主题 | 无 | 全局 | 始终 | 同上 |
| `view.zoom-in` | 视图 / 界面缩放 | 无 | 全局 | 缩放小于 150 | 每次加 10 |
| `view.zoom-out` | 视图 / 界面缩放 | 无 | 全局 | 缩放大于 80 | 每次减 10 |
| `view.zoom-reset` | 视图 / 界面缩放 | 无 | 全局 | 缩放不等于 100 | 回到 100 |
| `split.left` | 视图 / 分屏、分屏右键 | 无 | 窗口 | 存在激活标签 | 复制当前会话到左侧新分屏 |
| `split.right` | 视图 / 分屏、分屏右键 | `Ctrl+Shift+Backslash` | 窗口 | 存在激活标签 | 同上，向右 |
| `split.up` | 视图 / 分屏、分屏右键 | 无 | 窗口 | 存在激活标签 | 同上，向上 |
| `split.down` | 视图 / 分屏、分屏右键 | `Ctrl+Shift+Minus` | 窗口 | 存在激活标签 | 同上，向下 |
| `split.close` | 视图 / 分屏、分屏右键 | `Ctrl+Shift+X` | 窗口 | 分屏数大于 1 | 关闭该分屏及其全部标签 |
| `split.next-focus` | 视图 / 分屏 | `F6` | 窗口 | 分屏数大于 1 | 深度优先循环 |
| `split.prev-focus` | 视图 / 分屏 | `Shift+F6` | 窗口 | 分屏数大于 1 | 反向循环 |
| `split.equalize` | 视图 / 分屏 | 无 | 窗口 | 分屏数大于 1 | 当前层比例归一为均分 |
| `conn.new` | 文件 / — | `Ctrl+Shift+N` | 全局 | 始终 | 打开连接编辑器 |
| `conn.quick` | 文件 / — | `Ctrl+Shift+Q` | 全局 | 始终 | 打开快速连接对话框 |
| `conn.edit` | 连接清单右键 | 无 | 全局 | 选中一条连接 | 打开编辑器 |
| `conn.duplicate` | 连接清单右键 | 无 | 全局 | 选中一条连接 | 名称追加「副本」，凭据不复制 |
| `conn.delete` | 连接清单右键 | 无 | 全局 | 选中一条连接 | 二次确认，连带删凭据 |
| `conn.move-to-group` | 连接清单右键 | 无 | 全局 | 选中一条连接 | 与拖拽移动同一命令 |
| `conn.new-group` | 连接清单右键 | 无 | 全局 | 始终 | 在选中分组下新建 |
| `conn.rename-group` | 连接清单右键 | 无 | 全局 | 选中一个分组 | 同组重名拒绝 |
| `conn.delete-group` | 连接清单右键 | 无 | 全局 | 选中一个分组 | 子项上移，不级联删除 |
| `sftp.upload` | 文件 / 文件传输、文件右键 | 无 | 面板聚焦 | 文件视图激活且所属会话 `ready` | 打开本地文件选择 |
| `sftp.download` | 文件 / 文件传输、文件右键 | 无 | 面板聚焦 | 同上且选中远端文件 | 打开本地目录选择 |
| `sftp.new-folder` | 文件 / 文件传输、文件右键 | 无 | 面板聚焦 | 同上 | 在当前路径新建 |
| `sftp.rename` | 文件右键 | 无 | 面板聚焦 | 选中一个远端条目 | 同目录改名 |
| `sftp.delete` | 文件右键 | 无 | 面板聚焦 | 选中至少一个远端条目 | 目录递归前二次确认 |
| `sftp.refresh` | 文件 / 文件传输 | `F5` | 面板聚焦 | 文件视图激活 | 重新列目录 |
| `sftp.toggle-hidden` | 文件 / 文件传输 | 无 | 面板聚焦 | 文件视图激活 | 勾选态为显示隐藏项，只按运行期记忆 |
| `sftp.chmod` | 文件右键 | 无 | 面板聚焦 | 选中一个远端条目 | 八进制权限输入 |
| `sftp.chown` | 文件右键 | 无 | 面板聚焦 | 选中一个远端条目 | 用户与组输入 |
| `sftp.follow-focus` | 文件 / 文件传输 | 无 | 面板聚焦 | 文件视图激活 | 勾选态为跟随焦点，取消后可手选会话 |
| `pref.open` | 文件 / — | `Ctrl+Shift+Comma` | 全局 | 始终 | 打开设置 |
| `cfg.import` | 文件 / — | 无 | 全局 | 始终 | 逐条校验，跳过项带原因 |
| `cfg.export` | 文件 / — | 无 | 全局 | 始终 | 按字段白名单导出 |
| `help.keys` | 帮助 / — | 无 | 全局 | 始终 | 快捷键一览，出厂不给键位，从菜单或命令面板进入 |
| `help.about` | 帮助 / — | 无 | 全局 | 始终 | 版本、变体、数据目录 |

`tun` 域首版没有动作：隧道规则的增删改在连接编辑器的隧道页完成，运行期不提供单独启停（FR-022），状态栏隧道项只读。

**动作域与菜单的映射**：菜单固定六个，动作域到菜单是「多对一」，同一条目只出现一次，命令面板按域分组展示。三个面板视图、工具栏、界面缩放、界面主题、终端主题这些数据驱动的二级列表不写死条目，由状态或配置生成。

| 动作域 | 一级菜单 | 二级子菜单 | 备注 |
| --- | --- | --- | --- |
| `app` | 文件、帮助 | 无 | 退出在文件末尾，诊断包在帮助 |
| `win` | 窗口 | 无 | 关闭窗口的 `Alt+F4` 由平台注入，macOS 显示 `Cmd+W` |
| `session` | 会话 | 编码 | 标签类动作同时进标签右键菜单 |
| `term` | 编辑 | 无 | 复制、粘贴、查找、清屏、全选 |
| `view` | 视图 | 面板视图、工具栏、标签、界面缩放、界面主题、终端主题 | 终端主题列表由 `themes.json` 生成 |
| `split` | 视图 | 分屏 | 不设一级「分屏」菜单，分屏右键同源 |
| `conn` | 文件 | 无 | 连接的编辑、复制、删除只在连接清单右键出现 |
| `sftp` | 文件 | 文件传输 | 其余条目只在文件面板右键出现 |
| `pref` | 文件 | 无 | 设置 |
| `cfg` | 文件 | 无 | 导入、导出 |
| `help` | 帮助 | 无 | 快捷键一览、关于 |
| `tun` | 无 | 无 | 首版无动作 |

**组合键的规范形式**：注册表、`keybindings.json`、冲突检测与比较全部用这一种写法，只有显示时才本地化；改这一处等于改全部键位，因此在 S6 开工前定死。

- 修饰键固定顺序 `Ctrl`、`Alt`、`Shift`、`Meta`，存在才写，用 `+` 连接，主键放最后。
- 主键按**物理键位**取名（由 `KeyboardEvent.code` 归一），与键盘布局无关：字母 `A` 至 `Z`、主键区数字 `0` 至 `9`、`F1` 至 `F24`、`Up`、`Down`、`Left`、`Right`、`Home`、`End`、`PageUp`、`PageDown`、`Insert`、`Delete`、`Tab`、`Enter`、`Space`、`Escape`、`Backspace`，符号用 `Comma`、`Period`、`Slash`、`Backslash`、`Minus`、`Equal`、`Semicolon`、`Quote`、`BracketLeft`、`BracketRight`、`Backquote`。按物理键位而不是字符，是为了让 `Ctrl+Shift+W` 在 AZERTY 或 Dvorak 布局下仍落在同一个键上。
- 一个组合恰好一个主键；`F1` 至 `F24` 允许不带修饰键，其余组合必须至少带一个修饰键（否则会与普通输入冲突）。
- 字母不区分大小写，`Ctrl+Shift+w` 与 `Ctrl+Shift+W` 归一为同一条；修饰键去重后按固定顺序重排；无法归一（组合键只有修饰键、主键不在表内、按了鼠标中键）时拒绝并提示，不静默丢弃。
- 显示按平台本地化：macOS 上 `Meta` 显示为 `⌘`、`Ctrl` 显示为 `⌃`、`Alt` 显示为 `⌥`，Windows 与 Linux 显示 `Ctrl` / `Alt` / `Shift`；存储形式不随平台变化，跨平台交换 `keybindings.json` 不需要转换。
- 写法示例：`F1`、`Ctrl+Alt+1`、`Ctrl+Shift+Backslash`、`Ctrl+Shift+Minus`、`Ctrl+Shift+PageDown`、`Ctrl+Shift+Comma`。

**按键解析顺序**（从高到低，命中即停）：

1. 输入法组合中（`compositionstart` 至 `compositionend`）：不处理，按键交给终端。
2. 终端聚焦且按下 `Ctrl+C`：有选区则复制并清除选区，无选区则下发中断；不进入后续步骤。
3. 用户自定义绑定：按作用域匹配，优先级为终端聚焦 → 面板聚焦 → 窗口 → 全局，同作用域内取唯一命中项；命中即执行并阻止默认行为。**裸 `Ctrl` 组合在这一步同样生效，应用优先接收，远端收不到该按键。**
4. 终端聚焦且未命中用户绑定、按下不含 `Shift` 与 `Alt` 的 `Ctrl` 组合：原样下发远端（`Ctrl+W` 删词、`Ctrl+V`、`Ctrl+F`、`Ctrl+R`、`Ctrl+A/E/K/U` 等保持 shell 语义）。
5. 出厂绑定：同一套解析，来源不同，只使用 `Ctrl+Shift`、`Ctrl+Alt`、`F1` 至 `F12` 与平台键。
6. 都未命中：交给浏览器与终端默认行为。

**冲突检测**：同一动作内重复组合直接拒绝；跨动作在相同作用域内重复拒绝并指出占用者；机制类冲突（如 `Ctrl+C` 的选区语义）不计入冲突。用户给动作绑定裸 `Ctrl` 组合时弹出一次确认，文案写明「该组合在远端 shell 中通常有既有含义（例如 `Ctrl+W` 删词），绑定后应用优先接收，远端将收不到该按键」，确认后保存生效，取消则回到录制态；这是提示性确认，不阻断合法绑定（FR-032、FR-033）。

**菜单与右键**：菜单模型由注册表按分组生成，二级子菜单在悬停时浮出，移开收起；`enabled_when` 为假的项置灰但不隐藏，便于用户发现能力；勾选项读 `checked_when`。右键菜单按目标类型生成——标签、会话节点、终端选区、文件列表、面板页签、工具栏、分屏——条目同样引用动作标识，不另写回调。

**命令面板**：浮层，归属当前窗口的 `ui` 状态——在哪个窗口唤起就在哪个窗口执行，产物（新标签、新分屏）落在该窗口，不串窗。

| 数据源 | 条目 ID | 命中后 | 不可用时的表现 |
| --- | --- | --- | --- |
| 动作 | `action:<动作 ID>` | 执行该动作；`enabled_when` 为假只置灰 | 置灰并显示原因，光标不停留 |
| 连接 | `conn:<连接 ID>` | 在当前窗口的焦点分屏开标签（等价单击连接清单） | 连接被删除时整条不出现，不做灰项 |
| 快捷命令 | `snippet:<命令 ID>` | 发送到「当前聚焦会话」，语义与点击工具栏按钮相同（原样写入、不追加换行） | 无聚焦会话或会话不在 `ready` 时置灰并说明 |
| 设置项 | `setting:<设置项 ID>` | 打开设置并定位到该条目、滚到可视区并高亮 2s | 条目不适用（如平台不支持）时不出现 |

输入做子序列模糊匹配，排序按「前缀命中 → 词边界命中 → 子序列命中 → 最近使用」；上下键移动、回车执行、`Esc` 关闭；每项右侧显示首个快捷键（无键位的动作不显示，不留空白占位）。四个数据源同时参与排序，不分组折叠；`最近使用` 只记动作与连接两类，运行期记忆、不落盘。


#### 4.3.5 面板、视图与工具栏（CMP-001、CMP-005）

**面板**：三块容器（左、右、底），各自持有视图数组与激活项。视图在同一时刻只属于一块面板；移动视图时先从原面板移除，原面板为空则隐藏；关闭最后一个视图时面板保留为空并显示空态，可从头部菜单「添加视图」重新加入，用户也可随时隐藏空面板，重新显示时恢复本次运行内的上次尺寸。视图内部状态（文件面板的隐藏项开关、是否跟随焦点、当前路径，发送记录的范围选择）与面板尺寸一样只按运行期记忆，不落盘；重启后回到配置默认值（如 `file.show_hidden`）。

**六类视图与标识**（视图 ID 是前端常量，出现在 `view.show-*` 动作、面板头部菜单与运行期状态里，不落盘）：

| 视图 ID | 名称 | 面板头部图标语义 | 依赖 |
| --- | --- | --- | --- |
| `connections` | 连接清单 | 分组树与连接，单击即连 | 配置仓储 |
| `sessions` | 会话 | 全局会话列表，点击定位标签 | 会话快照 |
| `files` | 文件 | SFTP，跟随聚焦会话 | 会话 + SFTP |
| `sendlog` | 发送记录 | 每次发送一条，可筛范围 | 命令发送 |
| `transfers` | 传输 | 活动与历史两段 | SFTP |
| `notices` | 通知 | 应用级提示，可清空 | 全局通知 |

**出厂归属**：`connections`、`sessions`、`files` 归左面板（激活 `connections`，宽 264px）；`transfers` 归右面板（宽 250px）；`sendlog`、`notices` 归底部面板（激活 `sendlog`，高 180px）。右与底部默认隐藏，因此 `view.show-transfers`、`view.show-sendlog`、`view.show-notices` 在首次唤起时把相应面板显示出来——这是「面板含该视图或可从隐藏恢复」这条启用条件的实际含义，视图不因为面板隐藏而失联。

**头部四项操作分两类**：切换（`view.show-*`）与显隐（`view.layout-*`）是注册表里的动作，可绑键、进命令面板、在菜单里出现；**移动与关闭视图是视图级参数化操作**（移动到左/右/底部、关闭当前视图），只在面板头部菜单与视图页签右键出现，不进注册表——它们需要「目标面板」这个参数，硬塞进注册表会派生成 6 个视图 × 3 块面板 + 6 条关闭共 24 条动作，把快捷键与命令面板都撑坏。关闭视图只把视图从面板移除，视图本身仍在，可用 `view.show-*` 恢复到上次归属的面板。

**默认布局**（出厂值，不随上次退出变化）：左面板可见、宽 264px，按「出厂归属」持有三个视图且激活连接清单；右面板（传输）与底部面板（发送记录、通知）隐藏；两条工具栏可见、锁定、停靠底部，顺序为命令发送在上、快捷命令在下；窗口 1280×800 居中；界面主题取 `ui.theme` 的默认值 `auto`（跟随系统）。原型截图里的暗色只用于展示，不作为默认值。

**各视图的交互要点**：

- 连接清单：两級以上分组树，支持搜索、折叠、拖拽移动、右键菜单；单击连接即发起会话；空状态给出「新建连接」与「快速连接」两个入口。
- 会话：全局会话列表，显示连接名、用户、状态色与隧道数；点击定位到对应标签，不做多选。
- 文件：SFTP 面板，跟随聚焦会话；取消跟随后用下拉框固定会话；路径栏可编辑跳转。
- 发送记录：每次发送一条，含时间、范围、命令首行、结果标记；范围选全部时按一条汇总，失败项逐条列出会话名与原因；可疑会话以「可疑 N」计数标注，悬停在计数上列出会话名。
- 传输：活动与历史两段，显示进度、速度、剩余时间与取消按钮；失败项提供续传。
- 通知：应用级提示，按时间倒序，可清空；错误类通知带错误码与建议动作。

**焦点归属**（决定快捷键作用域与「当前聚焦会话」，只有一处判定，标签条、面板、快捷命令都读它）：

| 项 | 规则 |
| --- | --- |
| 焦点区域 | 运行时只记一个 `focus` 值：`pane`（窗格区）、`panel:left`、`panel:right`、`panel:bottom`、`toolbar`、`dialog`、`none`；任一时刻只有一个，切窗口时按窗口各记一份 |
| 派生「焦点分屏」 | 焦点为 `pane` 时取 `layout` 里记的焦点分屏；焦点在其他区域时焦点分屏不变，仍指向上次聚焦的窗格 |
| 派生「当前聚焦会话」 | 焦点分屏的激活标签对应的会话；与焦点是否在面板无关——文件面板、快捷命令栏都按它取会话，因此「点了文件面板再点快捷命令」仍作用于同一个会话 |
| 作用域判定 | `全局` 不看焦点，作用对象默认取当前前台窗口（多窗口下不广播到其他窗口）；`窗口` 看窗口是否在前台；`终端聚焦` 要求焦点为 `pane`；`面板聚焦` 要求焦点是任意 `panel:*`，并在 `enabled_when` 里用「文件视图激活」这类条件再收窄到具体面板 |
| 焦点丢失 | 窗口失焦时 `focus` 置 `none`，不发 `session_resize`，回来时恢复上次值；对话框打开期间焦点恒为 `dialog`，其下所有会话类快捷键不触发 |

**工具栏**：两条占满整行的工具栏，每行左侧显示栏目名（命令发送栏、快捷命令栏），其余为内容；显隐、顺序、锁定与停靠由布局状态持有，只按运行期记忆。整块默认停靠底部并锁定，顺序为命令发送在上、快捷命令在下；停靠顶部时位于菜单栏下方，停靠底部时位于状态栏上方。锁定时标题不可拖，解锁后拖动标题互换上下顺序；行高 28px、控件 20px，边距取最小可读值；快捷命令过多时在工具栏内横向滚动，不压缩终端区域。任一栏右键弹出菜单，列出两栏的显示勾选、锁定与停靠，与「视图 › 工具栏」同源；两行都隐藏时整块收缩为零高，可从同一菜单恢复且顺序不变。命令发送栏末尾另有展开按钮：展开后输入区以浮层向上（停靠底部时）或向下（停靠顶部时）放大到 150px，焦点移出工具栏或按 `Esc` 即收回，文本保留，不改变终端尺寸。发送框内右键弹出应用自己的文本菜单（复制、剪切、粘贴、全选），不复用 WebView2 默认菜单——该默认菜单在应用内不可用；点选该菜单期间不收回展开区，操作完成后焦点回交输入框。

**快捷命令的发送语义**：点击按钮把 `content` 原样写入当前聚焦会话，**不追加换行**——要它直接执行，由用户在内容末尾自带换行；无聚焦会话或会话不在 `ready` 时按钮禁用并提示原因。命令发送栏的 Enter 走 `session_send_text` 并追加换行，两条路径不共用分支，避免「点一下就把多行脚本跑完」。批量发送（范围为全部会话）由前端按会话循环调用 `session_send_text`，逐条收集失败并聚合成一条发送记录（FR-024），不新增后端命令。

**状态栏**：从左到右固定为——连接状态、编码、终端尺寸、往返时延、隧道计数（已绑定数与规则总数）、分屏序号与总数、当前分屏标签数、终端主题、便携标记、数据目录、总内存。字段无值时显示占位符而不是隐藏，避免宽度跳动。

**总内存项**：只显示合计，格式固定为 MB 保留一位小数（`1024.5 MB` 不换算成 GB）；字段标题为「总内存」，位于状态栏末尾。悬停提示用原生 `title` 承载，内容为「主进程 X.X MB / WebView Y.Y MB（N 个进程）」，不新增浮层组件。数据来自 `useMemStore` 的最近一帧 `app:mem`：`status=unsupported` 显示「不支持统计」；`status=ok` 正常显示并在每次成功后把连续失败计数清零；`status=failed` 时保留上一帧合计并计数，连续 6 次失败后给字段加 `status-item--stale` 置灰，悬停文案改为「内存读取失败」，此后收到 `ok` 立即恢复。尚无任何可用帧时显示占位符，不显示 `0.0 MB`。多窗口各自维护一份只读副本，订阅同一事件，不跨窗口同步计数。

#### 4.3.6 编辑器与对话框（CMP-004）

**设置项索引**（命令面板的「设置项」数据源、设置页搜索、错误码直达三处共用同一份，构建期汇总、运行期只读）：

- 条目 ID：配置项直接取配置键（`term.scrollback`、`sec.kex_algorithms`）；不属于配置的少数条目标 `settings.` 前缀（`settings.keybindings`、`settings.themes`、`settings.about`）。因此「加一个设置」与「加一个配置键」是同一件事，不再维护第二套编号。
- 每条声明四个字段：ID、所属分类（六个之一）、标题与说明的文案键、命中关键词（含同义词，让「滚屏」「回滚缓冲」都能搜到 `term.scrollback`）。
- 汇总时机是构建期：各设置页导出自己的条目声明，汇总成索引表；新增配置键但没有对应声明时构建期断言失败——与 `TP-034` 同一类保护，避免「键加了却搜不到」。
- 错误码到条目的映射只登记「建议动作是去设置里改一项」的码，首版仅 `E-NET-301` → `sec.kex_algorithms`、`sec.ciphers` 所在的安全页算法组；未登记的码不显示直达入口，不猜目的地。
- 命令面板命中设置项与设置页搜索命中走同一定位函数：切到该分类 → 滚到条目 → 高亮 2s，两处不各写一套。
- 配置文件一侧与索引严格对齐（FR-058）：索引里每个配置键在 `config.json` 里就是同名键，反过来文件里的每个已知键都有条目声明，没有「只能从界面改、文件里搜不到」的项。因此文件可以被直接编辑，代价是应用写入采用**整体重写**（`serde_json` 序列化后再原子替换），手写的注释、键序与缩进不保留——这一点在设置页底部与 `README` 各写一句，不假装支持 JSONC（NV-007）。编辑文件后不热加载，重启生效；启动解析失败按 `E-CFG-002` 回退默认值并备份原文件，不让应用因为一个逗号打不开。
- **连接编辑器**：固定外框尺寸，三个页签——基本、隧道、高级。基本页六个字段（名称、主机、端口、用户名、认证方式、分组），备注与颜色放基本页底部；隧道页是可增删的规则表，按类型显示不同字段；高级页四组共十二项（连接 4：连接超时、空闲保活、静默判定周期、登录后执行；认证 4：私钥文件、动态码等待上限、主机密钥校验、密码保存；终端 3：编码、`TERM` 类型、回滚行数；转发 1：转发监听地址），未改动项显示「继承（全局值）」并随设置变化。断线行为不是覆盖项：网络断开一律保留标签与缓冲。切换页签只换内容容器，外框尺寸不变，内容区内部滚动。
- **设置**：六类（外观、终端、快捷键、连接、安全、高级），左侧分类、右侧条目，顶部搜索框；搜索命中定位到分类并把条目滚到可视区并高亮 2s；底部常显一行提示「配置文件：<实际路径>（可直接编辑，保存设置会重写该文件）」，点击在文件管理器中定位。安全页按「密钥交换、主机密钥、加密、消息认证码」四组列出算法，每项标三级（推荐、兼容、已废弃）并默认只勾推荐与兼容；勾选已废弃项时弹确认，逐条列出该算法的已知弱点，确认后该项在列表中带警示标记，并对之后建立的会话生效（存量会话不重协商）。算法清单是全局配置（`sec.*`），连接不存算法字段，只在会话快照里按协商结果带出 `algo_risk`，标签据此显示风险标记——若把算法写进连接配置，同一条连接换台机器就会出现不同行为。
- **快速连接**：解析 `user@host:port`，端口缺省 22，用户缺省取偏好；校验失败就地提示，不关对话框；成功后建临时连接，不写入连接库。
- **快捷命令编辑器**：名称、内容、分组、排序；保存时按危险模式表计算标记，命中时弹二次确认；发送时不确认。

**危险模式表**（`QuickCommand.danger` 的唯一计算依据，只匹配命令正文，不匹配名称与分组）：

| 模式 | 说明 | 匹配规则 |
| --- | --- | --- |
| `rm -rf` | 递归强制删除 | 正则 `rm\s+(-[a-zA-Z]*[rf][a-zA-Z]*\s+)+`，允许参数换序与合并（`-fr`、`-r -f`） |
| `mkfs` | 格式化文件系统 | 正则 `\bmkfs(\.[a-z0-9]+)?\b` |
| `dd` | 裸写设备 | 正则 `\bdd\s+.*\bof=/dev/`，普通 `dd` 到文件不算 |
| `reboot` | 重启 | 正则 `(^|[;&\|]\s*)reboot\b` |
| `shutdown` | 关机 | 正则 `(^|[;&\|]\s*)shutdown\b` |
| `systemctl stop` | 停服务 | 正则 `systemctl\s+stop\b` |

匹配口径固定三条：大小写不敏感；逐行匹配，任意一行命中即整条命令标记为危险；不做变量展开与转义还原，`rm -rf "$DIR"` 仍按字面命中，宁可多提示不漏提示。表内模式是需求给定的六项，新增模式先进本表再落代码。
- **快捷键编辑器**：每行一个动作，右侧是组合键标签，点击进入录制态；`＋` 追加至上限 4 个，`×` 删除；冲突就地标红并拒绝保存；提供重置默认与导入导出。
- **主题编辑器**：前景、背景、光标、选区与 16 色，取色器与十六进制输入双向同步；保存为自定义主题，内置主题只读。具体色值不在本文写死，取令牌文件与主题数据。

#### 4.3.7 样式与令牌

**唯一来源**：`web/src/styles/tokens.css` 是唯一允许出现具体视觉值的文件；组件样式只引用变量，不写十六进制色值、不写像素字号、不写圆角数值。

**令牌分类**：

| 类别 | 变量名 | 说明 |
| --- | --- | --- |
| 背景层级 | `--bg-0` 至 `--bg-4` | 由外到内逐层变化；暗色与亮色各一套 |
| 文本 | `--fg`、`--fg-2`、`--fg-3` | 主文本、次要文本、弱化文本 |
| 边框 | `--bd`、`--bd-2` | 分隔线、控件边框 |
| 强调与语义 | `--ac`、`--ok`、`--warn`、`--err` 及各自的柔和变体 | 选中、成功、警告、错误 |
| 形状 | `--r`、`--shadow` | 圆角与浮层阴影 |
| 字体 | `--font`、`--mono` | 界面字体与等宽字体 |
| 密度 | `--tab-h`、`--bar-h`、`--status-h` | 标签、工具栏、状态栏高度 |
| 终端 | `--t-bg`、`--t-fg`、`--t-cursor`、`--t-sel`、`--t-find`、`--t-find-active`、`--c0` 至 `--c15` | 终端配色，由主题服务覆盖；`--t-find` 与 `--t-find-active` 只用于查找高亮的背景 |

**取用规则**：

1. 具体值以 `docs/prototype/ui-prototype.html` 的 `:root` 为基线，迁移进 `tokens.css` 时一次定稿，之后只改这一个文件。
2. 原型里存在未被使用的旧样式与两套标签高度（分屏内 26px、其它位置 28px），实现以「分屏内标签取 26px、其余标签取 28px」为准，其余未使用样式不迁移。
3. 主题切换只改根节点 `data-theme` 属性，两套变量在同一文件内定义，组件不感知主题。
4. 界面缩放改 `tokens.css` 中密度与字号变量的基准倍率，不改组件内部写死的数值；终端字号独立，不随界面缩放。
5. 新增视觉值必须先加变量再使用；评审时以「组件样式里是否有字面量」为检查项。
6. 终端类令牌（`--t-*`）在 S9 接入终端主题前固定取深色值，界面主题切到 light 时**不反相**：xterm 的查找装饰只改背景、不改文字色，反相会让命中文字与底色都变浅而不可辨认（RV-0003）。查找高亮取 `--t-find` 与 `--t-find-active`，与终端前景的对比度不低于 4.5:1；S9 若把终端前景改为 `--t-fg`，须同步复算并调深当前命中色。

#### 4.3.8 原型映射

| 原型区块 | 实现组件 | 关联章节 |
| --- | --- | --- |
| 菜单栏与二级浮层 | `MenuBar` | 动作、按键与菜单 |
| 左侧、右侧、底部面板与页签 | `PanelHost`、`PanelTabs` | 面板、视图与工具栏 |
| 分屏容器、分屏标签条、分屏关闭按钮 | `LayoutView`、`SlotView`、`TabStrip` | 布局树 |
| 终端区、连接中与断线覆盖层、查找条 | `TerminalView` | 终端视图 |
| 命令发送与快捷命令两条工具栏 | `ToolbarHost` | 面板、视图与工具栏 |
| 状态栏 | `StatusBar` | 面板、视图与工具栏 |
| 命令面板 | `Palette` | 动作、按键与菜单 |
| 连接编辑器、设置、快捷键、主题、快速连接 | `editors/*` | 编辑器与对话框 |
| 通知浮层 | `Toasts` | 应用外壳与状态切片 |
| 右键菜单与子菜单 | `actions/context.ts` | 动作、按键与菜单 |

原型是视觉细节与控件密度的基线；**交互语义、键位、默认值与错误码以本文为准**，两者不一致时先改原型再开工，并在变更记录登记。这条顺序是对早前「交互以原型为准」的修正：原型是演示件，键位与默认值一旦分叉，验收会照截图判错。

## 5 接口契约

命令名、参数字段、事件字段全部 snake_case；ID 在全章连续编号，前端 `gateway.ts` 与宿主注册表按同一份清单生成，启动时比对。编号只保证唯一与连续，不承担分组职责：`API-050` 起为 v0.5 追加的数据面与查询命令，排在表末，按命令名索引。

同步返回与异步回传的分工固定：`session_open`、`session_reconnect`、`conn_quick` 只做参数与目标校验，校验通过即返回标识；连接阶段的失败（网络、认证、主机密钥、算法协商）一律经 `session:state` 的 `error` 字段回传，不在命令返回值里重复，避免同一错误两处语义。

### 5.1 跨层命令

| ID | 命令 | 入参 | 出参 | 错误码 | 幂等 | 说明 |
| --- | --- | --- | --- | --- | --- | --- |
| API-001 | app_info | 无 | 版本、变体、配置目录、数据目录、平台、架构 | 无 | 是 | 只读诊断信息 |
| API-002 | app_quit | 无 | 空 | 无 | 否 | 走正常退出流程，先落布局 |
| API-003 | win_list | 无 | 窗口标识与标题数组 | 无 | 是 | 多窗口共享同一份会话表 |
| API-004 | win_create | 可选几何 | 窗口标识 | E-IPC-001 | 否 | 只建空窗口与布局根；要开会话再调 `session_open`（带窗口标识），本命令不接受连接标识 |
| API-005 | win_close | 窗口标识 | 空 | E-IPC-001 | 是 | 只销毁该窗口的布局根与其中会话 |
| API-006 | win_focus | 窗口标识 | 空 | E-IPC-001 | 是 | 由第二实例转交参数时调用 |
| API-007 | conn_list | 分组标识、查询串 | 连接视图数组 | 无 | 是 | 过滤在内存索引完成 |
| API-008 | conn_get | 连接标识 | 连接完整结构 | E-CFG-002、E-CFG-004 | 是 | 用于编辑器回填；条目不存在返回 `E-CFG-004` |
| API-009 | conn_save | 连接结构、是否新建 | 连接标识 | E-CFG-003、E-CFG-004 | 否 | 校验失败返回字段级错误 |
| API-010 | conn_delete | 连接标识、是否同时删凭据 | 空 | E-CFG-003、E-CRED-003 | 否 | 先删配置再删凭据 |
| API-011 | conn_move | 连接标识、目标分组、插入位置 | 空 | E-CFG-003 | 否 | 跨组拖拽与排序共用 |
| API-012 | conn_duplicate | 连接标识 | 新连接标识 | E-CFG-003 | 否 | 名称追加「副本」，凭据不复制 |
| API-013 | conn_recent | 条数上限 | 连接视图数组 | 无 | 是 | 按最近使用时间倒序 |
| API-014 | conn_quick | `user@host:port` 文本、可选覆盖项 | 会话标识 | E-IPC-001 | 否 | 文本解析失败同步报错；不写入连接库，连接过程错误经事件 |
| API-015 | session_open | 连接标识或临时目标、窗口标识、分屏标识 | 会话标识 | E-IPC-001 | 否 | 立即返回会话标识；后续失败经 `session:state` 的 `error` 回传（码见错误码表） |
| API-016 | session_close | 会话标识 | 空 | E-IPC-001 | 是 | 幂等：已关闭视为成功 |
| API-017 | session_reconnect | 会话标识 | 新会话标识 | E-IPC-001 | 否 | 同标签内重建，缓冲保留；连接过程错误经事件 |
| API-018 | session_list | 无 | 会话快照数组 | 无 | 是 | 后端权威状态 |
| API-019 | session_send_text | 会话标识、文本、是否追加换行 | 空 | E-NET-302 | 否 | 命令发送与快捷命令共用；按会话当前编码转码后写入，空文本不写 |
| API-020 | session_resize | 会话标识、列、行 | 空 | E-IPC-001 | 是 | 列行不小于 1 |
| API-021 | session_set_encoding | 会话标识、编码 | 空 | E-IPC-001 | 否 | 触发重放，重放完成发事件 |
| API-022 | session_auth_reply | 会话标识、质询标识、应答数组 | 空 | E-AUTH-201 | 否 | 按轮提交，顺序敏感 |
| API-023 | session_hostkey_reply | 会话标识、质询标识、是否接受、是否记住 | 空 | E-HOST-004 | 否 | 拒绝则连接终止 |
| API-024 | session_cancel | 会话标识 | 空 | 无 | 是 | 中止未完成的连接流程 |
| API-025 | term_input | 会话标识、字节串 | 空 | E-NET-302 | 否 | 不参与批合并；字节原样写入，不做编码转换 |
| API-026 | term_ack | 会话标识、序号、累计字节数 | 空 | 无 | 是 | `序号` 为已确认的最大批序号，`累计字节数` 为该点之前的总字节；乱序或回退的 ack 直接忽略 |
| API-027 | tun_apply | 会话标识 | 规则状态数组 | E-TUN-001、E-TUN-002、E-TUN-003、E-TUN-004 | 否 | 会话就绪后由宿主调用 |
| API-028 | tun_list | 会话标识 | 规则状态数组 | 无 | 是 | 状态栏计数来源 |
| API-029 | sftp_list | 会话标识、路径、是否显示隐藏项 | 目录项数组 | E-FILE-001、E-FILE-003、E-FILE-006 | 是 | 目录在前，同类按名称升序 |
| API-030 | sftp_mkdir | 会话标识、路径 | 空 | E-FILE-001、E-FILE-003 | 否 | 已存在时报路径冲突 |
| API-031 | sftp_rename | 会话标识、原路径、新路径 | 空 | E-FILE-001、E-FILE-003 | 否 | 同目录内改名与跨目录移动共用 |
| API-032 | sftp_delete | 会话标识、路径、是否递归 | 空 | E-FILE-001、E-FILE-003、E-FILE-005 | 否 | 非空目录未递归时拒绝 |
| API-033 | sftp_chmod | 会话标识、路径、权限位 | 空 | E-FILE-001、E-FILE-003 | 是 | 八进制权限 |
| API-034 | sftp_chown | 会话标识、路径、用户、组 | 空 | E-FILE-001、E-FILE-003 | 是 | 无权限由服务端拒绝 |
| API-035 | sftp_transfer_start | 会话标识、方向、本地路径、远端路径、是否续传 | 传输标识 | E-FILE-001、E-FILE-002、E-FILE-006 | 否 | 立即返回，进度走事件 |
| API-036 | sftp_transfer_cancel | 传输标识 | 空 | E-IPC-001 | 是 | 已结束视为成功 |
| API-037 | sftp_transfer_list | 可选会话标识 | 传输任务数组 | 无 | 是 | 含历史与活动 |
| API-038 | cfg_read | 无 | 配置快照 | E-CFG-002 | 是 | 启动后前端拉一次 |
| API-039 | cfg_write | 局部补丁 | 配置快照 | E-CFG-003、E-CFG-004 | 否 | 按域合并，未知字段保留 |
| API-040 | cfg_export | 目标路径 | 空 | E-CFG-003 | 否 | 字段白名单，不含凭据 |
| API-041 | cfg_import | 源路径、合并模式 | 导入报告 | E-CFG-004 | 否 | 逐条校验，跳过项带原因 |
| API-042 | pref_snapshot | 无 | 偏好快照与有效值 | 无 | 是 | 首次渲染前必须返回 |
| API-043 | pref_update | 局部补丁 | 新快照 | E-CFG-003 | 否 | 部分键需重启生效 |
| API-044 | pref_reset | 键数组 | 新快照 | E-CFG-003 | 是 | 空数组表示全部重置 |
| API-045 | cred_store | 连接标识、凭据类型、密文 | 空 | E-CRED-001、E-CRED-004 | 否 | 明文只在内存与钥匙串之间传递 |
| API-046 | cred_delete | 连接标识、凭据类型 | 空 | E-CRED-001、E-CRED-003 | 是 | 条目不存在视为成功 |
| API-047 | cred_exists | 连接标识、凭据类型 | 布尔 | E-CRED-001 | 是 | 只查存在性，不读密文 |
| API-048 | diag_export | 目标路径 | 空 | E-CFG-003 | 否 | 导出前提示内容范围 |
| API-049 | diag_set_log_level | 级别 | 空 | E-IPC-001 | 是 | 运行期生效 |
| API-050 | group_create | 父分组标识（空为根）、名称、插入位置 | 分组标识 | E-CFG-003、E-CFG-005 | 否 | 同级重名拒绝；父分组不存在时报字段级错误 |
| API-051 | group_rename | 分组标识、新名称 | 空 | E-CFG-005 | 是 | 同级重名拒绝，不改子项归属 |
| API-052 | group_delete | 分组标识 | 空 | E-CFG-005 | 是 | 子分组与连接上移到父级，不级联删除 |
| API-053 | group_move | 分组标识、新父标识（空为根）、插入位置 | 空 | E-CFG-005 | 否 | 移到自己的子孙下时报成环 |
| API-054 | snippet_list | 可选分组 | 快捷命令数组 | 无 | 是 | 按分组与 `order` 排序 |
| API-055 | snippet_save | 快捷命令结构、是否新建 | 快捷命令标识 | E-CFG-003、E-CFG-004 | 否 | 保存时计算 `danger`；名称非空、同组不重名 |
| API-056 | snippet_delete | 快捷命令标识 | 空 | E-CFG-003 | 是 | 已删除视为成功 |
| API-057 | snippet_reorder | 标识、目标分组、插入位置 | 空 | E-CFG-003 | 否 | 跨组拖拽与排序共用 |
| API-058 | theme_list | 无 | 主题数组（含 `builtin` 标记） | 无 | 是 | 内置在前，自定义按名称排序 |
| API-059 | theme_save | 主题结构、是否新建 | 主题标识 | E-CFG-003、E-CFG-004 | 否 | 16 色必须齐全且色值合法；内置主题只读 |
| API-060 | theme_delete | 主题标识 | 空 | E-CFG-003、E-CFG-004 | 是 | 内置主题拒绝删除；删除当前主题时回落到默认主题 |
| API-061 | key_list | 无 | 用户绑定数组（含 `stale` 标记） | 无 | 是 | 只返回用户绑定，默认值由前端按注册表合并 |
| API-062 | key_save | 动作标识、组合键数组 | 空 | E-CFG-003、E-CFG-004 | 否 | 上限 4；格式非法或同作用域重复拒绝；空数组合法，表示显式不绑定 |
| API-063 | key_reset | 动作标识数组（空表示全部） | 空 | E-CFG-003 | 是 | 删除对应记录，恢复出厂绑定 |
| API-064 | ssh_list_keys | 无 | 候选私钥数组：路径、显示名、算法、位长、是否加密、是否可读 | 无 | 是 | 只读 `~/.ssh` 首 200 字节，不解析私钥主体；目录不可读时返回空数组并发 notice |
| API-065 | ssh_forget_host | 主机、端口 | 删除行数 | E-HOST-005 | 否 | 按 `[host]:port` 与哈希行匹配删除，整文件原子替换 |
| API-118 | confirm_dialog | 标题、正文、确认文案、取消文案 | 布尔值（`true` 为确认，`false` 为取消或关闭） | E-IPC-001 | 否 | 弹系统原生确认消息框；宿主经 async 加 `spawn_blocking` 在独立线程等待，机制见 4.3.1 |

### 5.2 事件

| ID | 事件 | 载荷 | 触发 | 说明 |
| --- | --- | --- | --- | --- |
| API-066 | session:state | 会话标识、相位、界面态、结束类型、错误对象、算法风险数组、连接可疑标记 | 相位迁移或可疑标记变化 | 标签、会话视图、状态栏同源；算法风险在握手完成后随首个事件下发 |
| API-067 | session:exit | 会话标识、结束类型、结束原因 | 会话进入已关闭 | `结束类型` 取 `user`、`remote-normal`、`remote-abnormal`、`error`；四种取值都保留标签与缓冲，标签只由用户关闭，`remote-normal` 时标签显示「已结束」 |
| API-068 | session:auth-prompt | 会话标识、质询标识、名称、说明、提示项数组 | 服务端发起质询 | 应答走 `session_auth_reply` |
| API-069 | session:hostkey-prompt | 会话标识、质询标识、主机、端口、算法、指纹、是否变更 | 未知主机或指纹变化 | 应答走 `session_hostkey_reply` |
| API-070 | tunnel:state | 会话标识、规则标识、状态、绑定地址、错误对象 | 规则状态迁移 | 只影响该规则 |
| API-071 | transfer:progress | 传输标识、已传字节、总字节、速度 | 每 100ms 节流 | 总字节未知时为 -1 |
| API-072 | transfer:state | 传输标识、状态、错误对象 | 任务状态迁移 | 失败保留续传入口 |
| API-073 | conn:changed | 变更类型、受影响标识数组 | 连接与分组增删改 | 前端刷新列表与菜单动态项 |
| API-074 | prefs:changed | 偏好快照 | 偏好更新或系统主题变化 | 主题切换即时生效 |
| API-075 | app:notice | 级别、文案、错误码、建议引用 | 需要用户知晓的事件 | 通知视图与浮层共用 |
| API-076 | term:replay | 会话标识、已完成行数、总行数 | 编码切换重放 | 完成后前端清进度条 |
| API-116 | app:mem | 内存快照：`status`、`platform_supported`、`self_bytes`、`webview_bytes`、`total_bytes`、`process_count`、`sampled_at_ms` | 每 5 秒采样成功或失败；启动后首帧；全部窗口最小化/隐藏时暂停，恢复可见立即推送 | 字节为单位；`status` 取 `ok`、`failed`、`unsupported`；状态栏只消费本事件，不轮询进程 |
| API-119 | （已撤销） | — | — | v1.4 起确认类对话框改走系统原生消息框，本事件随自建对话框窗口一并撤销，编号不再复用 |

### 5.3 核心层接口

| ID | 签名 | 入参 | 出参 | 错误码 | 不变量 |
| --- | --- | --- | --- | --- | --- |
| API-077 | `SessionEngine::open` | 连接参数、偏好有效值 | 会话句柄 | E-IPC-001 | 返回即已建邮箱与缓冲区，连接异步推进；连接阶段失败经 `session:state` 回传 |
| API-078 | `SessionEngine::close` | 会话标识 | 空 | E-IPC-001 | 幂等；返回前释放隧道、传输与原文环 |
| API-079 | `SessionEngine::send_input` | 会话标识、字节串 | 空 | E-NET-302 | 不缓冲，不会重排输入 |
| API-080 | `SessionEngine::resize` | 会话标识、列、行 | 空 | E-IPC-001 | 列行不小于 1，超界夹到边界 |
| API-081 | `SessionEngine::set_encoding` | 会话标识、编码 | 空 | E-IPC-001 | 重放期间不接收新输入 |
| API-082 | `SessionEngine::reconnect` | 会话标识 | 新会话标识 | E-IPC-001 | 原会话先关闭再新建，标签不变；新连接的失败经事件回传 |
| API-083 | `SessionEngine::snapshot` | 无 | 会话快照数组 | 无 | 返回按创建序排列 |
| API-084 | `SessionEngine::auth_reply` | 会话标识、质询标识、应答数组 | 空 | E-IPC-001、E-AUTH-201 | 质询标识不匹配时拒绝，不改变相位 |
| API-085 | `SessionEngine::hostkey_reply` | 会话标识、质询标识、是否接受、是否记住 | 空 | E-IPC-001、E-HOST-004 | 拒绝即终止握手；记录写入失败不阻断本次连接 |
| API-086 | `SessionEngine::cancel` | 会话标识 | 空 | 无 | 幂等；会话已终止时直接返回 |
| API-087 | `SessionEngine::send_text` | 会话标识、文本、是否追加换行 | 空 | E-NET-302 | 按会话当前编码转码后写入；空文本不写 |
| API-088 | `SshTransport::connect` | 主机、端口、算法策略、超时 | 连接句柄 | E-NET-001、E-NET-002、E-NET-003 | 只建 TCP 并开始握手；握手结果（`E-NET-101`、`E-NET-301`）与主机密钥请求（`E-HOST-001` 至 `E-HOST-003`）经回调交回引擎，由引擎推进相位 |
| API-089 | `SshTransport::authenticate` | 连接句柄、认证配置、凭据提供者 | 认证结果 | E-AUTH-001、E-AUTH-002、E-AUTH-003、E-AUTH-004、E-AUTH-201、E-AUTH-202 | 只在握手完成后调用；失败不写凭据；主机密钥类错误不在此出现 |
| API-090 | `SshTransport::open_pty` | 连接句柄、`TERM`、列、行 | 通道句柄 | E-NET-101 | 通道打开失败时连接仍可关闭 |
| API-091 | `SshTransport::write` | 通道句柄、字节串 | 空 | E-NET-302 | 写入长度等于返回，部分写由上层重试 |
| API-092 | `SshTransport::resize` | 通道句柄、列、行 | 空 | E-NET-302 | 列行不小于 1 |
| API-093 | `TunnelManager::apply` | 会话标识、规则数组 | 规则状态数组 | E-TUN-001、E-TUN-002、E-TUN-003、E-TUN-004 | 单条失败不影响其它规则 |
| API-094 | `TunnelManager::release_all` | 会话标识 | 空 | 无 | 幂等；2s 上限等待 |
| API-095 | `FileService::list` | 会话标识、路径、是否隐藏项 | 目录项数组 | E-FILE-001、E-FILE-003、E-FILE-006 | 结果有序，目录在前 |
| API-096 | `FileService::start_transfer` | 会话标识、方向、路径对、是否续传 | 传输标识 | E-FILE-001、E-FILE-002、E-FILE-006 | 同一路径对不并发两个任务 |
| API-097 | `FileService::cancel_transfer` | 传输标识 | 空 | E-IPC-001 | 已结束视为成功 |
| API-098 | `ConfigStore::load` | 数据目录 | 配置快照 | E-CFG-001、E-CFG-002 | 失败返回默认值并保留损坏文件 |
| API-099 | `ConfigStore::save` | 域标识、载荷 | 配置快照 | E-CFG-003、E-CFG-004 | 串行写入，失败不动旧文件 |
| API-100 | `ConfigStore::export` | 目标路径、范围 | 空 | E-CFG-003 | 输出不含凭据字段 |
| API-101 | `CredentialStore::store` | 连接标识、类型、密文 | 空 | E-CRED-001、E-CRED-004 | 成功后配置引用才可写 |
| API-102 | `CredentialStore::delete` | 连接标识、类型 | 空 | E-CRED-001、E-CRED-003 | 条目不存在视为成功 |
| API-103 | `PrefsService::snapshot` | 无 | 全局值与有效值 | 无 | 返回不可变快照 |
| API-104 | `PrefsService::update` | 补丁 | 新快照 | E-CFG-003、E-CFG-004 | 越界值夹到边界并记日志 |
| API-105 | `ReplayRing::append` | 会话标识、原始字节 | 空 | 无 | 固定 4MB 先进先出；不落盘、不进日志 |
| API-106 | `ReplayRing::snapshot` | 会话标识 | 原始字节区间与首行号 | 无 | 只读，供编码切换重放；返回不跨会话 |
| API-107 | `KeyDiscovery::list` | 无 | 候选私钥数组 | 无 | 只读 `~/.ssh` 首 200 字节，不解析私钥主体；目录不可读时返回空数组 |
| API-108 | `KnownHosts::forget` | 主机、端口 | 删除行数 | E-HOST-005 | 先写临时文件再原子替换；与追加记录共用单写者队列 |

### 5.4 前端存储与接口

| ID | 名称 | 持有状态 | 读写方 | 持久化 |
| --- | --- | --- | --- | --- |
| API-109 | `useLayoutStore` | 窗口根、布局树、焦点、标签 | 布局与标签操作写；视图与状态栏读 | 不持久化 |
| API-110 | `useSessionStore` | 会话快照只读副本 | 事件写；标签、会话视图、状态栏读 | 不持久化 |
| API-111 | `usePanelStore` | 三面板可见性、视图、尺寸、工具栏 | 面板与视图操作写；菜单勾选读 | 不持久化 |
| API-112 | `usePrefsStore` | 偏好快照与有效值 | `pref_snapshot` 与 `prefs:changed` 写；全界面读 | 由后端持久化 |
| API-113 | `useUiStore` | 命令面板、查找条、对话框、通知、拖拽预览 | 交互写；浮层读 | 不持久化 |
| API-114 | `ipcGateway` | 命令封装、错误归一、超时 | 全界面调用 | 不持久化 |
| API-115 | `termChannel` | 每会话的帧解析、待写队列、ack 位点 | 终端视图读写 | 不持久化 |
| API-117 | `useMemStore` | 最近一帧内存快照与连续失败计数 | 事件 `app:mem` 写；状态栏读 | 不持久化 |

## 6 错误码与配置

### 6.1 错误码表

格式 `E-<类别>-<三位序号>`，类别与分段沿用 `ARCH-0001`。本表是唯一注册表：代码里出现的每个码都在此，新增码先进本表再进代码。

| 码 | 含义 | 触发条件 | 界面映射 | 可恢复 |
| --- | --- | --- | --- | --- |
| E-CFG-001 | 配置迁移失败 | `schema_version` 超出支持范围或迁移步骤抛错 | 启动提示 + 保留旧文件说明 | 否 |
| E-CFG-002 | 配置文件损坏 | JSON 解析失败或结构校验失败 | 通知条 + 已回退默认值 | 是 |
| E-CFG-003 | 配置写入失败 | 磁盘满、只读、改名失败 | 表单底部错误条 | 是 |
| E-CFG-004 | 配置条目无效 | 端口越界、重名、隧道冲突 | 字段级错误 + 拒绝保存 | 是 |
| E-CFG-005 | 分组结构非法 | 分组移入自己的子孙、同级重名、父分组不存在 | 字段级错误 + 拒绝保存 | 是 |
| E-CRED-001 | 钥匙串不可用 | 无 Secret Service、凭据管理器拒绝 | 提示本次手工输入 | 是 |
| E-CRED-002 | 凭据条目不存在 | 读取时条目已被删除 | 提示重新输入密码 | 是 |
| E-CRED-003 | 凭据删除失败 | 钥匙串拒绝删除 | 通知条 + 下次启动补偿 | 是 |
| E-CRED-004 | 凭据写入失败 | 钥匙串拒绝写入 | 表单底部错误条 | 是 |
| E-NET-001 | 连接被拒绝 | 目标端口无监听 | 连接失败卡片 + 检查服务 | 是 |
| E-NET-002 | 连接超时 | TCP 10s 未建立 | 连接失败卡片 + 检查网络 | 是 |
| E-NET-003 | 名称解析失败 | 主机名无解析结果 | 连接失败卡片 + 检查主机名 | 是 |
| E-NET-101 | 握手或 PTY 失败 | 协议错误、服务端拒绝开通道 | 连接失败卡片 + 原因 | 是 |
| E-NET-301 | 无可接受的算法 | 服务端只提供已禁用算法 | 跳转算法设置并高亮 | 是 |
| E-NET-302 | 连接已断开 | 写入时通道已关闭、服务端 EOF | 窗格提示栏（文案 + 重新连接／关闭） | 是 |
| E-AUTH-001 | 认证失败 | 密码或口令错误 | 登录卡片 + 重试 | 是 |
| E-AUTH-002 | 私钥不可用 | 文件不存在、格式错误、权限过宽 | 登录卡片 + 指向私钥路径 | 是 |
| E-AUTH-003 | 私钥口令错误 | 解密失败 | 登录卡片 + 重新输入 | 是 |
| E-AUTH-004 | 认证方式不支持 | 服务端未提供所选方式 | 登录卡片 + 方式建议 | 是 |
| E-AUTH-201 | 认证超时 | 60s 内未完成认证 | 登录卡片 + 重试 | 是 |
| E-AUTH-202 | 认证已取消 | 用户关闭登录卡片 | 静默置为失败 | 是 |
| E-HOST-001 | 需确认主机指纹 | 主机不在已知列表 | 指纹确认对话框，阻断 | 是 |
| E-HOST-002 | 主机密钥已变更 | 指纹与记录不一致 | 阻断对话框 + 移除入口 | 否 |
| E-HOST-003 | 主机已被吊销 | 命中 `@revoked` | 阻断对话框，无继续入口 | 否 |
| E-HOST-004 | 主机记录写入失败 | 文件只读、权限不足 | 通知条，本次连接继续 | 是 |
| E-HOST-005 | 主机记录删除失败 | known_hosts 只读、被占用、原子替换失败 | 阻断对话框常显错误，保持阻断 | 是 |
| E-TUN-001 | 本地端口被占用 | 绑定返回地址占用 | 状态栏隧道项 + 会话内提示 | 是 |
| E-TUN-002 | 本地绑定被拒 | 地址不可用、权限不足 | 状态栏隧道项 + 会话内提示 | 是 |
| E-TUN-003 | 远端转发被拒 | 服务端拒绝 `tcpip_forward` | 状态栏隧道项 + 会话内提示 | 是 |
| E-TUN-004 | 动态转发协商失败 | SOCKS5 版本或命令不支持 | 通知条，仅该连接失败 | 是 |
| E-FILE-001 | 远端无权限 | 服务端返回权限错误 | 文件面板错误条 | 是 |
| E-FILE-002 | 磁盘空间不足 | 写入返回空间不足 | 传输项标红 + 续传入口 | 是 |
| E-FILE-003 | 路径不存在 | 目标被删除或拼写错误 | 文件面板错误条 | 是 |
| E-FILE-004 | 目标是目录 | 删除或覆盖目标是目录 | 确认框说明后继续或取消 | 是 |
| E-FILE-005 | 文件 IO 错误 | 本地或远端读写异常 | 传输项标红 + 续传入口 | 是 |
| E-FILE-006 | SFTP 子系统不可用 | 服务端未启用子系统 | 文件面板整体不可用 + 原因 | 否 |
| E-IPC-001 | 命令参数校验失败 | 反序列化失败、字段越界 | 通知条 + 记日志 | 是 |
| E-IPC-002 | 前端消费停滞 | ack 3s 未到 | 状态栏「输出暂停」 | 是 |
| E-IPC-003 | 命令超时 | 普通命令 5s、连接类 30s 未返回 | 通知条 + 重试入口 | 是 |
| E-IPC-004 | 通道已关闭 | 窗口销毁或会话结束时调用 | 静默忽略 | 是 |
| E-PLAT-001 | 缺少 WebView2 运行时 | 启动检测失败 | 阻断对话框 + `README.txt` 小节 | 否 |
| E-PLAT-002 | 数据目录不可写 | 解析后可写性检查失败 | 回退用户模式 + 显示实际路径 | 是 |
| E-PLAT-201 | 冷区文件不可写（首版不触发） | 分层档位延期，首版无落盘文件；保留该码供后续版本使用 | 通知条 + 降级为不分层 | 是 |
| E-PLAT-202 | 冷区密钥初始化失败（首版不触发） | 同上，首版不生成会话密钥 | 通知条 + 关闭落盘 | 是 |
| E-PLAT-203 | 字体枚举失败 | 系统接口异常 | 通知条 + 回退系统等宽 | 是 |
| E-PLAT-204 | 剪贴板不可用 | 读取或写入被拒 | 通知条，不改选区 | 是 |
| E-PLAT-205 | 会话缓冲区分配失败 | 内存不足，无法创建回滚缓冲或原文环 | 通知条 + 按 1000 行降级 | 是 |
| E-INTL-001 | 内部不变量被破坏 | 布局树结构非法、状态迁移非法 | 通知条 + 记 error 日志 | 是 |
| E-INTL-002 | 会话任务异常终止 | 任务 panic 被看门狗捕获 | 该会话置失败，其余不受影响 | 是 |

### 6.2 配置键表

配置键按域划分，前缀不互相包含；键发布后不复用含义。

| 配置键 | 类型 | 默认值 | 取值范围 | 生效时机 | 归属 |
| --- | --- | --- | --- | --- | --- |
| `app.build_flavor` | 字符串 | 构建注入 | `installer`、`portable` | 启动，只读 | CMP-013 |
| `app.config_dir` | 路径 | 解析结果 | 只读诊断项 | 启动，只读 | CMP-013 |
| `win.confirm_on_close` | 布尔 | `true` | 真、假 | 即时 | CMP-001 |
| `ui.theme` | 字符串 | `auto` | `light`、`dark`、`auto` | 即时 | CMP-014 |
| `ui.zoom` | 整数 | `100` | 80 至 150 | 即时 | CMP-014 |
| `ui.show_tab_close` | 布尔 | `true` | 真、假 | 即时 | CMP-001 |
| `ui.language` | 字符串 | `zh-CN` | `zh-CN` | 启动 | CMP-013 |
| `term.theme` | 字符串 | `graphite` | 内置标识或自定义标识 | 即时 | CMP-014 |
| `term.font_family` | 字符串 | 系统等宽 | 枚举值或自定义族名 | 即时 | CMP-014 |
| `term.font_size` | 整数 | `13` | 8 至 32 | 即时 | CMP-014 |
| `term.line_height` | 浮点 | `1.2` | 1.0 至 2.0 | 即时 | CMP-014 |
| `term.font_weight` | 整数 | `400` | 300、400、500、600 | 即时 | CMP-014 |
| `term.ligatures` | 布尔 | `false` | 真、假 | 即时 | CMP-014 |
| `term.scrollback` | 整数 | `100000` | 1000 至 1000000，首版生效上限 300000 | 新会话 | CMP-002 |
| `term.encoding` | 字符串 | `UTF-8` | `UTF-8`（首版；GBK 恢复切换时再加） | 新会话 | CMP-007 |
| `term.copy_on_select` | 布尔 | `false` | 真、假 | 即时 | CMP-002 |
| `term.confirm_multiline_paste` | 布尔 | `true` | 真、假 | 即时 | CMP-002 |
| `term.term_type` | 字符串 | `xterm-256color` | 非空字符串 | 新会话 | CMP-007 |
| `conn.default_port` | 整数 | `22` | 1 至 65535 | 新建连接 | CMP-011 |
| `conn.timeout_s` | 整数 | `10` | 3 至 120 | 新会话 | CMP-008 |
| `conn.keepalive_s` | 整数 | `60` | 0 至 600，0 为关闭 | 新会话 | CMP-007 |
| `conn.keepalive_silent_cycles` | 整数 | `3` | 1 至 10 | 新会话 | CMP-007 |
| `conn.login_command` | 字符串 | 空 | 任意文本 | 新会话 | CMP-007 |
| `conn.save_password_default` | 布尔 | `true` | 真、假 | 新建连接 | CMP-011 |
| `conn.hostkey_policy` | 字符串 | `ask` | `ask`、`strict` | 新会话 | CMP-008 |
| `conn.auth_prompt_timeout_s` | 整数 | `120` | 30 至 600 | 新会话 | CMP-008 |
| `tun.listen_addr` | 字符串 | `127.0.0.1` | IPv4、IPv6、主机名 | 新会话 | CMP-009 |
| `tun.allow_non_loopback` | 布尔 | `false` | 真、假 | 新会话 | CMP-009 |
| `tun.idle_timeout_s` | 整数 | `600` | 30 至 3600 | 新会话 | CMP-009 |
| `file.show_hidden` | 布尔 | `false` | 真、假 | 即时 | CMP-010 |
| `file.transfer_chunk_kb` | 整数 | `256` | 64 至 1024 | 新传输 | CMP-010 |
| `file.confirm_recursive_delete` | 布尔 | `true` | 真、假 | 即时 | CMP-010 |
| `sec.kex_algorithms` | 字符串数组 | 架构默认清单 | 非空有序清单 | 新会话 | CMP-008 |
| `sec.host_key_algorithms` | 字符串数组 | 架构默认清单 | 非空有序清单 | 新会话 | CMP-008 |
| `sec.ciphers` | 字符串数组 | 架构默认清单 | 非空有序清单 | 新会话 | CMP-008 |
| `sec.macs` | 字符串数组 | 架构默认清单 | 非空有序清单 | 新会话 | CMP-008 |
| `log.level` | 字符串 | `info` | `error`、`warn`、`info`、`debug` | 即时 | CMP-013 |
| `log.max_total_mb` | 整数 | `10` | 5 至 50 | 重启 | CMP-013 |

### 6.3 连接级覆盖项

连接编辑器的「高级」页只允许覆盖下表 12 项，每项对应一个全局键；未改动时序列化为 `None`、界面显示「继承（全局值）」，读取时按「连接值 → 全局值 → 内置默认」求有效值。不在表内的全局键不可按连接覆盖，避免覆盖面板无限膨胀。

「连接超时」只约束 TCP 建连（`conn.timeout_s`）；握手 15s 与认证 60s 是固定值，不进覆盖项，也不单独开键；`conn.auth_prompt_timeout_s` 只约束质询等待，不改变认证总超时。

| 分组 | 覆盖项 | 全局键 | 类型 | 范围 |
| --- | --- | --- | --- | --- |
| 连接 | 连接超时 | `conn.timeout_s` | 整数 | 3 至 120 秒 |
| 连接 | 空闲保活间隔 | `conn.keepalive_s` | 整数 | 0 至 600 秒，0 为关闭 |
| 连接 | 静默判定周期 | `conn.keepalive_silent_cycles` | 整数 | 1 至 10，达到即标记可疑，不断开 |
| 连接 | 登录后执行 | `conn.login_command` | 字符串 | 任意文本，按会话编码发送 |
| 认证 | 私钥文件 | 无全局键，仅连接级 | 路径 | 空表示按默认位置发现 |
| 认证 | 动态码等待上限 | `conn.auth_prompt_timeout_s` | 整数 | 30 至 600 秒 |
| 认证 | 主机密钥校验 | `conn.hostkey_policy` | 枚举 | `ask`（未知主机询问）、`strict`（未知即拒）；不提供自动接受档位 |
| 认证 | 密码保存 | `conn.save_password_default` | 布尔 | 真、假 |
| 终端 | 编码 | `term.encoding` | 枚举 | `UTF-8`（首版；GBK 恢复切换时再加） |
| 终端 | `TERM` 类型 | `term.term_type` | 字符串 | 非空 |
| 终端 | 回滚行数 | `term.scrollback` | 整数 | 1000 至 1000000，首版生效上限 300000 |
| 转发 | 转发监听地址 | `tun.listen_addr` | 字符串 | IPv4、IPv6、主机名 |

### 6.4 本地化文案键

界面文案集中在 `web/src/locales/zh-CN.json`，组件内不写中文字面量。后端 `AppError.message` 只作兜底：前端一律按 `code` 查文案表渲染，文案缺失时才显示 `message` 并写一条 warn 日志。

下表只定命名规则与前缀，不逐条列全：动作标题用 `action.<动作标识>`，错误文案用 `error.<错误码>.message` 与 `.hint`（每个错误码至少一组），界面态用 `state.*`，对话框标题用 `dialog.*`，面板空状态用 `panel.<视图>.empty`，终端区域文案用 `term.<区域>.<项>`（区域取 `menu`、`find` 等，`term.menu.*` 在 S3 已先行使用）。编码时按同一规则补齐，缺键视为该切片未完成；新增规则先写进本节再落代码。

| 键 | 中文 | 用途 |
| --- | --- | --- |
| `action.session.new-tab` | 新建标签 | 动作标题 |
| `action.session.close-tab` | 关闭标签 | 动作标题 |
| `action.session.reconnect` | 重新连接 | 动作标题 |
| `action.split.right` | 向右分屏 | 动作标题 |
| `action.view.layout-left` | 左侧面板 | 动作标题 |
| `action.pref.open` | 设置 | 动作标题 |
| `error.E-AUTH-001.message` | 密码或口令错误 | 错误主文案 |
| `error.E-AUTH-001.hint` | 重新输入密码，本次不会保存 | 建议动作 |
| `error.E-HOST-002.message` | 主机密钥已变更，连接被阻断 | 错误主文案 |
| `error.E-TUN-001.message` | 本地端口已被占用 | 错误主文案 |
| `state.connecting` | 连接中 | 会话状态 |
| `state.connected` | 已连接 | 会话状态 |
| `state.disconnected` | 已断开 | 会话状态 |
| `state.failed` | 失败 | 会话状态 |
| `dialog.connection.title` | 编辑连接 | 对话框标题 |
| `dialog.settings.title` | 设置 | 对话框标题 |
| `panel.connections.empty` | 还没有连接，先新建一条 | 空状态 |
| `status.totalMemory` | 总内存 | 状态栏字段标题 |
| `status.memUnsupported` | 不支持统计 | 平台未实现时的字段值 |
| `status.memFailed` | 内存读取失败 | 连续失败时的悬停提示 |
| `status.memSelf` | 主进程 | 悬停分项 |
| `status.memWebview` | WebView | 悬停分项 |
| `status.memProcesses` | 个进程 | 悬停进程数后缀 |
| `term.find.placeholder` | 在回滚区中查找 | 查找条输入占位 |
| `term.find.case` | 区分大小写 | 查找条大小写开关 |

## 7 测试与联调

本章只定「测什么、怎么验」，不写完整用例；用例在编码阶段随切片落到测试代码。测试要点用 `TP-` 前缀连续编号（从 TP-001 起），切片完成判据、评审留痕与缺陷单引用编号，不临时描述。

### 7.1 测试替身与夹具

| 替身 | 替代对象 | 行为 | 用途 |
| --- | --- | --- | --- |
| 内存凭据仓库 | 系统钥匙串 | 进程内映射，退出即丢，可按类型注入写入或读取失败 | 核心层测试与 CI |
| 假 SSH 服务端 | 真实 sshd | 用 russh 服务端能力，可指定算法集合、认证方式、质询轮数与提示、三类转发、SFTP 子系统 | 快速集成用例与离线联调 |
| 真实 sshd 实例 | 生产 OpenSSH | 本机临时实例（`sshd -f` 指定端口，按用例设 `Ciphers`、`KexAlgorithms`、`MACs`、`HostKey`）或容器；一个用例一套配置 | 算法协商、兼容性、真实 shell 行为 |
| 临时数据目录 | 用户配置目录 | 每个用例一个临时目录，结束后删除；可置为只读 | 配置、原文环、写入失败路径 |
| 可暂停时钟 | 系统时间 | 后端用 `tokio::time::pause` 快进；前端用 `vi.useFakeTimers` | 超时、保活、节流、24 小时清理 |
| 假输出通道 | Tauri Channel | 内存帧队列，ack 由用例手动触发或延迟，可观察批次大小与间隔 | 背压、停滞、丢帧检测 |
| 假平台能力 | WebView、字体、剪贴板、主题 | 固定返回值与可触发事件 | 宿主层与主题跟随测试 |
| 假内存采样源 | Windows 进程枚举与工作集读取 | 注入固定进程列表与每 PID 字节数，可切换 `ok` / `failed` / `unsupported`，可按序列返回连续失败后恢复 | 归属求和、失败计数与置灰 |
| 假 SFTP 根 | 远端文件系统 | 临时目录映射为远端根，支持只读、空间不足、断连与慢速注入 | 传输、续传、递归删除测试 |

### 7.2 测试层级

| 层级 | 范围 | 工具 | 通过判据 |
| --- | --- | --- | --- |
| 单元 | 模型校验、迁移、known_hosts 匹配、批次聚合与信用窗口、状态迁移、编解码、布局树、按键解析、动作注册表、SOCKS5 握手、配置合并、内存快照格式化与失败计数 | `cargo test`、`vitest` | 核心层行覆盖率不低于 70%；错误分支与边界值全覆盖，缺失即视为未完成 |
| 集成 | 连接、认证、质询、PTY、背压、三类转发、SFTP 传输、原文环重放、内存守卫、内存采样与暂停 | `cargo test --test` + 假 SSH 服务端或真实 sshd | 全链路用例通过，错误码与预期逐条一致 |
| 组件 | 布局渲染与拖拽命中、面板迁移、编辑器校验、命令面板排序、主题切换、状态栏内存项 | `vitest` + testing-library | 交互断言通过，无未处理异常与 act 警告 |
| 端到端 | 启动、连接、断线、重连、导出诊断包 | WebDriver 驱动 | 关键路径可在 CI 重复执行 |
| 手工 | 内存、吞吐、打包、三平台界面、密钥残留 | 按 `ARCH-0001` 的验证计划 | SPIKE-A 至 SPIKE-E 出口判据全部满足 |

### 7.3 测试要点

每个要点写清三件事：测什么（行为或不变量的名字）、怎么测（需要什么环境、主要操作、用什么数据）、判据（可断言的期望）。

| 编号 | 域 | 测什么 | 怎么测 | 层级 | 判据 |
| --- | --- | --- | --- | --- | --- |
| TP-001 | 配置 | 连接字段校验与边界 | 表驱动调用 `validate`：端口 0、1、22、65535、65536，空名称、同组重名、超长主机名、缺用户名 | 单元 | 0 与 65536 报 `E-CFG-004` 并给字段名；1、22、65535 通过；重名错误指出冲突连接 |
| TP-002 | 配置 | 原子写与并发写 | 并发提交 100 次修改同一连接；再把数据目录置为只读后写一次 | 单元 + 集成 | 最终文件可解析且等于最后一次提交；只读时返回 `E-CFG-003`，旧文件字节不变，无 `.tmp` 残留 |
| TP-003 | 配置 | 迁移链与版本界限 | 构造 `schema_version` 为 0、当前版本减一、当前版本加一的三份文件，各启动一次 | 集成 | 旧版逐级迁移并留 `.bak`；超版本报 `E-CFG-001`、原文件不动、按默认配置启动 |
| TP-004 | 配置 | 导出白名单 | 建三条含密码与私钥口令的连接，导出后全文检索关键词，再导入空库 | 单元 + 集成 | 导出文件不含 `password`、`passphrase` 字段与任何密文；导入后除凭据引用外字段逐一相等 |
| TP-005 | 配置 | 分组树不成环与删除语义 | 把分组拖进自己的子孙；删除同时含子分组与连接的分组 | 单元 | 成环操作被拒；删除后子分组与连接上移到祖父，不级联删除 |
| TP-006 | 配置 | 隧道规则唯一性与端口边界 | 提交两条 `kind`、`bind_addr`、`bind_port` 相同的规则；再提交端口 0 与 65536 | 单元 | 重复被拒并指出冲突规则；端口越界报字段级错误；`bind_addr` 缺省补 `127.0.0.1` |
| TP-007 | 凭据 | 钥匙串不可用降级 | 注入不可用的钥匙串实现，走「保存密码」与「读取密码」两条路径 | 集成 | 保存后只在内存可见并提示「本次运行有效」；重启后 `cred_exists` 为假；全程不产生任何凭据文件 |
| TP-008 | 凭据 | 删除连接与补偿队列 | 删除连接时让凭据删除失败一次；再重启一次 | 集成 | 配置条目已删、`E-CRED-003` 进补偿队列；重启后补偿执行并写 warn 日志 |
| TP-009 | SSH | 算法协商命中与顺序 | 本机起三个 sshd 实例，各用独立端口并只开一组算法（A：`aes256-gcm` + `curve25519-sha256`；B：`chacha20-poly1305` + `ecdh-sha2-nistp256`；C：仅 `aes128-cbc` + `diffie-hellman-group14-sha256`），客户端分别用默认清单与收紧清单连接 | 集成 | 交集非空即连上；协商结果与配置清单顺序一致（优先项生效）；日志记录最终算法三件套 |
| TP-010 | SSH | 无共同算法 | 服务端只提供 `ssh-rsa` 与 `aes128-cbc`，客户端保持默认禁用 | 集成 | 报 `E-NET-301`，错误详情列出被禁用的算法名，界面提供「去算法设置」入口 |
| TP-011 | SSH | 弱算法显式启用与风险标记 | 在设置里启用 `aes128-cbc` 后连同一台机器，再关闭该开关重连 | 集成 + 手工 | 启用后连接成功且会话快照 `algo_risk` 非空、标签显示风险图标且持续存在；关闭后同一目标再次被 `E-NET-301` 阻断 |
| TP-012 | SSH | 主机密钥匹配语义 | 构造 known_hosts：`[host]:2222`、裸主机名、`*.example.com`、哈希行、`@revoked`、同一主机两行不同密钥、含注释行 | 单元 | 匹配顺序为 `[host]:port` → 裸名 → 通配 → 哈希；`@revoked` 直接阻断；重复行取第一条；注释与空行被忽略 |
| TP-013 | SSH | 指纹变更与记录写入失败 | 换服务端主机密钥后重连；再把 known_hosts 置为只读后接受新指纹 | 集成 | 变更报 `E-HOST-002` 且界面无「继续」入口；写入失败报 `E-HOST-004`，本次连接继续 |
| TP-014 | SSH | 三类认证与多轮质询 | 假 sshd 分别开密码、公钥、keyboard-interactive（两轮，第二轮 `echo=false` 带一次性口令） | 集成 | 三类均可建立会话；质询提示原文透传、按轮应答；等待用户应答期间不计入认证超时 |
| TP-015 | SSH | 私钥权限与格式 | Linux 上把私钥 `chmod 644`、`600` 各试一次；再试 OpenSSH 新格式与加密口令；Windows 上确认只做可读性校验（不检查 ACL） | 集成 | Unix 上权限过宽与格式不支持报 `E-AUTH-002` 并指出路径；Windows 上不因 ACL 报错；口令错误报 `E-AUTH-003`；`600` 与正确口令通过 |
| TP-016 | SSH | 连接失败三分类 | 关闭的本地端口、不可路由地址、不存在的主机名、SYN 被丢弃 | 集成 | 分别得到 `E-NET-001`、`E-NET-002`（10s 内）、`E-NET-003`；卡片文案与建议动作与错误码表一致 |
| TP-017 | 会话 | 批合并与不丢字节 | 假通道按随机节奏注入 50MB 随机数据，ack 由用例延迟 100ms 回 | 集成 | 接收端 SHA-256 与源一致；单批不超过 256KB；批间隔满足「累计 64KB 或距上批 16ms」 |
| TP-018 | 会话 | 背压与停滞 | 停止回 ack 3s 后再停 30s，然后恢复；全程用假时钟 | 集成 | 3s 后状态栏显示「输出暂停」并记 `E-IPC-002`；30s 后停止读取但缓冲内容不变；恢复 ack 后追平且无重复行 |
| TP-019 | 会话 | 保活探测与可疑标记 | 假 sshd 对 `keepalive@openssh.com` 不回包，快进 2 个与 3 个周期各一次；此后让假 sshd 继续推送数据；再单独点一次标签右键「重新连接」 | 集成 | 2 个周期无可疑标记；第 3 个周期置 `suspect` 并下发事件，相位仍为 `ready`、缓冲与隧道不释放、未自动重连，`rtt_ms` 停止更新；恢复数据后标记自动清除；「重新连接」走 `session_reconnect` 且失败不弹模态框 |
| TP-020 | 会话 | 状态迁移合法性 | 对每个相位投递非法事件（如 `ready` 收到认证成功、`closed` 收到 resize） | 单元 | 返回 `E-INTL-001`，相位不变，写一条 error 日志，不 panic |
| TP-021 | 会话 | 跨批增量解码（首版延后） | 编码切换恢复后：构造 3 字节 UTF-8 字符与 2 字节 GBK 字符恰好被切在两批之间；再在传输中途切换编码 | 单元 | 首版不适用（仅 UTF-8 直通）；恢复后输出无替换字符与乱码，切换按原文环重放，环内行按新编码显示，环外更早的行保持原显示并给出提示 |
| TP-022 | 会话 | 终端内容不落盘 | 会话内输出含口令的文本，检查数据目录与缓存目录；再强杀进程后检查残留 | 集成 + 手工 | 配置、缓存目录内不存在任何承载终端正文的文件；缓存目录中只有非终端内容；强杀后无残留 |
| TP-023 | 会话 | 缓冲区分配失败降级 | 注入回滚缓冲与原文环分配失败，开一个会话并输出 2000 行 | 集成 | 报 `E-PLAT-205`，会话继续可用，回滚临时按 1000 行生效并只提示一次 |
| TP-024 | 会话 | 回滚上限与配置夹取 | 分别按 1000、100000、300000、1000000 行创建会话并灌满输出 | 单元 + 集成 | 前三档按配置生效；1000000 按 300000 生效，设置页在该值旁常显「本版本上限 30 万行」 |
| TP-025 | 会话 | 登录后命令 | 配置登录后命令后在假 sshd 上建立会话，观察首个输出 | 集成 | 命令在 shell 就绪后按会话编码写入并按配置追加换行；空配置不发送任何字节；发送失败不阻断会话 |
| TP-026 | 终端 | 帧解析容错 | 构造错版本、错序号、长度短于帧头、声明长度超上限的帧，混入正常帧序列 | 单元 | 异常帧被丢弃并计一次丢帧日志，不抛异常，后续帧正常消费 |
| TP-027 | 终端 | ack 节流与停 ack | 注入 10MB 帧序列；再把待写队列堆到 1MB 以上 | 单元 | 每个 `requestAnimationFrame` 只发一次累计 ack；队列超 1MB 后停止发 ack，回落后恢复 |
| TP-028 | 终端 | 尺寸去抖与下界 | 连续快速改窗口尺寸 20 次；再把窗格拉到极窄与极扁 | 单元 + 组件 | 只有最后一次触发 `session_resize`（80ms 去抖）；列行不小于 1，且与 `fit` 计算结果一致 |
| TP-029 | 终端 | 选中即复制与多行粘贴 | 开启选中即复制后选中文本；再粘贴 3 行与 300 行文本 | 组件 | 选中即写入剪贴板且不改变选区；多行粘贴按偏好弹确认并显示行数，单行不弹 |
| TP-030 | 布局 | 树不变量（属性测试） | 随机生成 500 组切分、关闭、移动、拖拽序列，每步执行后校验结构 | 单元（proptest） | 不出现单孩子 `split`、无空 `group`、`ratios` 和在 1±1e-6、序列化往返等价 |
| TP-031 | 布局 | 比例与嵌套深度 | 比例输入 0.01、0.5、0.99；连续切分 200 层后再切一层；再伪造非法布局结构交给归一化函数 | 单元 | 比例夹到 0.1 至 0.9 后归一；200 层仍可继续切分与渲染，遍历与切分不递归、不栈溢出；非法结构重建为空 `group` 并写 warn |
| TP-032 | 布局 | 拖拽落点判定 | 以目标分屏矩形为输入，取内缘 1%、22%、50% 三处做上下左右四向；中间区域取左中右三点 | 单元（纯函数） | 内缘 22% 内命中对应切分方向；中间区域命并入标签条，插入序号按横向位置计算 |
| TP-033 | 动作 | 按键解析优先级、裸 Ctrl 归属与组合键归一 | 终端聚焦按裸 `Ctrl+W`（无用户绑定）；把 `session.close-tab` 绑定 `Ctrl+W` 后再按；IME 组合中按 `F1`；有选区与无选区各按一次 `Ctrl+C`；给同一动作追加第 5 个组合；再把 `Ctrl+Shift+w`、`Shift+Ctrl+W`、`Ctrl+Shift+W` 三种写法各录一次，并用 `\` 与 `-` 各录一次 | 单元 | 无绑定时 `Ctrl+W` 下发远端；绑定后应用优先、标签关闭且保存时弹过一次冲突提示；IME 期间不拦截；有选区复制、无选区中断；第 5 个组合被拒并提示上限 4；三种写法归一为同一条并触发冲突检测，符号键存为 `Backslash`、`Minus`，macOS 显示为 ⌘/⌃ 但存储不变 |
| TP-034 | 动作 | 注册表完整性与一致性 | 扫描注册表：重复 `id`、缺失 `title_key`、`enabled_when` 引用不存在的动作、默认键位跨动作冲突、出厂绑定出现裸 Ctrl、四类入口取到的动作集合、菜单映射覆盖全部域 | 单元 | 构建期断言失败并列出问题项；除 `term.copy` 的 `Ctrl+C` 外无裸 Ctrl 出厂绑定；四类入口动作集合完全一致；每个动作域都落在某个一级菜单下 |
| TP-035 | 动作 | 命令面板排序 | 四组输入分别命中前缀、词边界、子序列、仅最近使用 | 单元 | 排序依次下降；空输入按最近使用倒序；每项右侧显示首个快捷键 |
| TP-036 | 界面 | 主题切换、缩放与字号边界 | 触发系统主题事件；手动切 light 与 dark；把界面缩放从 80 拉到 150；把字号设为 8 与 32、行高设为 1.0 与 2.0，再各越界一次 | 组件 + 手工 | 200ms 内根节点 `data-theme` 生效，组件不重建；终端配色同步且实例不重建；缩放只改界面，终端字号不变；越界值夹到边界并记日志 |
| TP-037 | 界面 | 视图迁移、面板隐藏与尺寸边界 | 把文件视图从左面板移到右面板；关闭底部面板全部视图；从底部面板的 ⋯ 菜单加回发送记录；把左面板与底部面板分别拖到 150px、900px；重启应用 | 组件 + 集成 | 同一视图不出现在两块面板；关闭全部视图后底部面板保留为空并显示空态，加回视图后恢复；面板宽度停在 200 至 600、高度停在 120 至 600，拖动不出界；重启后回到默认布局（左面板连接清单、右与底部隐藏），不恢复上次的视图归属与尺寸 |
| TP-038 | 隧道 | SOCKS5 字节级 | 直接向监听端口发握手字节：IPv4、域名、IPv6、BIND 命令、带用户名密码、版本号不为 5 | 单元 + 集成 | 回包符合 RFC 1928（不支持的命令回 `0x07`，版本不符回 `0x01`）；失败只断该连接 |
| TP-039 | 隧道 | 端口占用与规则隔离 | 先占 8080 再让规则绑定 8080；同时让假 sshd 拒绝 `tcpip_forward` | 集成 | 分别得到 `E-TUN-001` 与 `E-TUN-003`；仅该规则失败，其它规则 `active`，状态栏只统计 `active` |
| TP-040 | 传输 | 断点续传 | 传 10MB 在 4MB 处终止进程；重启后对同一路径续传 | 集成 | 从 4MB 偏移继续，最终 SHA-256 与源一致，`transferred` 不超过 `size` |
| TP-041 | 传输 | 续传目标更大与覆盖 | 远端预置比源更大的同名文件，分别选取消与覆盖 | 集成 | 弹确认并显示两端大小；取消不写入；覆盖从 0 开始且 `size` 取源大小 |
| TP-042 | 传输 | 递归删除与权限操作 | 非空目录不勾递归删除；再对只读文件执行 chmod；再对无权限目录列目录 | 集成 | 未递归时拒绝并提示；chmod 失败归 `E-FILE-001`；队列其余项继续，单文件失败不影响整批 |
| TP-043 | 宿主 | 单实例与参数转交 | 连续启动两次，第二次带「打开连接」与未知参数各一次 | 集成 | 第二进程退出码 0 且不建窗口；第一进程激活并打开该连接；未知参数被忽略并记 debug 日志 |
| TP-044 | 宿主 | 数据目录不可写与便携判定 | 把数据目录置只读后启动；再在程序目录放 `portable-config/`，用安装版与免安装版各启动一次 | 集成 | 只读时报 `E-PLAT-002`、回退用户模式、诊断项显示实际路径；免安装版读程序目录并显示便携标记，安装版忽略标记 |
| TP-045 | 打包 | 六产物冒烟 | 三平台 × 两变体各出一包，在干净环境安装或解压启动，并检查诊断包首行 | 手工 | 每包可启动；`BUILD_FLAVOR` 与数据目录写入诊断包首行；Windows 两个产物必过 |
| TP-046 | 宿主 | 日志滚动与总量控制 | 连续写日志直到超过设置的 `log.max_total_mb`，再把该值改为 5 与 50 各试一次 | 单元 + 集成 | 单文件不超过 2MB、最多保留 5 个、总量不超过设置值；越界值夹到 5 至 50；启动记录含版本、变体与数据目录 |
| TP-047 | 宿主 | 命令超时与重试入口 | 注入一个 6s 才返回的普通命令与一个 31s 才返回的连接类命令 | 集成 | 分别在 5s 与 30s 返回 `E-IPC-003`，界面给重试入口，超时后迟到结果被丢弃且不改变状态 |
| TP-048 | 会话 | 远端正常结束时保留标签 | 在假 sshd 的会话内输入 `exit`；另开一个会话按 `Ctrl+D` | 集成 | `exit=remote-normal`；标签保留并显示已结束、历史输出仍在、提示栏带重新连接与关闭；不自动关闭；用户关闭后分屏与窗口按 FR-013 回收 |
| TP-049 | 会话 | 异常断开保留标签与缓冲 | 建立会话后切断 TCP；再让假 sshd 不发 `exit-status` 直接关通道 | 集成 | 两次均为 `exit=remote-abnormal`；标签保留、回滚内容仍在、提示栏给出原因与「重新连接」「关闭」；重连可用；等待 60s 不自动重连 |
| TP-050 | 配置 | 分组增删改移与成环 | 新建三级分组；同级重名改名；把分组拖进自己的子孙；删除含子分组与连接的分组 | 单元 + 集成 | 重名与成环报 `E-CFG-005` 并指出冲突项；删除后子项上移到父级；重启后层级与顺序保持 |
| TP-051 | 配置 | 快捷命令持久化与危险标记 | 新建一条三行文本命令并重启；保存一条含 `rm -rf` 的命令；调整排序后重启 | 集成 | 全文、分组与顺序保留；`danger` 在保存时计算并弹一次确认；点击发送不再确认 |
| TP-052 | 配置 | 终端主题增删改 | 新建自定义主题并切换；删除内置主题；删除当前正在使用的自定义主题 | 组件 + 集成 | 自定义主题保存后即时生效并保留到重启；内置主题拒绝删除并说明；删除当前主题后回落到默认主题 |
| TP-053 | 动作 | 快捷键合并与失效项 | 删除某动作的全部组合；手工写入注册表中不存在的动作 ID；执行全部重置 | 单元 | 删除后不再回落到出厂绑定；不存在的 ID 标 `stale` 并列出提示删除；重置后恢复出厂绑定，用户记录清空 |
| TP-054 | SSH | 私钥枚举 | 在临时 HOME 的 `~/.ssh` 放 `id_ed25519`、加密的 `id_rsa`、`id_ecdsa.pub`、其它 `id_*`、一个损坏文件；再移除整个目录各跑一次 | 集成 | 只列私钥不列 `.pub`；加密与损坏标记正确；目录不存在时返回空数组并发一条 notice，不报错 |
| TP-055 | SSH | 移除 known_hosts 记录 | 构造精确行、哈希行与其它主机行；移除目标主机后重连；再把文件置只读后移除 | 集成 | 只删目标主机与端口对应行（含哈希行），其它行字节不变；重连重新弹指纹确认；只读时报 `E-HOST-005` 并保持阻断 |
| TP-056 | 界面 | 多窗口与会话归属 | 开两个窗口各连一台；把标签「在新窗口打开」；关掉有活动连接的窗口；再关掉只剩空布局的窗口 | 组件 + 集成 | 两窗口会话互不影响，`session_id` 不跨窗复用；迁移后标签出现在新窗口且旧窗不留副本、缓冲不丢；有活动连接时关窗口弹一次确认，取消即不关；空布局关窗口不弹确认 |
| TP-057 | 会话 | 批量发送与失败明细 | 对 5 个会话（其中 1 个处于 `suspect`、1 个在 `closing`）执行「发送到全部会话」，再全部成功跑一次 | 组件 + 集成 | 只向 `ready` 会话写入，非 `ready` 的列在失败明细并给会话名与原因；成功与失败聚合成一条发送记录（FR-024），记录里逐会话可见；全部成功时不生成失败段；`suspect` 会话按成功计入并在记录里标注可疑 |
| TP-058 | 界面 | 命令面板直达与跳转 | 在命令面板输入一个连接名回车；再输入「设置」相关词并按右侧提示键；再选中一个当前不可用的动作 | 组件 | 回车直接发起该连接且关闭面板；跳转项打开设置并定位到对应分区；不可用动作置灰且光标不可停留，面板不因选中而报错 |
| TP-059 | 界面 | 设置搜索定位 | 在设置搜索框分别输入配置键名、中文标签片段、错误码 | 组件 | 命中项高亮并滚动到该项、所在页签自动切换；无命中给空状态文案；清空搜索恢复原位置与页签 |
| TP-060 | 配置 | 快捷命令发送语义与禁用态 | 点击一条末尾不带换行的命令；再点击一条末尾自带 `\n` 的；再在无聚焦会话、`closed` 会话与 `suspect` 会话下各点一次 | 组件 + 集成 | 前者原样写入不执行、末行停在提示符；后者写入即执行；无聚焦与 `closed` 时按钮禁用并提示原因，不发任何字节；`suspect` 会话仍可发送（相位仍为 `ready`，只带可疑标记），发送记录里标注该会话可疑 |
| TP-061 | 界面 | 焦点归属与作用域判定 | 焦点在窗格时按 `F5`（`sftp.refresh`，作用域为面板聚焦）；点进文件列表后再按 `F5`；再保持文件面板聚焦点一次快捷命令；打开对话框后按 `Ctrl+Shift+W` | 组件 | 窗格聚焦时 `F5` 不触发刷新；文件列表聚焦后刷新当前目录；文件面板聚焦时快捷命令仍发送到原会话（当前聚焦会话不受面板影响）；对话框打开期间标签类快捷键不触发 |
| TP-062 | 界面 | 出厂视图归属与隐藏面板唤起 | 首次启动检查三块面板的视图归属、激活项与尺寸；在 `transfers` 隐藏的状态下执行 `view.show-transfers`；再把 `files` 移到右面板后重启 | 组件 + 集成 | 左面板为连接清单、会话、文件且激活连接清单，右与底部隐藏；`view.show-transfers` 显示右面板并激活传输视图；重启后回到出厂归属与尺寸，不保留上次迁移 |
| TP-063 | 内存 | Windows 归属与口径 | 打开本程序两个窗口，同时运行另一个 WebView2 应用；在空闲与 8 会话两种状态各采一次，状态栏数值与任务管理器同一时刻的宿主、`msedgewebview2.exe` 进程「内存」列对照 | 集成 + 手工 | 数值等于宿主与归属 WebView2 进程私有工作集之和，误差 ≤ 5% 或 ≤ 10MB；外部 WebView2 应用不计入；`process_count` 等于归属进程数；多窗口不重复计算共享的浏览器与 GPU 进程 |
| TP-064 | 内存 | 采样暂停与恢复 | 两窗口均可见时观察事件；最小化全部窗口 30s 后再恢复其中一个；再保持一个窗口可见、只最小化另一个 | 集成 + 手工 | 可见期间每 5s 一帧；全部最小化期间无新帧；恢复可见时立即收到一帧；只最小化一个窗口时采样不暂停 |
| TP-065 | 内存 | 连续失败置灰与恢复 | 用假采样源先返回 5 帧 `failed`，第 6 帧仍 `failed`，随后返回 `ok` | 组件 | 前 5 帧保留上次合计正常显示；第 6 帧起置灰、悬停显示「内存读取失败」；恢复 `ok` 后立即取消置灰并显示新值；无历史值时显示占位符而不是 `0.0 MB` |
| TP-066 | 内存 | 非 Windows 占位 | Linux 与 macOS 构建各启动一次；挂系统调用跟踪确认不读取进程内存；观察 15 秒内的事件 | 集成 + 手工 | 状态栏末尾显示「总内存 不支持统计」，字段不消失、宽度稳定；启动后不发起进程枚举；`app:mem` 推送 `unsupported`，窗口可见时至少每 5 秒一帧 |
| TP-067 | 界面 | 原生确认对话框模态与应答 | 触发窗口关闭确认，分别点确认、取消、按 `Esc`、点系统关闭按钮；弹出期间尝试点击父窗口 | 集成 + 手工 | 对话框为独立系统窗口且自带标题栏可拖动；父窗口被系统模态阻塞不可交互；四条路径分别得到确认、取消、取消、取消；应答后动作正确执行，布局树不变量不受影响（TP-030） |
| TP-068 | 界面 | 原生对话框三平台表现与并发 | 三平台构建各触发窗口关闭确认与连接删除确认；在上一对话框未应答时再触发一次 | 集成 + 手工 | 对话框外观跟随系统主题（已知取舍）；按钮文案为自定义文案；并发请求各自阻塞等待、互不干扰且后触发者后应答；应用事件循环在等待期间不冻结 |
| TP-069 | 终端 | 查找条、全部命中高亮与逐个跳转 | 回滚区写入 5 处命中（含大小写不同的 `Error` 与 `error`）；按 `Ctrl+Shift+F` 后输入关键词，依次按 `Enter`、`Shift+Enter`、切换 `Aa`，最后关闭查找条；再在非拉丁键盘布局下按一次快捷键 | 组件 + 手工 | 查找条打开并获得焦点；5 处命中全部带背景高亮，计数从 `1/5` 递增并在 `Enter` 与 `Shift+Enter` 间来回跳转；`Aa` 切换后计数随之变化；关闭后高亮清除、计数归零、终端重新获得焦点；非拉丁布局下快捷键同样打开；两种界面主题下终端配色不变，命中文字对比度均不低于 4.5:1 |

### 7.4 边界值台账

单元测试的取值从这张表来，不各写一套；新增边界先加到这里。

| 对象 | 参数 | 下界 / 上界 | 越界行为 | 覆盖要点 |
| --- | --- | --- | --- | --- |
| 连接 | 端口 | 1 / 65535 | 拒绝，字段级错误 | TP-001 |
| 终端 | 列、行 | 1 / 无上限 | 夹到 1 | TP-028 |
| 终端 | 字号 | 8 / 32 | 夹到边界并记日志 | TP-036 |
| 终端 | 行高 | 1.0 / 2.0 | 夹到边界并记日志 | TP-036 |
| 终端 | 回滚行数 | 1000 / 1000000 | 夹到边界；超过 300000 的值按 300000 生效并提示 | TP-024 |
| 界面 | 缩放 | 80 / 150 | 夹到边界 | TP-036 |
| 面板 | 宽度 / 高度 | 200、120 / 600、600 | 拖动到边界即停 | TP-037 |
| 布局 | 分屏比例 | 0.1 / 0.9 | 夹取后按总和归一 | TP-031 |
| 布局 | 嵌套深度 | 1 / 不设上限 | 不做拒绝，只保证每层分隔条可拖回 | TP-031 |
| 动作 | 每动作组合键 | 1 / 4 | 第 5 个被拒并提示上限 | TP-033 |
| 会话 | 超时 | 3s / 120s | 夹到边界并记日志 | TP-016 |
| 会话 | 保活间隔 / 静默判定周期 | 0、1 / 600、10 | 间隔 0 表示关闭，此时判定周期不生效；越界夹取 | TP-019 |
| 传输 | 分块大小 | 64KB / 1MB | 夹到边界 | TP-040 |
| 日志 | 总量 | 5MB / 50MB | 夹到边界，重启生效 | TP-046 |
| 命令 | 普通 / 连接类超时 | 5s / 30s | 超时返回 `E-IPC-003` | TP-047 |
| 内存 | 采样间隔 | 5s（固定） | 不提供配置，改值需先改需求 | TP-064 |
| 内存 | 连续失败次数 | 1 / 6 | 第 6 次起置灰，恢复成功即清零 | TP-065 |
| 内存 | 数值格式 | 0.0 MB | 固定 MB 一位小数，不切换 GB | TP-063 |
| 内存 | 归属进程数 | 0 / 不设上限 | 0 时只显示宿主值，进程数文案为 0 | TP-063 |

### 7.5 联调顺序

1. 核心层单元测试在无 GUI 环境跑通，确认 `crates/core` 不依赖 Tauri（NFR-023）。
2. 接假 SSH 服务端跑集成测试，跑通连接、认证、PTY 与输出回放。
3. 打通 IPC：前端调用真实后端、后端连假服务端，确认命令、事件、错误对象三处字段一致。
4. 换真实 sshd（本机临时实例或容器）验证算法协商、交互式登录、`stty size`、中文输出与编码切换。
5. 按 SPIKE-A 至 SPIKE-E 依次验证吞吐与内存、回滚上限与内存守卫、russh 能力边界、六产物打包、内存归属与口径。
6. 三平台冒烟，Windows 结果作为里程碑依据，macOS 与 Linux 同版本记录。

联调失败时的回退顺序固定：先定位到层（单元失败回实现、集成失败回契约、组件失败回数据结构），再决定是否回写本文；不得靠放宽断言过关。

## 8 交付切片与顺序

### 8.1 切片表

| 切片 | 范围（CMP / FR） | 产出 | 依赖 | 完成判据 |
| --- | --- | --- | --- | --- |
| S1 骨架 | CMP-013、CMP-001、CMP-006 / 无 | 可启动窗口、菜单栏与状态栏空壳、令牌文件、`app_info` 与 `pref_snapshot` 两条只读命令 | 无 | 冷启动窗口可见；前端调用 `app_info` 拿到版本与数据目录、按 `pref_snapshot` 渲染出主题；首屏产物不超 500KB gzip |
| S2 连接库 | CMP-011、CMP-012、CMP-004、CMP-005 / FR-001 至 FR-006 | 连接与分组增删改查、搜索、凭据引用、连接清单视图 | S1 | 重启后数据保留；删除连接后凭据条目消失；搜索 1000 条在 200ms 内 |
| S3 SSH 主链路 | CMP-007、CMP-008、CMP-002、CMP-006、CMP-013 / FR-007 至 FR-011、FR-014、FR-015、FR-018 | 连接、三类认证、PTY、输入输出、四态展示、断线重连入口；终端视图先用一个固定的单 `group` 承载，布局树与面板在 S5 接入，此期间不做拖拽、分屏与面板迁移 | S2 | 连上真实 sshd 并交互；`stty size` 与窗格一致；断线不自动重连；S3 结束时卸载「固定单 `group`」不需要改动会话侧代码 |
| S4 终端完善 | CMP-002、CMP-007 / FR-043 至 FR-047 | 搜索、编码切换（原文环重放）、回滚上限与内存守卫、复制粘贴与滚动 | S3 | SPIKE-A 与 SPIKE-B 出口判据满足；10 万行场景内存不超过 350MB；切换编码后环内行正确重绘 |
| S5 布局 | CMP-001、CMP-006 / FR-012、FR-013、FR-017 | 多标签、可嵌套分屏、拖拽切分、标签右键菜单 | S3 | 四向切分与空分屏回收正确；200 层仍可继续切分；重启后为默认单窗格，不恢复上次布局 |
| S6 动作面 | CMP-003 / FR-028 至 FR-030、FR-032 至 FR-034、FR-038 | 注册表、组合键规范形式与归一、菜单与子菜单、快捷键、命令面板、右键菜单；命令面板本轮先接动作、连接、快捷命令三类，并按 4.3.6 的约定实现**设置项索引接口与定位函数**，索引内容留空 | S5 | 四类入口动作集合一致；冲突检测与裸 Ctrl 提示正确；三种组合键写法归一为同一条；设置项索引为空时面板不出现设置项、不报错 |
| S7 面板与工具栏 | CMP-001、CMP-005、CMP-006 / FR-023 至 FR-026、FR-035 至 FR-037 | 三面板、六视图、视图迁移、两条工具栏、状态栏 | S5 | 视图迁移在本次运行内保持；关闭最后一个视图后面板保留为空并可加回；发送记录汇总正确；重启回到默认布局 |
| S8 隧道与 SFTP | CMP-009、CMP-010、CMP-005 / FR-019 至 FR-022、FR-048 至 FR-051 | 本地、远程、动态转发，文件浏览与传输 | S7 | 三类转发可用；单条规则失败不影响会话；断点续传字节连续 |
| S9 设置与发布 | CMP-014、CMP-004、CMP-013、CMP-003 / FR-031、FR-039 至 FR-042、FR-052 至 FR-054 | 设置六类与设置项索引填充、主题与字体、缩放、多窗口、六产物 | S7、S6 | 主题跟随系统 2s 内生效；命令面板输入设置名可跳到对应条目并高亮（FR-031）；`E-NET-301` 的直达入口落到算法组；SPIKE-D 六产物全部启动 |
| S10 内存展示 | CMP-013、CMP-001、CMP-006 / FR-037、FR-059、FR-060 | Windows 宿主内存采样器、`app:mem` 事件、状态栏总内存与悬停分项、连续失败置灰；Linux 与 macOS 的 `unsupported` 占位与预留模块 | S7 | Windows 数值与任务管理器误差 ≤ 5% 或 ≤ 10MB，外部 WebView2 应用不计入；5 秒刷新，全部窗口最小化暂停、恢复立即刷新；连续 6 次失败置灰；非 Windows 显示「不支持统计」且不发起采样 |

### 8.2 切片完成判据

每个切片关单前逐条确认，缺一项视为未完成：

- 编译无警告，`cargo clippy -D warnings` 与 `pnpm lint` 通过。
- 新增公开行为有对应测试要点（`TP-`）并落成用例；切片涉及的测试要点全部通过，集成用例至少覆盖一条失败路径。
- 新增错误码、配置键、文案键已登记在对应注册表。
- 组件样式无字面量视觉值，新增令牌先进 `tokens.css`。
- 手工验收按切片对应的 FR 验收标准逐条走通，结果写进工作日志。
- 设计与实现不一致处已回写本文，并在变更记录登记。

### 8.3 首版不实现的范围

本节是「暂不实现」的唯一登记处，评审单、任务卡与缺陷单都引用这里的编号，不再另开清单。表中每一项都必须是**有意不做**，而不是漏做；新增条目先改本节再改代码。

| 编号 | 项目 | 首版状态 | 对使用者的可见影响 | 后续处理 |
| --- | --- | --- | --- | --- |
| NV-001 | 冷区：spill 落盘、分层档位、向上滚动回填 | 不实现 | 回滚上限 30 万行；配置到 100 万也只按 30 万生效；更早输出不可回看 | 后续版本按 `ARCH-0001` 的 ADR-007、ADR-018 恢复；接口位置保留，`ReplayRing` 是与它解耦的替代物 |
| NV-002 | 编码切换的全量重绘 | 受限实现 | 只重放最近 4MB 原文，更早内容保持原编码解码结果，并在界面提示 | 随 NV-001 一并解决（原文日志落盘后可全量重放） |
| NV-003 | 布局与会话状态持久化：`layout.json`、重启恢复标签、窗口几何 | 不实现 | 重启后是默认单窗口与空窗格，不恢复分屏、标签、面板与工具栏状态 | 若后续要求恢复，需先补一条 FR 再动架构（会牵动 ADR-010、ADR-011） |
| NV-004 | 主机密钥自动接受档位（`accept-new`） | 不实现 | 未知主机必须确认一次，不能配置为静默接受 | 与 NFR-010 冲突，不计划恢复 |
| NV-005 | 标签自动关闭（含 `conn.disconnect_action` 配置项） | 不实现 | 网络断开、远端正常结束与连接失败都保留标签与缓冲；标签只在用户关闭或关闭窗口时消失 | 需求 v1.10 已按此口径改写 FR-015；恢复该配置项需先改需求 |
| NV-006 | 分屏嵌套层数上限 | 明确不做 | 切分不设层数限制，极深嵌套导致窗格过窄时由用户自行调整 | 若要限制层数，先改 FR-013 |
| NV-007 | 内置配置文件编辑器（JSONC 保留注释与格式） | 不实现 | 配置文件可在应用外直接编辑，但保存设置会整体重写、手写注释不保留；文件必须是严格 JSON（见 FR-058） | 若后续要做，需引入格式保留式编辑（按 AST 补丁改键值），否则「编辑一次就冲掉排版」比不做更糟 |

## 9 需求追溯

| FR ID | 承接章节 | 关键实现点 |
| --- | --- | --- |
| FR-001 | 配置仓储、编辑器与对话框 | 六字段表单校验，写入串行队列 |
| FR-002 | 领域模型、配置仓储、面板与视图 | 分组树存储，`group_*` 四条命令，拖拽移动与顺序字段 |
| FR-003 | 配置仓储、面板与视图 | 内存索引过滤，200ms 内返回 |
| FR-004 | 编辑器与对话框、跨层命令 | `user@host:port` 解析，不写连接库 |
| FR-005 | 配置仓储、跨层命令 | 复制生成新标识，凭据不复制 |
| FR-006 | 领域模型、跨层命令 | 最近使用时间戳与倒序查询 |
| FR-007 | SSH 传输与认证、凭据服务 | 密码取引用，未勾选则每次询问 |
| FR-008 | SSH 传输与认证 | `ssh_list_keys` 枚举候选私钥、权限检查、路径引用 |
| FR-009 | 凭据服务、SSH 传输与认证 | 口令存钥匙串，解密失败分类报错 |
| FR-010 | SSH 传输与认证、会话状态机 | 指纹确认、known_hosts 全语义匹配、`ssh_forget_host` 移除旧记录 |
| FR-011 | 错误码与配置、SSH 传输与认证 | 失败按七类映射，带建议动作 |
| FR-012 | 布局树、面板与视图 | 标签操作、活动标记、关闭叉开关、中键与 `Ctrl+Shift+W` |
| FR-013 | 布局树 | 四向切分、边缘拖拽、空分屏回收、焦点循环、嵌套不设上限 |
| FR-014 | 会话状态机、应用外壳 | 相位到四态的单一映射 |
| FR-015 | 会话状态机、终端视图、标签条 | 异常断开保留缓冲与重连入口；远端正常结束与用户关闭才销毁标签；覆盖层只提示 |
| FR-016 | 宿主层、应用外壳 | 同进程多窗口，共用配置与会话表；关闭活动窗口前确认 |
| FR-017 | 宿主层、应用外壳 | 不持久化布局与会话状态，启动固定为默认单窗口（NV-003） |
| FR-018 | 终端视图 | 尺寸变化去抖后下发列行 |
| FR-019 | 隧道管理 | 本地监听与直连通道 |
| FR-020 | 隧道管理 | 远端转发与取消请求 |
| FR-021 | 隧道管理 | SOCKS5 无认证 CONNECT |
| FR-022 | 隧道管理、隧道状态机 | 随会话释放，规则级隔离 |
| FR-023 | 面板与视图 | 命令发送栏与范围二选一 |
| FR-024 | 面板与视图 | 发送记录汇总与失败明细 |
| FR-025 | 领域模型、配置仓储、编辑器 | `snippet_*` 四条命令与顺序字段 |
| FR-026 | 面板与视图 | 两条工具栏、停靠、锁定与横向滚动 |
| FR-027 | 编辑器与对话框 | 保存时危险模式确认，发送不确认 |
| FR-028 | 动作注册表、终端视图 | 命令面板与 F1、模糊搜索 |
| FR-029 | 动作注册表、终端视图 | 连接作为面板条目直达 |
| FR-030 | 动作注册表、终端视图 | 快捷命令作为面板条目 |
| FR-031 | 动作注册表、编辑器 | 设置项索引与定位高亮 |
| FR-032 | 动作注册表、领域模型 | 一动作多绑定、冲突检测、裸 Ctrl 冲突提示、`key_*` 三条命令 |
| FR-033 | 动作注册表、终端视图 | 五级按键解析顺序，Ctrl+C 双语义 |
| FR-034 | 动作注册表 | 六个菜单与二级浮层，动作域到菜单的映射表 |
| FR-035 | 面板与视图 | 三面板、视图迁移、尺寸只在运行期记忆 |
| FR-036 | 应用外壳、面板与视图 | 标签与会话列表读同一状态 |
| FR-037 | 面板与视图 | 状态栏字段顺序与占位规则；总内存项位于末尾，读 `app:mem` |
| FR-038 | 动作注册表 | 四类入口，右键按目标生成 |
| FR-039 | 偏好与主题、样式与令牌 | 三态主题与系统事件跟随 |
| FR-040 | 偏好与主题、样式与令牌 | 界面缩放与终端字号独立 |
| FR-041 | 领域模型、偏好与主题、编辑器 | 六套内置与自定义 16 色，`theme_*` 三条命令 |
| FR-042 | 偏好与主题 | 字体枚举、回退链、列宽保持 |
| FR-043 | 终端视图 | 搜索插件高亮与跳转；快捷键按物理键位判定；高亮色不随界面主题反相 |
| FR-044 | 会话引擎、终端视图 | 增量解码，切换时按原文环重放（NV-002） |
| FR-045 | 会话引擎、领域模型 | 首版上限 30 万行、配置夹取、内存守卫（NV-001） |
| FR-046 | 终端视图 | 选中即复制开关，多行粘贴确认 |
| FR-047 | 终端视图 | 滚动、翻页、跟随与停止跟随 |
| FR-048 | 面板与视图、SFTP 服务 | 跟随焦点与手动指定会话 |
| FR-049 | SFTP 服务、传输状态机 | 分块、进度、取消、续传 |
| FR-050 | SFTP 服务 | 新建、改名、递归删除、权限与属主 |
| FR-051 | SFTP 服务 | 复用会话通道与主机密钥策略 |
| FR-052 | 编辑器与对话框 | 六类设置与搜索定位 |
| FR-053 | 宿主层 | 数据目录解析、便携判定、切换需重启 |
| FR-054 | 配置仓储、跨层命令 | 导出白名单，导入逐条校验 |
| FR-055 | SSH 传输与认证、跨层命令 | 多轮质询，按轮应答，原样展示提示 |
| FR-056 | 会话引擎、布局树与标签条 | 保活间隔与静默计数；可疑标记只提示不断开；重连走标签右键菜单 |
| FR-057 | 连接级覆盖项、领域模型、偏好与主题、编辑器 | 12 项映射到全局键，未改动序列化为 `None` 并显示继承值 |
| FR-058 | 偏好与主题、设置项索引、配置仓储 | 条目 ID 即配置键，界面与 `config.json` 唯一对应；写入整体重写，读取严格 JSON |
| FR-059 | 宿主层、应用外壳、接口契约 | `platform/memory` 采样器按 5 秒推送 `app:mem`；Windows 取 WebView2 同目录进程与私有工作集；状态栏显示合计、悬停分项、连续 6 次失败置灰 |
| FR-060 | 宿主层、面板与视图 | Linux 与 macOS 返回 `unsupported` 并显示「不支持统计」；平台模块保留接入点，字段位置与宽度固定 |

## 10 完成度自检

- [x] 架构中的每个 CMP 都在本文出现，且无多余组件
- [x] 每条对外命令与事件都有契约表行，错误码已登记
- [x] 每个配置键都有默认值与取值范围，敏感项不写默认值
- [x] 每条 FR 都能追溯到承接章节
- [x] 每个切片都有可执行的完成判据，且依赖无环
- [x] 每个可测单元都有测试要点，测试要点都有判据，边界值都进了边界值台账
- [x] 暂不实现的能力已在 8.3 登记编号，正文引用其编号，不散落在各处
- [x] 视觉值的取用规则唯一，未在本文写死具体色值

## 11 变更记录

| 版本 | 日期 | 变更内容 | 作者 |
| --- | --- | --- | --- |
| 1.9 | 2026-12-02 | 4.3.5「工具栏」补发送框右键菜单：WebView2 默认右键菜单在应用内不可用，改为应用自己的复制、剪切、粘贴、全选四条；菜单目标控件由打开时的上下文传入，点选菜单期间不收回展开区、操作后焦点回交输入框 | code-generator-js-ts |
| 1.8 | 2026-12-02 | 按 `RV-0013` 的接受条件回写发送记录呈现：4.3.5「各视图的交互要点」的发送记录一句补「可疑会话以『可疑 N』计数标注，悬停在计数上列出会话名」，与 `suspects` 字段及 `TP-057`、`TP-060` 对齐 | code-generator-js-ts |
| 1.7 | 2026-12-02 | 按 OWNER 真机反馈修订工具栏（OWNER 于 2026-12-02 指令）：4.3.5 默认布局改为两条工具栏停靠底部；工具栏段补标题、右键显隐菜单、拖拽排序与锁定、行高 28px / 控件 20px、两行全隐藏时整块收缩；命令发送栏补展开浮层与焦点移出/`Esc` 收回语义 | code-generator-js-ts |
| 1.6 | 2026-12-01 | 按 OWNER 真机反馈修订面板空态（OWNER 于 2026-12-01 确认）：4.3.5 删除「面板无视图时自动隐藏」，改为关闭最后一个视图时保留空面板、从头部菜单「添加视图」重新加入；仅移动导致原面板为空时隐藏；同步 TP-037 与 S7 完成判据 | code-generator-js-ts |
| 1.5 | 2026-11-26 | 按 RV-0003 复评回写实现口径（OWNER 指示「需要回写就写」）：①4.3.7 终端令牌补 `--t-find`、`--t-find-active`，新增取用规则——终端类令牌在 S9 接入终端主题前固定深色、界面主题切到 light 时不反相，查找高亮与终端前景对比度不低于 4.5:1，S9 若改用 `--t-fg` 作前景须复算；②6.4 补 `term.<区域>.<项>` 前缀规则与两条示例；③7.3 新增 TP-069（查找条、全部命中高亮、逐个跳转、`Aa`、关闭清除、非拉丁布局、深浅主题对比度）；④9 章 FR-043 追溯补物理键位与主题独立 | code-generator-js-ts |
| 1.4 | 2026-11-26 | 按 OWNER 真机反馈撤销自建确认对话框窗口，确认类对话框改用 `tauri-plugin-dialog` 的系统原生消息框：①4.3.1 机制改写——独立 OS 模态窗口、自带标题栏可拖动、父窗口阻塞由系统保证、外观跟随系统主题（自建主题化窗口的取舍登记）；②撤销常驻窗口唤起机制及其配套接口（v1.3 批次），`API-118` 改为 `confirm_dialog`（async 加 `spawn_blocking` 在独立线程等待系统模态应答）；③`ui` 切片与 `API-113` 回退确认请求队列；④2.3 登记 `tauri-plugin-dialog`；⑤TP-067、TP-068 按原生对话框改写；⑥背景：v1.2 每次新建渲染进程实测 3s 延迟，v1.3 常驻窗口在 Windows 上隐藏页面的 JS 链路不执行导致假死，两轮实测否决自建窗口路线，OWNER 预先授权改走系统弹窗 | code-generator-js-ts |
| 1.3 | 2026-11-25 | 按 OWNER 真机反馈修订确认对话框机制：①每次弹窗新建 WebView2 渲染进程实测约 3s，改为启动后错峰预建常驻隐藏窗口、`dialog:show` 唤起、应答后隐藏不销毁，用户关闭后下次请求自动重建；②对话框窗口标题区改为整窗拖动区；③补线程模型条款——命令在 WebView2 UI 线程执行，窗口创建与销毁移交独立线程（修复 Windows 卡死）；④5.1 与 5.2 为常驻窗口配套增删接口，`API-118` 说明同步（该批接口在 v1.4 随自建窗口机制一并撤销）；⑤TP-067 补延迟与拖动判据，TP-068 改测常驻复用与 `Alt+F4` 重建；⑥常驻隐藏窗口的渲染进程内存增量计入 4.1 口径，数值随真机复测登记 | code-generator-js-ts |
| 1.2 | 2026-11-25 | 按 OWNER 反馈把确认类对话框从页内居中浮层改为独立操作系统子窗口：①4.3.1 新增「确认对话框子窗口」——形态（无边框、置顶、不进任务栏、按路由参数渲染、样式沿用 `tokens.css`）、父子关系与阻塞（三平台统一由宿主设置 `parent`，Tauri 2 运行时无模态 API，父窗口交互阻塞由页面内透明遮罩实现）、应答（`dialog:answer` 定向回父窗口，`Esc` 与关闭一律等同取消）、排队与父窗口销毁清理、权限与内存口径；②5.1 新增 `API-118 dialog_open`，5.2 新增 `API-119 dialog:answer`；③4.3.1 `ui` 切片与 5.4 `API-113 useUiStore` 的持有字段补确认请求队列；④7.3 新增 TP-067、TP-068；⑤编辑器类对话框（连接编辑器、设置等）维持页内浮层，不窗口化；⑥OWNER 于 2026-11-25 确认本增补并授权 `crates/**` 边界破例 | code-generator-js-ts |
| 1.1 | 2026-11-25 | 按 RV-0002 评审整改：①4.2.4 第 3 条的 Windows 读取序列改为 `OpenProcess(PROCESS_QUERY_INFORMATION)` + `QueryWorkingSet` + `QueryWorkingSetEx`，并写明 `QueryWorkingSet` 要求该权限、`PROCESS_QUERY_LIMITED_INFORMATION` 不保证可用（R-001）；②非 Windows 的 `unsupported` 改为启动首帧 + 窗口可见时每 5 秒重发，TP-066 同步（偏离①）；③2.3 登记 `windows-core` 与 `thiserror`（R-007、R-008）；④4.2.4 日志口径明确不记具体 PID（R-004） | design-writer |
| 1.0 | 2026-11-25 | 按需求 v1.11 与架构 v1.10 补状态栏总内存（TASK-0013）：①新增 4.2.4 进程内存采样——单实例采样器、5 秒周期、窗口可见性门控、Windows 归属与私有工作集读取、Linux 与 macOS 预留与 `unsupported` 语义、失败限流；②`MemorySnapshot` 入共享模型，2.2 补 `platform/memory/` 目录，2.3 补 `webview2-com` 与 `windows-sys` 依赖；③4.3.1 增 `mem` 切片，4.3.5 状态栏补总内存项、悬停分项、格式与连续失败置灰；④5.2 新增 `API-116 app:mem`，5.4 新增 `API-117 useMemStore`，6.4 补六个文案键；⑤7.1 补假内存采样源，7.2 补内存测试范围，7.3 新增 TP-063 ~ TP-066，7.4 补内存边界，7.5 补 SPIKE-E；⑥8.1 新增 S10 内存展示切片，9 章补 FR-037、FR-059、FR-060 追溯 | OWNER |
| 0.8 | 2026-11-23 | S2 连接库实现回写：①3.1 的 `Connection` 补 `order` 字段（3.4 要求按 `order` 再按 `name` 排序，字段表原漏列），清单行 `ConnectionView` 同带 `order`；②5.1 的 `conn_get` 错误列补 `E-CFG-004`——条目不存在属条目级错误，`E-CFG-002` 只用于文件损坏；③`Group.collapsed` 暂按运行期记忆，界面折叠不写回配置（契约无对应命令），S7 面板状态统一处理时补；④凭据服务本轮走 4.1.6 第 4 条的进程内降级，系统钥匙串后端与补偿队列落盘待后续任务接入；⑤搜索在核心层内存索引完成，1000 条实测远低于 200ms 预算，错误码沿用 `E-CFG-*` 未新增 | code-generator-rust |
| 0.7 | 2026-11-20 | 按 OWNER 确认的「一个设置项 = 一个配置键」（FR-058，REQ-0001 v1.9）把配置与设置的对齐关系写死：①4.3.6 设置项索引段补「配置文件一侧」——索引里的配置键与 `config.json` 同名键双向对齐，文件可直接编辑，但写入为整体重写、不保留注释与键序、不热加载、解析失败回退默认值并备份；②设置页底部常显配置文件路径与「可直接编辑、保存会重写」提示；③8.3 新增 NV-007 登记「不做内置 JSONC 编辑器」（保留注释需格式保留式编辑，否则一改就冲掉排版）；④追溯表补 FR-058；⑤`key.preset` 已删、快捷键预设方案不做（OWNER 裁定不重要，无需恢复） | OWNER |
| 0.6 | 2026-11-20 | 补四个全局体系的空白（不改需求，只把实现口径定死）：①4.3.4 新增「组合键的规范形式」——修饰键固定顺序、主键取物理键位（`KeyboardEvent.code` 归一）、字母不分大小写、存储与显示分离，三条符号键位改写为 `Ctrl+Shift+Backslash` / `Ctrl+Shift+Minus` / `Ctrl+Shift+Comma`；②4.3.5 补「六类视图与标识」与「出厂归属」表（左面板持连接清单、会话、文件并激活连接清单；传输归右；发送记录与通知归底），并把面板头部的移动与关闭视图明确为参数化操作、不进注册表；③4.3.5 新增「焦点归属」——`focus` 单值枚举、当前聚焦会话由焦点分屏的激活标签派生、四类作用域的判定口径；④4.3.6 新增「设置项索引」——条目 ID 取配置键、四个声明字段、构建期汇总与断言、错误码直达映射，命令面板与设置搜索共用定位函数；⑤4.3.4 命令面板补齐四类条目的 ID 与执行语义、不可用项表现与面板归属窗口；⑥S6 与 S9 的边界重划——索引接口在 S6、索引填充与 FR-031 验收在 S9；⑦删无用途配置键 `key.preset`（配置键 39→38），`SessionInfo` 字段补 `suspect`，`UiPrefs` 去掉已删的落盘开关描述；⑧新增 TP-061 焦点归属、TP-062 出厂视图归属，TP-033 增组合键归一断言；⑨连带修正需求 FR-043 的 `Ctrl+F` 为 `Ctrl+Shift+F`（REQ-0001 v1.8，原文与 FR-033、验收清单互相矛盾），并写明滚动与翻页键由 xterm 原生处理、不进注册表 | OWNER |
| 0.5 | 2026-11-20 | 按评审 B-01 至 B-08 与 OWNER 裁定回写：①4.3.4 补全动作注册表（72 条动作，含菜单归属、默认键位、作用域、启用条件）与「动作域 → 六个菜单」映射，改为五级按键解析顺序（用户绑定优先于裸 Ctrl 下发），裸 Ctrl 冲突改二次确认；②5.1 追加 `group_*`、`snippet_*`、`theme_*`、`key_*`、`ssh_list_keys`、`ssh_forget_host` 共 16 条命令（API-050 至 API-065），并按阅读顺序重排全章接口编号（命令 001 至 065、事件 066 至 088、内部接口 089 至 108、前端 109 至 115），4.1.5 补五个数据文件与写入方的对应表，2.2 目录补 `group.rs`、`snippet.rs`、`keymap.rs`、`theme.rs`、`keys.rs`；③冷区降级为首版不实现（NV-001）：删 spill 机制与 `term.spill_enabled`，回滚上限 30 万行，编码切换改用 4MB 内存原文环（NV-002），新增 8.3「首版不实现的范围」；④删除布局持久化（NV-003）：去 `layout.json`、`win.restore_layout` 与启动恢复步骤，窗口固定默认几何，面板与工具栏只在运行期记忆；⑤断线语义按「正常结束 / 异常断开」二分（`SessionInfo.exit`），删除 `conn.disconnect_action`（NV-005）与 `accept-new` 主机密钥档位（NV-004）；⑥分屏嵌套不设上限（NV-006），TP-031 改测 200 层；⑦高级页覆盖项由 13 项收敛为 12 项，「登录后执行」归连接组，新增 `E-CFG-005`、`E-HOST-005`、`E-PLAT-205`；⑧测试要点重写与扩充：TP-021 至 TP-024、TP-031、TP-033、TP-034、TP-037 改写，新增 TP-048 至 TP-060（其中 TP-056 至 TP-060 补界面侧的多窗口、批量发送、命令面板直达、设置搜索定位与快捷命令发送语义）；⑨8.1 的 S3 注明先用固定单 `group` 承载终端视图 | OWNER |
| 0.4 | 2026-11-20 | 保活语义按需求 v1.6 调整（OWNER 于 2026-11-20 决定）：①探针改为带回复的 `keepalive@openssh.com`，写清「周期内收到应答或任意入站数据即清零」的计数规则；②连续静默达阈值只置 `SessionInfo.suspect` 并发 `session:state`，相位保持 `ready`、不断开、不自动重连，恢复数据后自动清除；③`ready` 转 `closed` 的触发去掉保活，只留远端 EOF、通道关闭与写入失败；④配置键 `conn.keepalive_max` 更名为 `conn.keepalive_silent_cycles` 并改述语义；⑤4.3.2 补标签右键菜单清单与可疑标记画法，4.3.3 补「覆盖层只提示、不放按钮」；⑥`E-NET-302` 的处理方式改为仅文案；TP-019 与边界值台账同步 | OWNER |
| 0.3 | 2026-11-20 | 按实现视角复核补缺：①第 7 章重写——新增 7.3「测试要点」47 条（`TP-001` 至 `TP-047`，覆盖配置、凭据、SSH、会话、终端、布局、动作、界面、隧道、传输、宿主、打包）与 7.4「边界值台账」，替身补真实 sshd 算法矩阵与只读文件系统，联调顺序顺延为 7.5；②补 `SessionInfo.algo_risk` 与 `session:state` 的同名载荷，并在 4.1.2 算法协商后计算、4.3.2 渲染风险图标，使弱算法的持续风险标记有数据来源；③4.1.1 补 spill 块格式（500 行或 1MB、ChaCha20-Poly1305）、回滚档位取整规则、登录后命令的发送时机与 `term_ack` 的累计语义；④5.1 与 5.3 收敛同步/异步语义：`session_open`、`session_reconnect`、`SessionEngine::open` 只返回参数类错误，`SshTransport::connect` 改为只建 TCP、握手与主机密钥经回调交回引擎，`authenticate` 不再列主机密钥错误；⑤5.3 补 `SessionEngine` 的 `auth_reply`、`hostkey_reply`、`cancel`、`send_text` 四个接口（接口总数 93→97）；⑥4.2.2 补命令行参数语法；4.3.5 补视图内部状态不落盘；4.3.6 补安全页算法三级清单与确认流程；⑦配置：补 `conn.disconnect_action`、`conn.hostkey_policy`、`conn.auth_prompt_timeout_s` 三个全局键（配置键 39→42），新增 6.3「连接级覆盖项」13 项映射，本地化文案键顺延为 6.4；⑧错误码 `E-FILE-007` 改为 `E-FILE-006` 弥合空号；S1 切片判据改用 `app_info` 与 `pref_snapshot`，不再要求临时回声命令 | OWNER |
| 0.2 | 2026-11-20 | 项目定名：新增 2.1「命名与标识」，给出产品全名、简称、路径令牌、crate、可执行文件、安装包、bundle identifier、窗口标题与日志文件名的唯一对照表，并写明禁止出现的旧名与变体；原 2.1 目录结构起顺延为 2.2，依赖、打包、校验门、开发命令依次改为 2.3 至 2.6；全文旧名 `terminal-tarui` / `tarui-core` / `tarui-app` 替换为 `lithterm` / `lithterm-core` / `lithterm-app` | OWNER |
| 0.1 | 2026-11-20 | 初稿（基于模板 v2.0）：工程骨架到文件、19 个领域模型、三张状态机、49 条命令、11 条事件、33 条核心与前端接口、46 个错误码、39 个配置键、9 个交付切片、57 条 FR 追溯 | design-writer |

## 12 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 2.0 | 2026-11-20 | 由「一模块一份」改为「一份实现设计」：按开发切片组织，新增定位与阅读地图、工程骨架、共享模型、交付切片；错误码与配置改为全局注册表；拆分阈值写入指令 |
| 2.1 | 2026-11-20 | ①测试章节补规则：新增 7.3「测试要点」（编号、域、测什么、怎么测、层级、判据）与 7.4「边界值台账」，联调顺序顺延为 7.5，测试要点用 `TP-` 编号并由 `doc-lint` 校验连续；②配置章节新增 6.3「连接级覆盖项」，说明哪些全局键可按连接覆盖，本地化文案键顺延为 6.4 |

