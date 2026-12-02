# 任务接手协议

目标：任何 AI 在任何会话、任何模型下，都能在几分钟内正确接续在办任务，**不重复、不覆盖、不臆测**。

角色与干系人见 `workflow/roles.md`，标识以 `manifest.json` 的 `stakeholders` 为准（本项目 `OWNER`，不记姓名）。任务模式见 `manifest.json` 的 `task_modes`：full 读三份留痕，lite 只读 `task.md`（交接、日志、评审在其中）。

## 1 接手顺序（必须按此顺序读）

1. `AGENTS.md` —— 工作规范。
2. `.harness/manifest.json` —— 阶段定义、ID 约定、路径映射（机器可读，优先于本文件的描述性文字）。
   `.harness/workflow/token-efficiency.md` —— 工作过程的 token 效率规范；与工作规范同读，约束工具调用方式但不降低质量与门禁。
3. `.harness/tasks/INDEX.md` —— 活跃任务列表；**这是默认唯一检索入口**，不要扫描 `tasks/archive/`。
4. 匹配到任务后，先看 `task.md` 的 `mode` 字段，按模式读取：
   1. **full**：`handoff-context.md`（现状与下一步）→ `task.md`（原始诉求、验收标准、任务分解）→ 项目级正式文档（只读到当前阶段，进度看 `docs/04-implementation-plan.md`）→ `work-log.md` 最前面若干条（最新在最前）。
   2. **lite**：只读 `task.md` 一份，按「模式判定 → 原始诉求 → 任务分解 → 交接摘要 → 工作日志（最新若干条）→ 评审结论」顺序读；它不建独立交接与日志文件。
   3. 两种模式都要读项目正式文档，且只读到当前阶段为止；lite 不省这一步。
5. 若任务目录下存在 `<子任务ID>/` 子目录，说明该子任务需独立交接：按同样顺序读子目录内的 `task.md` 与 `work-log.md`。
6. 若需要领域背景，再按 `knowledge/INDEX.md` 定向读取条目。

## 2 分支判断

- **有同任务留痕且未关单** → 续做。从「任务分解」中第一个 `todo` 且依赖已满足的子任务继续；不要重做已完成项。
- **匹配到的任务已 `done`，或上游交付物已过门禁** → 不为该任务续做：按 S0 为下一个交付物新建任务，`related_tasks` 填上游任务 ID，原始诉求只引用根任务不复述。
- **没有匹配任务** → 用 `task-coordinator` 新建：分配 `TASK-xxxx`、按 `manifest.task_modes` 定级并写明理由、按模式建留痕文件、登记 INDEX、写接手日志。
- **lite 任务范围膨胀** → 立即升 `full`，补建 `handoff-context.md` 与 `work-log.md`，在变更记录写明原因；不得为省事反向降级。
- **任务状态为 `blocked`** → 先读阻塞项，能解则解；不能解则向用户说明并等待，不得绕过。
- **需求或设计未确认** → 停在门禁处，向用户请求确认，不得推进。
- **S4 评审** → 必须新开会话接手，不得与实现共用上下文（见 `roles.md`）。

## 3 接续后的强制动作

1. full 更新 `handoff-context.md`；lite 更新 `task.md` 的「交接摘要」节。两者都要重写「一句话现状」「当前卡点」「下一步」「必读文件清单」，使其反映最新状态。
2. full 在 `work-log.md` **最前面**写接手记录；lite 在 `task.md`「工作日志」节最前面写。倒序，最新在上，格式：

```
- [YYYY-MM-DD HH:MM] [S0] [接手] 从 <上一状态> 接续；已完成 <列表>；下一步 <具体动作>
```

3. 更新「任务分解」中对应子任务状态为 `in_progress`。
4. 完成一个子任务后立即改为 `done`，并同步「阶段状态」表。

## 4 禁止事项

- 禁止删除或改写 `work-log.md` 历史条目；更正用新条目写在最前面说明。
- 禁止扫描 `tasks/archive/` 寻找「参考做法」；确有必要时需用户明确指定任务 ID。追溯原始诉求属例外：可按在办任务的 `related_tasks` 直接打开指定归档任务，不做目录遍历。
- 禁止直接编辑 `.workbuddy/skills/` 或 `.claude/skills/`（是链接）。
- 禁止把知识条目的结论当需求；知识只用于理解意图，需求以已确认的 `docs/01-requirements.md` 为准。
- 禁止在未读 `task.md` 的情况下开始实现。
- 禁止手写章节编号；写完文档必须运行 `markdown-number-fix.py`。

## 5 评审提示词（开发任务收尾必备）

S3 开发任务结束、准备进入 S4 评审时，交出方必须生成一段**可直接粘贴到新会话**的评审提示词，做两件事：

1. full 写入 `handoff-context.md` 的「评审提示词」一节；lite 写入 `task.md` 的「交接摘要」节（与代码、任务卡一起提交）；
2. 在会话回复中原文贴给用户，不要只给路径。lite 评审结论写回 `task.md` 的「评审结论」节，不另建 `review.md`。

提示词的必含要素：

- 任务 ID、阶段（S4）与评审范围：按 crate 或变更集列到具体路径，禁止「全部代码」；
- 要用的技能与模板：`code-reviewer`；full 用 `templates/204-review.md`，lite 用 `templates/206-task-lite.md` 的「评审结论」节；
- 必读输入：`task.md`、full 另有 `handoff-context.md` 与 `review.md`（复评时）、源码路径、`standards/`、已确认设计的标题名或 ID；
- G4 判据：blocking 为 0，结论须为用户可确认的一句话；
- 已登记的偏离与待确认项（例如仅 UTF-8、Windows ACL、断线横幅带按钮），要求评审据此判定是否接受；
- 产出位置与命名：full 为 `.harness/tasks/active/<TASK-ID>/review.md`，lite 为同任务 `task.md` 的「评审结论」节；复评在原文追加复核记录，不覆盖；
- 明示「新会话、不读实现过程日志」的角色分离要求。

## 6 换模型交接清单（交出方）

在会话即将中断、上下文过长或需要换模型时，交出方应确保：

- [ ] full 的 `handoff-context.md` / lite 的 `task.md`「交接摘要」已更新到最新状态
- [ ] 「任务分解」状态与实际一致
- [ ] full 的 `work-log.md` / lite 的 `task.md`「工作日志」已在最前面写入最后一条记录
- [ ] 未决问题 `Q-xxx` 已写入需求文档
- [ ] 门禁状态已明确记录（G1 / G2 / G4：已确认 / 待确认，确认人 `OWNER`）
- [ ] 开发任务收尾时「评审提示词」已写入交接摘要，并在回复中原文贴出
- [ ] 改动过的文档已运行 `markdown-number-fix.py`，`harness-check.py` 无 error
- [ ] `.harness/tmp/<会话ID>/` 已用 `clear-ai-tmp` 脚本清除（不手工删除，见 `workflow/ai-temp-files.md`）
