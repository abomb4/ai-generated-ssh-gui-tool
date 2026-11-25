---
template_version: 1.1
doc_id: TASK-0009
title: "AI 临时文件使用规范与安全清理脚本"
status: archived
stage: S5
owner: task-coordinator
stakeholder: OWNER
priority: P1
created: 2026-11-25
updated: 2026-11-25
related_tasks: []
---

# 任务：AI 临时文件使用规范与安全清理脚本

## 1 原始诉求

@d:\Workspaces\buddy\terminal-tarui\.devdata\ai-temp-files.md  由于老是出现临时文件的删除指令，需要确认，非常的烦，现在你需要根据之前的临时文件使用情况，制定一个临时文件使用规范，让所有 AI 操作过程中留下的临时文件全部归拢到一起，并且提供安全的临时文件清理脚本 ps1 与 sh 。
这样用完临时文件后直接调用脚本进行清理，不会弹窗让我确认。
清理脚本需要安全，不删错文件。
为了支持并行，可以让清理脚本接收一个参数，比如 ./clear-tmp.sh task-0007 ，则删除临时目录/task-0007 ；意思就是临时文件要按照会话归拢到临时目录下的一个目录中，方便清理与多 session 并行；注意此处描写的 shell 名字未必正确，你想一个好的。
脚本应当放在 harness 资产里面，临时文件的目录或许也应该放进去，外层 gitignore 加好。
或许需要 .gitkeep ，结构你选一种干净的。

（用户消息中同一段诉求重复发送两次，此处保留一份原文，不改写措辞。）

## 2 目标与验收标准

- 目标：AI 操作产生的一次性文件全部落在同一临时根目录下并按会话隔离，清理只需一条固定命令且不会误删或弹确认。
- 验收标准：
  - 给定任意一次性输出，应写入 `.harness/tmp/<会话ID>/`，不在仓库根、`web/`、`docs/`、`.devdata/` 散落。
  - 给定 `task-0007`，执行 `bash .harness/scripts/clear-ai-tmp.sh task-0007`，应只删除 `.harness/tmp/task-0007/`。
  - 给定同一会话 ID，执行 `.harness/scripts/clear-ai-tmp.ps1 task-0007`，行为一致且不提示确认。
  - 给定并行会话 `task-0007` 与 `task-0009`，清理前者后后者应完好无损。
  - 给定非法会话 ID（含 `/`、`..`、大写、下划线）、符号链接或目标不是临时根目录的直接子目录，脚本应拒绝删除。
  - 给定目标不存在，脚本应提示无需清理并成功退出，重复执行不产生额外副作用。
  - 给定无参数、`-h`、`--help` 或 `-Help`，脚本应只打印帮助，不执行任何删除。
  - 给定 `.gitignore`，`.harness/tmp/` 下内容应被忽略，`.gitkeep` 应保留入库。
  - 给定改动后的 `.harness` 资产，`python .harness/scripts/harness-check.py` 应 0 error。

## 3 范围边界

| 范围内 | 范围外 |
| --- | --- |
| 临时文件规范文档、两个清理脚本、临时根目录与 `.gitkeep` | 产品源码、需求与设计文档 |
| `.gitignore`、`manifest.json`、`.harness/README.md`、`AGENTS.md` 的配套登记 | 既有临时文件台账 `.devdata/ai-temp-files.md` 的实际清理执行 |
| `harness-check.py` 对临时目录的排除、实现计划登记、任务留痕 | 其他在办任务的业务代码与 `web/dist/` 等工具链产物 |

## 4 已知约束

- 用户明确要求清理脚本不弹确认，且支持按会话参数并行清理。
- 用户示例脚本名为 `clear-tmp.sh`，并明确允许另取更好的名字；本任务取 `clear-ai-tmp.sh` 与 `clear-ai-tmp.ps1`。
- Shell 规范默认「无参数只打印帮助」，但用户明确要求位置参数即执行指令；以用户指令为准，同时保留无参数与帮助参数只打印帮助。
- 改动 `.harness` 后必须运行 `harness-check.py`，有 error 先修资产。

## 5 关联产物

| 阶段 | 文件 | 状态 |
| --- | --- | --- |
| S0 | `.harness/workflow/ai-temp-files.md` | done |
| S0 | `.harness/scripts/clear-ai-tmp.sh` | done |
| S0 | `.harness/scripts/clear-ai-tmp.ps1` | done |
| S0 | `.harness/tmp/.gitkeep` | done |
| S0 | `.gitignore`、`manifest.json`、`.harness/README.md`、`AGENTS.md`、`docs/04-implementation-plan.md` | done |
| S0 | `.harness/scripts/harness-check.py` | done |

## 6 阶段状态

| 阶段 | 状态 | 门禁 | 确认人 / 日期 |
| --- | --- | --- | --- |
| S0 流程资产落地 | archived | G5 已确认 | OWNER / 2026-11-25 |

## 7 任务分解

| 子任务 ID | 阶段 | 描述 | 依赖 | 状态 | 产物 | 更新记录 |
| --- | --- | --- | --- | --- | --- | --- |
| TASK-0009/S0 | S0 | 建任务与交接文件 | — | done | 本文件、handoff-context.md、work-log.md | 2026-11-25 |
| TASK-0009/A-01 | S0 | 编写临时文件使用规范 | S0 | done | `.harness/workflow/ai-temp-files.md` | 2026-11-25 |
| TASK-0009/A-02 | S0 | 编写并自测 sh 清理脚本 | A-01 | done | `.harness/scripts/clear-ai-tmp.sh` | 2026-11-25 |
| TASK-0009/A-03 | S0 | 编写并自测 ps1 清理脚本 | A-01 | done | `.harness/scripts/clear-ai-tmp.ps1` | 2026-11-25 |
| TASK-0009/A-04 | S0 | 临时根目录、忽略规则与资产登记 | A-01 | done | `.harness/tmp/`、`.gitignore` 等配套资产 | 2026-11-25 |
| TASK-0009/A-05 | S0 | 行为验证与资产自检 | A-02、A-03、A-04 | done | 工作日志 | 2026-11-25 |

## 8 阻塞项

无。

| ID | 原因 | 影响子任务 | 解除条件 | 状态 |
| --- | --- | --- | --- | --- |
| — | 无 | — | — | closed |

## 9 变更记录

| 日期 | 变更 | 作者 |
| --- | --- | --- |
| 2026-11-25 | 建任务并完成规范、双平台脚本、目录与忽略规则、资产登记及验证 | task-coordinator |
| 2026-11-25 | 实机清理验证通过，OWNER 确认 G5 并归档 | task-coordinator |

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-19 | 任务粒度改为「一个任务一个可验收交付物」：`stage` 只填单阶段、`related_tasks` 只记上游；原始诉求仅根任务保留、下游引用；关联产物与阶段状态只列本任务；任务卡与分解合并、日志倒序 |
