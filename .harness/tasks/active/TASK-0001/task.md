---
template_version: 1.0
doc_id: TASK-0001
title: "跨平台终端工具 terminal-tarui（Tauri + xterm.js）"
status: in_progress
stage: S1
owner: requirements-analyst
stakeholder: OWNER
priority: P1
created: 2026-11-18
updated: 2026-11-18
related_tasks: []
---

# 任务：跨平台终端工具 terminal-tarui（Tauri + xterm.js）

## 1 原始诉求

我需要一个终端工具，目标是类似 windterm 、xshell 那样的远程连接工具。
为什么要这个东西而不是用现有的？xshell mobaxterm 贵，putty 太简陋，windterm 有 bug 不修，tabby 内存占用太大太卡，windows termainl 直接用 ssh 不方便。tabby 我挺喜欢的，就是内存占用过于恐怖了，查了一下发现是 electron ，草。
技术选型方面，希望有跨平台 gui ，但 Qt 授权恶心公司恶心，最好别选吧；GTK 跨平台似乎不太行；wxwidgets 是可选项，但 c++ 生态找一个可复用的终端渲染器似乎不太好找；electron 太卡；java 系也卡。可以试试 tarui + xterm.js 完成这些。
UI 布局就是左侧边栏类似 vscode 那样，然后右侧是主空间，支持多 tab 、分屏。
功能要涵盖常用 ssh 工具的能力：

- 维护连接信息
- 连接信息中支持tunnel
- 支持默认路径的 ssh key 自动读取，支持 key 与 password 认证
- 支持 xshell 底部那种打字发送到其他所有窗口的功能
- 支持存储快捷命令，按一下把文本发送到当前窗口
- UI 风格需要是经典的工具软件那种，有菜单栏的；也要现代化一点，也就是没必要有工具栏
- 重要功能：类似 vscode F1 以及 idea ctrl+shift+A 那样，能列举 action 清单的
- 界面支持明暗主题，最好允许跟随操作系统
- 终端本体支持更多的主题定制，字体 背景 等
- xterm.js
- UI 方面的需求我可能没法描述那么细致，我没有做过 PC gui 程序，你得挖掘一下

## 2 目标与验收标准

- 目标：交付一个可日常使用的跨平台远程终端客户端：用左侧边栏管理连接信息，右侧多标签 + 分屏承载 SSH 会话，具备隧道、认证、命令面板、批量输入、快捷命令与明暗主题等 Xshell / WindTerm 类工具的常用能力，同时内存与启动开销显著低于 Electron 方案。
- 验收标准：
  - 给定一条已保存的 SSH 连接（密码或默认路径私钥），点击连接后应能在 3 秒内出现可交互的远端 shell 提示符。
  - 给定一条配置了本地端口转发的连接，连接建立后访问本地端口应能通到远端目标端口。
  - 给定已打开 4 个会话并开启分屏，在底部输入框中输入文本，应同时发送到所有已勾选会话。
  - 给定任意界面位置，按 F1 / Ctrl+Shift+A 应弹出可搜索的 action 清单并可用键盘执行任一已注册动作。
  - 给定系统主题为深色，首次启动界面应为深色；切换系统主题后界面跟随变化（选择「跟随系统」时）。
  - 给定 8 个并发 SSH 会话持续输出日志，应用常驻内存应显著低于同场景 Tabby（目标值在需求文档 NFR 中量化）。

## 3 范围边界

| 范围内 | 范围外 |
| --- | --- |
| 跨平台桌面 GUI 客户端（Windows / macOS / Linux） | 移动端客户端 |
| 连接信息（会话）的增删改查、分组与持久化 | 云端同步、团队共享与多端漫游 |
| SSH 会话：密码、私钥与交互式（动态码）认证、空闲保活、多标签、分屏 | 仅建隧道不开终端、`ssh-agent` 复用与转发、弱算法老旧设备兼容 |
| SFTP 图形化文件面板（浏览、传输、续传、文件操作） | 端口扫描等附加工具 |
| SSH 隧道（端口转发） | 串口 / Telnet / RDP 等非 SSH 协议会话（诉求未提出） |
| 命令面板（Action 清单）、批量输入、快捷命令 | 插件市场与第三方脚本扩展体系 |
| 明暗主题与终端主题/字体定制 | 自动更新与代码签名分发渠道 |

## 4 已知约束

