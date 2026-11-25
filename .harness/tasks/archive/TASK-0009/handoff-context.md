---
template_version: 1.1
task_id: TASK-0009
updated: 2026-11-25 13:45
stage: S5
status: archived
stakeholder: OWNER
resume_from: "S5/已归档"
next_action: "无（任务已归档）"
---

# 交接摘要：AI 临时文件规范与清理脚本

## 1 一句话现状

临时文件规范、双平台清理脚本、临时根目录与忽略规则已完成并通过实机清理验证，G5 已确认，任务已归档。

## 2 已完成

- 规范文档 `.harness/workflow/ai-temp-files.md`：适用范围、目录结构、会话 ID 规则、使用与清理规则、并行与安全约束。
- `.harness/scripts/clear-ai-tmp.sh`：仅接受一个合法会话 ID，校验白名单、符号链接与物理父目录后删除，不提示确认。
- `.harness/scripts/clear-ai-tmp.ps1`：同等安全约束，显式 `-Confirm:$false`，兼容 Windows PowerShell 5.1 与 PowerShell Core。
- `.harness/tmp/.gitkeep` 与 `.gitignore`：临时内容不入库，仅占位文件入库。
- `manifest.json`、`.harness/README.md`、`AGENTS.md`、`docs/04-implementation-plan.md`、`harness-check.py` 已同步登记。

## 3 当前卡点

无（已归档）。

## 4 下一步（具体到动作）

1. 无（任务已归档）。

## 5 必须继承的关键决策

- 临时根目录固定为 `.harness/tmp/`，按会话直接子目录隔离；不在仓库其它位置产生 AI 临时文件。
- 会话 ID 白名单 `^[a-z0-9][a-z0-9-]*$`，长度不超过 64；禁止 `/`、`..`、大写、下划线与空格。
- 脚本名取 `clear-ai-tmp.sh` / `clear-ai-tmp.ps1`；位置参数即清理指令；不提供 `--all`。
- 无参数或帮助参数只打印帮助；非法参数拒绝删除；目标不存在时幂等成功。
- 会话 ID 直接用任务编号或随机串，禁止为生成 ID 额外获取当前时间。
- 用户指令优先于 Shell 规范「默认只打印帮助」条款：合法位置参数必须执行清理。
- 临时目录不参与 `harness-check.py` 的标题编号与硬引用扫描，避免临时 Markdown 误报。

## 6 不要做的事

- 不在仓库根、`web/`、`docs/`、`.devdata/` 新建一次性输出。
- 不给脚本增加 `--all` 或递归清理整个临时根目录的能力。
- 不改动 `web/dist/`、`web/node_modules/` 等工具链产物。
- 不改产品源码，不直接编辑 `.workbuddy/skills/` 或 `.claude/skills/`。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`（验收标准与任务分解）
4. `.harness/workflow/ai-temp-files.md`
5. `.harness/scripts/clear-ai-tmp.sh`、`.harness/scripts/clear-ai-tmp.ps1`
6. `.gitignore`、`.harness/manifest.json`、`.harness/README.md`、`docs/04-implementation-plan.md`
7. `work-log.md`（最新若干条）

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 不适用 | — |
| G2 设计 | 不适用 | — |
| G4 评审 | 不适用 | — |
| G5 归档 | 已确认 | OWNER / 2026-11-25 |

## 9 评审提示词

无（非编码任务）。

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-25 | 新增「评审提示词」节：开发任务收尾必须给出可直接粘贴的评审 prompt |
