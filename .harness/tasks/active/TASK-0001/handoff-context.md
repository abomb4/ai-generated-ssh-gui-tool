---
template_version: 1.0
task_id: TASK-0001
updated: 2026-11-18 20:10
stage: S1
status: in_progress
stakeholder: OWNER
resume_from: "S1/需求确认（G1）"
next_action: "等 OWNER 对 docs/01-requirements.md v0.3 的确认；确认后置 status=confirmed、version=1.0、填 confirmed_by/at 并跑 doc-lint --gate 复验"
---

# 交接摘要：跨平台终端工具 terminal-tarui

## 1 一句话现状

需求文档 v0.3 已完成并通过结构性校验（0 error / 1 warning 仅 confirmed_by），33 个待确认问题全部 closed；v0.2 补掉八处会卡住设计与验收的缺口，v0.3 把安装包体积放宽为 50MB 并统一了口径，正等 OWNER 过 G1。

## 2 已完成

- S0：任务卡、日志、索引已建，资产自检 0 error
- S1：九轮追问（33 个问题）闭环，`docs/01-requirements.md` 含 10 场景、56 条功能需求、29 条非功能需求、8 条约束、6 条假设
- v0.2 补齐八处缺口：内存口径、交互式认证、SFTP 面板归属、弱算法边界、空闲保活、仅隧道模式、标签活动标记、连接库规模
- v0.3：安装包体积由 15MB 放宽为 50MB，口径不含 WebView2 运行时，标注暂定值待 S2 原型实测回调
- 文档位置已纠正：工程文档移入 `docs/` 并按阶段编号，约定写入 `docs/README.md`；脚本与规范同步（D-012）
- 界面布局两个草案已出图并经 OWNER 修正（边栏为可停靠的多面板容器）

## 3 当前卡点

G1 未确认。`doc-lint --gate` 剩余 4 个 error 全部是确认状态字段（status / confirmed_by / confirmed_at），确认后即可清零。

## 4 下一步（具体到动作）

1. OWNER 审阅 `docs/01-requirements.md` v0.3，重点看 3.2 三处新增排除项、FR-055 交互式认证、FR-048 面板归属、NFR-006/007 的全进程口径、NFR-026 的 50MB 暂定值。
2. 确认后把 frontmatter 的 status 改 confirmed，`version` 升 1.0 作基线，填 `confirmed_by: OWNER` 与 `confirmed_at`（真实日期）。
3. 复跑 `python .harness/scripts/doc-lint.py --gate` 至 0 error，再进 S2。

## 5 必须继承的关键决策

- 会话仅 SSH + SFTP 面板，无本地 Shell、Telnet、串口。
- 隧道只做 -L / -R / -D，不做跳板机；隧道必须挂着已打开的终端会话，不做「仅隧道」模式。
- 认证覆盖密码、私钥与 keyboard-interactive（动态码 / 多因子）；不复用、不转发 ssh-agent；不放开 ssh-rsa(SHA-1) 等弱算法。
- 凭据存系统钥匙串，配置不落明文。
- 分屏单层最多 4 格，不做嵌套。
- 空闲保活默认开启，间隔可按连接配置。
- 边栏 SFTP 面板默认跟随聚焦会话，取消跟随后可手动指定。
- 多标签在后台有新输出时显示活动标记（不做未读数）。
- 连接库与快捷命令不设条数上限，以 1000 条连接为压测点。
- 界面只做明暗与跟随系统，终端主题可自定义。
- 快捷键全量可自定义，Ctrl+C/Ctrl+W 按 Windows Terminal 语义。
- Windows 优先，其次 Linux，最后 macOS。
- 技术方向 Tauri + xterm.js 是用户提议，须在 S2 用 ADR 论证。
- 内存指标统一按「应用全部进程（含 WebView 渲染进程）」求和，Tabby 按含其全部 Electron 进程的同口径对比。
- 安装包体积 50MB 且不含 WebView2 运行时，属暂定值，S2 原型出包后按实测回调。
- 工程文档在 `docs/`、AI 资产在 `.harness/`，两者不混放；文件名编号按阶段顺序且不重排。

## 6 不要做的事

- 不要在需求文档里写技术选型、组件划分或数据表结构。
- 不要把未确认项当作既定需求；6 条假设必须给验证方式。
- 不要为了凑指标改 NFR-007 的口径；对比基线必须与 Tabby 同机同场景。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`（含任务分解，接手时定位断点）
4. `docs/01-requirements.md`（S1 产物，待确认）
5. `docs/02-architecture-design.md` / `docs/03-module-design-*.md`（若已进入 S2 之后）
6. `work-log.md`（最新若干条，最新在最前）

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 未确认 |  |
| G2 设计 | 未确认 |  |
| G4 评审 | 未确认 |  |

## 9 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：日志倒序说明；G4 评审门禁；stakeholder 与确认人固定 OWNER；模板版本溯源 |
