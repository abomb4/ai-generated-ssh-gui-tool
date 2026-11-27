---
template_version: 1.1
doc_id: TASK-0021
title: "S6 动作面：命令面板与直达连接"
status: archived
stage: S3
owner: code-generator-js-ts
stakeholder: OWNER
priority: P0
created: 2026-11-27
updated: 2026-11-27
related_tasks: ["TASK-0017", "TASK-0018", "TASK-0020"]
---

# 任务：命令面板与直达连接

## 1 原始诉求

本项目诉求见 `tasks/archive/TASK-0001/task.md` 的「原始诉求」节。本交付物对应其中命令面板部分：

- `FR-028` 命令面板基础：F1 与 Ctrl+Shift+A 唤起，列出全部已注册动作，支持模糊搜索、上下键选择、回车执行、Esc 关闭，并展示各动作快捷键。
- `FR-029` 命令面板直达连接：输入连接名称或主机片段即可命中已保存连接，回车直接建立会话。
- `FR-030` 命令面板执行快捷命令：命中快捷命令后回车，把内容发送到当前聚焦窗格。

## 2 目标与验收标准

- 目标：交付命令面板浮层，动作与连接两类条目同源可检索、可键盘操作，`F1` / `Ctrl+Shift+A` 唤起；同时修掉「点击终端内容不切换焦点分屏」的缺陷。
- 验收标准：
  - 给定面板已打开并输入「分屏」，应列出分屏类动作并在回车后执行该动作且关闭面板。
  - 给定已保存连接 `web-01`，在面板输入 `web` 并回车，应直接为该连接开标签。
  - 给定四组输入分别命中前缀、词边界、子序列与空输入，结果顺序应依次下降；空输入按最近使用倒序。
  - 给定一条不可用动作（未接线或启用条件为假），该项置灰且上下键不停留。
  - 每项右侧显示该动作的首个快捷键；无键位的动作不显示占位。
  - 给定两个分屏，点击非焦点分屏的终端内容，应把该分屏与其激活标签设为焦点，后续快捷键作用于该会话。
  - 给定中文输入法组合中按 `Enter` 或上下键，面板不执行、不移动选中；组合结束后回车才执行。

## 3 范围边界

| 范围内 | 范围外 |
| --- | --- |
| `web/src/shell/palette/**` 的模型、模糊排序、按键意图、浮层渲染 | 快捷命令数据源与发送（`FR-030` 依赖 S7 的 `snippet_*` 命令与快捷命令管理，由 PU-019 承接，见遗留台账） |
| `app.command-palette` 动作接线、`ui` 切片打开态与最近使用记忆 | 设置项数据源跳转（`FR-031`，由 PU-025 承接） |
| 终端内点击即聚焦本分屏（`SlotView` 原生捕获监听）与面板关闭后的焦点回交 | 菜单栏、右键菜单与快捷键路由的改造；分屏拖拽语义 |
| 命令面板与对话框互斥、空态最近使用项 | 设置界面、工具栏与面板容器 |

## 4 已知约束

- 注册表是动作清单的唯一来源；命令面板不得另写条目表。
- 连接条目命中后等价单击连接清单：`useLayoutStore.openTab`，落在当前窗口焦点分屏。
- 最近使用只记动作与连接两类，运行期记忆、不落盘（`DD-0001` 4.3.4）。
- 连接库按 1000 条压测，面板单次最多渲染 50 条，超出部分靠继续输入收窄。
- 终端经 portal 渲染，合成事件不经过 `SlotView`，聚焦只能靠原生捕获监听补。
- 输入法组合期间不处理按键（`DD-0001` 4.3.4「按键解析顺序」第 1 条）。

## 5 关联产物

| 阶段 | 文件 | 状态 |
| --- | --- | --- |
| S3 | `web/src/shell/palette/search.ts` | done |
| S3 | `web/src/shell/palette/model.ts` | done |
| S3 | `web/src/shell/palette/keys.ts` | done |
| S3 | `web/src/shell/palette/Palette.tsx` | done |
| S3 | `web/src/stores/ui.ts`（面板打开态与最近使用） | done |
| S3 | `web/src/shell/layout/SlotView.tsx`（终端点击聚焦） | done |
| S3 | `web/src/shell/terminal/controllers.ts`（`focusInput`） | done |
| S4 | `.harness/tasks/active/TASK-0021/review.md`（RV-0008 v1.0） | confirmed |

