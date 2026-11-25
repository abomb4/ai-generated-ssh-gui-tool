---
template_version: 1.0
task_id: TASK-0009
created: 2026-11-25
---

# 工作日志：AI 临时文件规范与清理脚本

## 1 状态摘要

- 当前子任务：全部交付物已完成，待 OWNER 试用后归档
- 上游：无（流程改进类临时任务）
- 下一步：OWNER 试用脚本并确认归档

## 2 日志

- [2026-11-25 13:45] [S0] [task-coordinator] 动作：按规范生成两路临时文件并双脚本清理；结果：无确认弹窗、并行隔离与自检均通过，OWNER 确认 G5；下一步：归档并提交
- [2026-11-25 13:41] [S0] [task-coordinator] 动作：为 `clear-ai-tmp.ps1` 增加 UTF-8 BOM；结果：Windows PowerShell 5.1 与 PowerShell Core 均正确解析中文帮助与错误信息，合法清理、非法参数拒绝、幂等与并行隔离在两端一致性通过；下一步：OWNER 试用后归档
- [2026-11-25 13:34] [S0] [task-coordinator] 动作：依据 `.devdata/ai-temp-files.md` 的历史台账建立临时文件规范与双平台清理脚本；结果：规范落在 `workflow/ai-temp-files.md`，`clear-ai-tmp.sh` 与 `clear-ai-tmp.ps1` 完成白名单、符号链接与物理父目录三重校验且不弹确认，`.harness/tmp/.gitkeep` 与 `.gitignore` 保证临时内容不入库，manifest、README、AGENTS、实现计划与 harness-check 已同步；验证：脚本帮助、合法清理、幂等、非法参数拒绝、并行隔离均通过，`harness-check.py` 0 error；下一步：OWNER 试用后归档

## 3 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：日志倒序（新在前）、模板版本溯源 |
