# Lithium Terminal

尝试 ai 生成一个相对完整一点的项目是一种什么体验而做的玩具项目。

目前主要使用 codebuddy / workbuddy + deepseek-flash 生成，少量免费版 hy4-flash，全程薅羊毛领的积分。

---------

跨平台桌面 SSH 终端客户端（简称 LithTerm）。目标是替代 Xshell / WindTerm 一类工具，具备连接管理、隧道、SFTP、多标签分屏、命令面板与明暗主题，内存与启动开销显著低于 Electron 方案。

当前状态：S2 连接库（连接与分组的增删改查、搜索、凭据引用、左侧连接清单与编辑器）。功能按 `docs/03-implementation-design.md` 的交付切片逐段推进。

## 现在能做什么（一页纸）

| 问题 | 答案 |
| --- | --- |
| 现在能跑起来吗 | 能。编译出一个窗口，1280×800 居中，亮/暗主题跟随系统 |
| 窗口里有什么 | 左边是连接清单（分组树 + 搜索 + 新建），顶部六个菜单标题（还不能展开），中间一行空状态提示，底部状态栏十字段 |
| 能管理连接吗 | 能。右键连接可编辑、复制、删除；右键分组可新建子分组、重命名、删除；删除分组不会连坐删掉里面的连接 |
| 能连服务器吗 | 不能。SSH 是下一大块功能（S3），还没写 |
| 数据存在哪 | 不带参数时是 `%APPDATA%\lithterm`；开发时用 `--config-dir .devdata/xxx` 隔离到仓库内，绝不污染你的用户目录。连接写在 `connections.json`，写入用临时文件替换，断电不会写坏 |
| 密码存哪了 | 目前只在本次运行的内存里。系统钥匙串（Windows 凭据管理器）接入排在后续，界面上有提示 |
| 日志在哪 | 数据目录下的 `logs/lithterm-<日期>.log`，滚动保留 5 个文件、每个 2MB |

## 代码在哪（看这三处就够）

| 想看什么 | 打开 |
| --- | --- |
| 窗口长什么样、文案在哪 | `web/src/shell/`（外壳、菜单、状态栏、左侧连接清单）与 `web/src/locales/zh-CN.json`（所有中文文案） |
| 连接怎么存的、怎么校验的 | `crates/core/src/config/`（模型、校验、原子写、版本迁移、分组树） |
| 程序启动做了什么 | `crates/app/src/lib.rs`（启动顺序）、`window.rs`（建窗口） |
| 错误码与配置默认值 | `crates/core/src/error.rs`、`crates/core/src/prefs/` |

颜色、字号、间距只允许写在 `web/src/styles/tokens.css` 一个文件里，其它样式文件只能引用变量。

## 目录

| 路径 | 内容 |
| --- | --- |
| `crates/core` | `lithterm-core`：共享模型与核心层，不依赖 Tauri |
| `crates/app` | `lithterm-app`：Tauri 宿主、启动序列、IPC 注册 |
| `web` | 界面层（React 19 + TypeScript + Vite） |
| `scripts` | 类型生成、首屏体积校验、图标生成 |
| `docs` | 需求、架构、实现设计与交互原型 |
| `.harness` | AI 工程资产：门禁、规范、任务留痕、知识库 |

## 开发

```bash
pnpm --dir web install     # 前端依赖（只装一次）
cargo test --workspace     # 单测，同时生成 web/src/types/generated 里的前端类型
pnpm --dir web build       # 前端产物：编译程序时会被嵌进可执行文件
cargo run -p lithterm-app -- --config-dir .devdata/本地调试
```

改了前端要**重新 build 再重新编译程序**，因为界面产物是打包进 exe 的（这样双击就能用，不依赖本地服务器，也不会再出现“网页加载失败”那种画面）。不联网、不需要任何本地服务。

`--config-dir` 是隔离数据目录的唯一入口；换个目录名就等于换一份独立配置，可以同时开多个互不干扰。

## 校验

```bash
cargo fmt --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
pnpm --dir web lint
pnpm --dir web build
pnpm --dir web check:size
```

工程约定（门禁、编码规范、任务接手）见 `AGENTS.md` 与 `.harness/`。

## 许可证

Lithium Terminal（简称 LithTerm）以[木兰宽松许可证，第2版](LICENSE)授权，SPDX 标识符为 `MulanPSL-2.0`。

Copyright (c) 2026 abomb4 <abomb4@163.com>

你可以复制、使用、修改、分发本软件，许可商业使用；分发时须随附本许可证副本并保留原有版权、商标、专利与免责声明。许可证同时授予专利许可，但不对贡献者的商标、商品名或产品名授予任何许可。