## 6 阶段状态

| 阶段 | 状态 | 门禁 | 确认人 / 日期 |
| --- | --- | --- | --- |
| S3 实现 | done | — |  |
| S4 评审 | done | G4 已确认 | OWNER / 2026-11-27 |

## 7 任务分解

| 子任务 ID | 阶段 | 描述 | 依赖 | 状态 | 产物 | 更新记录 |
| --- | --- | --- | --- | --- | --- | --- |
| TASK-0021/S0 | S0 | 建任务与交接文件 | — | done | 本文件、handoff-context.md、work-log.md | 2026-11-27 建任务 |
| TASK-0021/S3-01 | S3 | 模糊匹配与四级排序纯函数 | S0 | done | `palette/search.ts`、`palette/search.test.ts` | 2026-11-27 11 条用例 |
| TASK-0021/S3-02 | S3 | 条目模型：动作与连接两类数据源、置灰原因、快捷键提示 | S3-01 | done | `palette/model.ts`、`palette/model.test.ts` | 2026-11-27 6 条用例 |
| TASK-0021/S3-03 | S3 | 浮层渲染、键鼠交互与 `ui` 切片打开态 | S3-02 | done | `palette/Palette.tsx`、`stores/ui.ts`、`shell.css`、`zh-CN.json` | 2026-11-27 新增 9 条文案键与 3 个令牌 |
| TASK-0021/S3-04 | S3 | 动作接线与外壳挂载，前端全绿 | S3-03 | done | `actions/invoke.ts`、`shell/Shell.tsx` | 2026-11-27 tsc/eslint 0 error、277 条用例 |
| TASK-0021/S3-05 | S3 | 修终端点击不聚焦：`slot-body` 原生捕获监听，按需 `activateTab` | S3-04 | done | `shell/layout/SlotView.tsx` | 2026-11-27 首屏 99.86KB gzip |
| TASK-0021/S3-06 | S3 | 按 `RV-0008` 整改 R-001 至 R-010：IME 守卫、焦点回交、空态最近使用、层级互斥、追溯与台账 | S3-05 | done | `palette/keys.ts`、`Palette.tsx`、`invoke.ts`、`controllers.ts`、`TerminalView.tsx` | 2026-11-27 24 文件 285 条用例全绿 |
| TASK-0021/S4-01 | S4 | G4 评审与复评；R-011 至 R-013 转 S7 同批 | S3-06 | done | `review.md`（v1.0） | 2026-11-27 复评通过 blocking 0；OWNER 回执四项走查通过并确认 G4 |

## 8 阻塞项

无

## 9 变更记录

| 日期 | 变更 | 作者 |
| --- | --- | --- |
| 2026-11-27 | 初始建任务（基于模板 1.1） | task-coordinator |
| 2026-11-27 | 收窄范围：`FR-030` 快捷命令源依赖 PU-019 的数据层，`FR-031` 设置项由 PU-025 承接 | task-coordinator |
| 2026-11-27 | S3 编码完成，登记两项遗留（`FR-030` 数据源、单次渲染上限），转入 S4 | code-generator-js-ts |
| 2026-11-27 | OWNER 反馈点击终端不切换焦点，纳入本任务修复：`SlotView` 改用原生捕获监听 | code-generator-js-ts |
| 2026-11-27 | `RV-0008` 退回 S3：R-001 至 R-010 全部整改，台账同步为 43 条未接线并新增三项遗留 | code-generator-js-ts |
| 2026-11-27 | `RV-0008` v0.2 复评通过（blocking 0）；新增 R-011 至 R-013 转 S7 同批；待 OWNER 回执走查后确认 G4，回执前不关单归档 | code-reviewer |
| 2026-11-27 | OWNER 回执 `TP-058` 四项真机走查通过，`review.md` 升 1.0，G4 确认，任务关单 | OWNER |

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-19 | 任务粒度改为「一个任务一个可验收交付物」：`stage` 只填单阶段，`related_tasks` 只记上游；原始诉求仅根任务保留、下游引用；关联产物与阶段状态只列本任务；任务卡与分解合并、日志倒序、stakeholder 与确认人固定 OWNER、节引用用标题名 |
