# AGENTS.md

AI 在本仓库工作的**唯一入口**。规范优先于习惯；与用户当前指令冲突时以用户指令为准。

`.harness/` 是**过程治理层**，不替代交付有效性验证：真机兼容、性能基准、用户反馈与商业取舍仍由干系人另行确认，门禁全绿不等于产品可用。边界详见 `.harness/README.md`。

## 1 项目用途

本仓库用于开发 **Lithium Terminal**（简称 **LithTerm**）：一款跨平台桌面 SSH 终端客户端，目标是替代 Xshell / WindTerm 等工具，具备连接管理、隧道、SFTP、多标签分屏、命令面板、明暗主题等能力，且内存与启动开销显著低于 Electron 方案。当前处于需求阶段，工程文档在 `docs/`，AI 工程资产在 `.harness/`。

## 2 干系人与角色

本项目是**单人 + AI 协作**。干系人固定为 `OWNER`，**文档与确认人字段一律写 `OWNER`，不写真实姓名**；其余角色（分析 / 设计 / 实现 / 评审 / 沉淀）由 AI 按阶段承担，唯一强制分离的是「实现」与「评审」——评审必须新开会话。详见 `.harness/workflow/roles.md`。

## 3 工作规范（必读，按优先级）

1. **先接手**：任何任务先读 `.harness/workflow/handoff.md`，检查 `.harness/tasks/INDEX.md` 与 `.harness/tasks/active/`。已有同任务留痕且未关单就续做，不重开、不覆盖；任务已关单则为下一个交付物新建任务（一个任务只承载一个可验收交付物）。
2. **过门禁**：严格按 `.harness/workflow/sdlc.md` 推进。需求未经用户确认，**禁止**进入设计；设计未经用户确认，**禁止**写业务代码；任务只在交付物过对应门禁后关单归档（文档类看 G1 / G2，代码评审看 G4）。
3. **单一事实源**：`.harness/` 是唯一权威。`.workbuddy/skills/`、`.claude/skills/` 是链接，**不要直接编辑**。
4. **逐步留痕**：任务卡、分解状态、交接摘要、工作日志写入 `.harness/tasks/active/<TASK-ID>/`。工作日志新记录写在**最前面**，不改写历史。
5. **知识短小**：可复用经验写入 `.harness/knowledge/`，每条控制在一屏内并标注来源任务与日期；过程流水账留在工作日志，不进知识库。
6. **代码有法**：S3 按 `.harness/workflow/coding.md` 执行。规范分两层——`standards/_common.md` 是语言无关的通用要求，`standards/<语言>.md` 只做落地与特化，**语言规范不得放宽通用条款**；不符合规范视为未完成。
7. **编号交给脚本**：标题**禁止手写编号**，也禁止手改已生成的编号。写完一律运行 `python .harness/scripts/markdown-number-fix.py <文件>`。同理，引用章节用标题名或 ID，**禁止「第 N 节」**这类硬引用。
8. **计划用脚本改**：`docs/04-implementation-plan.md` 只能经 `python .harness/scripts/plan-edit.py` 编辑，**禁止**逐段 `replace_in_file`。接手先 `show`，开工 `start`，改进度 `progress`，关单 `finish`，新增单元 `add-unit`（新切片必须给 `--scope`），台账 `leftover-add` / `leftover-close`，派生计数 `sync`，自检 `check`；每次写操作自动维护进度总览、空态说明、完成度自检（只勾模板条目）、`updated` 与变更记录。脚本缺操作时先扩脚本与自测，再改文档。
9. **改完自检**：改动 `.harness` 任何资产后运行 `python .harness/scripts/harness-check.py`，有 error 先修资产再继续。
10. **文档合规**：需求 / 设计 / 实现计划文档放在 `docs/`，文件名带两位数字前缀（`01-requirements.md`），编号只表示软件工程阶段顺序，规则见 `docs/README.md`。写完必须运行 `python .harness/scripts/doc-lint.py <文档...>`；请求 G1 / G2 前用 `--gate`，**0 error 才能请用户确认**。它按模板校验章节、表格列、ID 体系、追溯链与模糊表述——模板即 schema，不需要另维护规则清单。
11. **拷问需求**：需求分析必须追问到无歧义（每条关键需求至少 3 轮），不接受模糊答复，不自行假设。
12. **最小范围**：不擅自扩大改动；不确定就记入「待确认问题」并询问用户，不自行假设。
13. **换行交给 git，不要手工处理**：文本一律 **LF**，只有 Windows 专用脚本（`.ps1` / `.bat` / `.cmd`）用 CRLF，由 `.gitattributes` 在 add / checkout 时强制。**不必检查、也不必转换工作区换行**——即使某个脚本把文件写成了 CRLF，提交进仓库的仍是 LF，检出时自动还原。新增扩展名时在 `.gitattributes` 补一行即可。
14. **提交有规**：OWNER 已授权 AI 直接做**本地提交**；`push` / `tag` / `rebase` / `amend` / `reset` / 改 `git config` 仍需单独授权。提交前跑对应门禁、只暂存本轮文件、不提交构建产物；提交信息按 `.harness/skills/git-commit/SKILL.md` 的 type / scope / 正文格式写，提交后贴 `git log --oneline -1` 与 `git status --short` 作回执。该技能不在当前工具的技能列表里时，直接读该文件照做。
15. **临时文件归拢**：开工前读 `.harness/workflow/ai-temp-files.md`；会话 ID 只允许小写字母、数字与连字符（`task-0016-review` 合法，`TASK-0016-review` 非法）。用完**只能**用脚本清理：PowerShell 执行 `.harness/scripts/clear-ai-tmp.ps1 <会话ID>`，其它平台执行 `bash .harness/scripts/clear-ai-tmp.sh <会话ID>`；**禁止** `Remove-Item`、`rm`、`del` 或资源管理器手工删除 `.harness/tmp/**`。清理命令**单独执行**，不与 `harness-check`、`git status` 等拼成一条命令——批量命令被拒绝时会连带丢掉无关检查的结果。
16. **归档有脚本**：任务关单用 `python .harness/scripts/archive-task.py <TASK-ID>`，禁止直接 `Move-Item` / `mv`。
17. **省 token 不降质**：开工前读 `.harness/workflow/token-efficiency.md`。核心是文档一次成型、验证命令合并、调研先定位后读取、思考档位按阶段选。禁止以省 token 为由跳过门禁、实质编码或测试；缓存命中率已足够高，优化对象是轮次数与每轮新增 token。

## 4 目录速查

| 路径 | 内容 |
| --- | --- |
| `docs/` | 项目级正式文档：需求、架构、实现设计、实现计划；命名与编号见 `docs/README.md` |
| `.harness/manifest.json` | 机器可读的资产清单与阶段定义 |
| `.harness/workflow/` | 阶段门禁、编码流程、任务接手协议、角色定义、token 效率规范 |
| `.harness/standards/` | 通用与分语言代码规范 |
| `.harness/templates/` | 需求 / 设计 / 任务 / 评审留痕模板 |
| `.harness/skills/` | 角色技能（唯一副本） |
| `.harness/knowledge/` | 简短精准的项目知识与经验 |
| `.harness/tasks/active/` | 在办任务，默认只检索这里 |
| `.harness/tasks/archive/` | 已完成任务，默认不检索 |
| `.harness/tmp/` | AI 临时文件，按会话归拢；内容不入 git |
| `.harness/scripts/` | 编号脚本、计划编辑脚本（`plan-edit.py`）、资产自检、文档合规校验、代码行统计（`count-lines.py`）、技能链接脚本、临时文件清理脚本 |

详细用法见 `.harness/README.md`。