- 目标形态是跨平台 GUI 桌面应用，需同时覆盖 Windows / macOS / Linux。
- 排除 Qt（许可证问题）与 Electron（内存与流畅度问题）；GTK 跨平台支持不足；wxWidgets 属可选项但缺可复用终端渲染器。
- 用户提出的方向为 Tauri + xterm.js，需在设计中论证可行性与风险，不作为既定结论。
- 终端渲染组件限定为 xterm.js。
- 开发模式为单人 + AI 协作，人力有限，首版范围必须可收敛。

## 5 关联产物

| 阶段 | 文件 | 状态 |
| --- | --- | --- |
| S1 | `docs/01-requirements.md` | review（v0.2，待 G1 确认） |
| S2 | `docs/02-architecture-design.md` | 未创建 |
| S2 | `docs/03-module-design-*.md` | 未创建 |
| S3 | `src/` | 未创建 |
| S4 | `review.md` | 未创建 |

## 6 阶段状态

| 阶段 | 状态 | 门禁 | 确认人 / 日期 |
| --- | --- | --- | --- |
| S0 接手 | done | — | OWNER / 2026-11-18 |
| S1 需求 | in_progress | G1 待确认 |  |
| S2 设计 | todo | G2 待确认 |  |
| S3 编码 | todo | — |  |
| S4 评审 | todo | G4 待确认 |  |
| S5 归档 | todo | G5 |  |

## 7 任务分解

| 子任务 ID | 阶段 | 描述 | 依赖 | 状态 | 产物 | 更新记录 |
| --- | --- | --- | --- | --- | --- | --- |
| TASK-0001/S0 | S0 | 建任务与交接文件 | — | done | 本文件、handoff-context.md、work-log.md | 2026-11-18 建卡 |
| TASK-0001/S1-01 | S1 | 需求边界与场景梳理（含 UI 需求挖掘） | S0 | done | docs/01-requirements.md | 2026-11-18 完成 |
| TASK-0001/S1-02 | S1 | 拷问轮次：功能边界、认证与隧道、UI 交互细节、内存口径与规模 | S1-01 | done | docs/01-requirements.md（Q 表与追问记录） | 2026-11-18 八轮问答完成 |
| TASK-0001/S1-03 | S1 | 非功能与数据需求量化，doc-lint --gate 清零 | S1-02 | done | docs/01-requirements.md | 2026-11-18 draft 0 error |
| TASK-0001/S1-04 | S1 | 提交 G1 需求确认 | S1-03 | in_progress | docs/01-requirements.md（status=confirmed） | 2026-11-18 已提交待确认 |
| TASK-0001/S1-05 | S1 | 文档位置与项目结构约定：需求移入 docs/ 并编号 | S1-03 | done | docs/01-requirements.md、docs/README.md | 2026-11-18 完成 |
| TASK-0001/S2-01 | S2 | 架构设计（技术选型 ADR、组件划分、威胁建模） | S1/G1 | todo | docs/02-architecture-design.md |  |
| TASK-0001/S2-02 | S2 | 模块设计（接口契约、状态模型） | S2-01 | todo | docs/03-module-design-*.md |  |
| TASK-0001/S3 | S3 | 编码与测试 | S2/G2 | todo | src/、测试 |  |
| TASK-0001/S4 | S4 | 代码评审（须新会话） | S3 | todo | review.md |  |
| TASK-0001/S5 | S5 | 归档与知识沉淀 | S4/G4 | todo | 归档目录 |  |

## 8 阻塞项

| ID | 原因 | 影响子任务 | 解除条件 | 状态 |
| --- | --- | --- | --- | --- |
| 无 | — | — | — | — |

## 9 变更记录

| 日期 | 变更 | 作者 |
| --- | --- | --- |
| 2026-11-18 | 初始建任务（基于模板 v1.0） | OWNER |
| 2026-11-18 | 第七、八轮追问（Q-025 ~ Q-032）闭环，需求升至 v0.2；范围表修正 SFTP 归属与新增排除项 | requirements-analyst |
| 2026-11-18 | 第九轮追问（Q-033）：安装包体积放宽为 50MB 且不含 WebView2 运行时，需求升至 v0.3 | requirements-analyst |

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：任务卡与分解合并、日志倒序；stakeholder 与确认人固定 OWNER；G4 评审门禁；节引用用标题名；原始诉求只存一份 |
