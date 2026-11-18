# 软件开发流水线（SDLC）

所有任务按 S0 → S5 顺序推进。**三个硬门禁不可跳过**（G1 需求确认、G2 设计确认、G4 评审通过）；跳过门禁产出的代码视为无效。

角色与干系人定义见 `workflow/roles.md`：干系人固定 `OWNER`（唯一真人，不记姓名），其余角色由 AI 按阶段承担。

## 1 总览

| 阶段 | 名称 | 角色技能 | 输入 | 输出 | 门禁 |
| --- | --- | --- | --- | --- | --- |
| S0 | 任务接手 | `task-coordinator` | 用户任务描述 | `task.md`（含分解）、`handoff-context.md`、`work-log.md` | — |
| S1 | 需求分析 | `requirements-analyst` | 任务卡、知识库 | `docs/01-requirements.md` | **G1 硬门禁** |
| S2 | 设计 | `design-writer` | 已确认需求 | `docs/02-architecture-design.md`、`docs/03-module-design-*.md` | **G2 硬门禁** |
| S3 | 编码 | `code-generator-*` | 设计文档、代码规范 | 源码、测试 | — |
| S4 | 评审 | `code-reviewer` | 源码、规范、设计 | `review.md` | **G4 硬门禁** |
| S5 | 归档与沉淀 | `knowledge-curator` | 任务全量产物 | 归档目录、知识库更新 | G5 软门禁 |

## 2 S0 任务接手

1. 按 `workflow/handoff.md` 的顺序完成接手检查。
2. 新任务分配 `TASK-<四位序号>`，序号在 `tasks/INDEX.md` 中登记，不复用。
3. 用 `templates/201-task.md` 建任务卡，**任务分解写在同一个文件的「任务分解」一节**，不另建文件；**逐字保留**用户原始诉求，且全文件只保留一份。
4. 用 `templates/202-handoff-context.md` 写交接摘要，`next_action` 必须是一个具体动作。
5. 用 `templates/203-work-log.md` 建日志，在**最前面**写一条接手记录。
6. 仅当子任务满足以下任一条件时，才在任务目录下建 `<子任务ID>/` 子目录并复用对应模板：需要独立交接、含 3 个以上可独立验收产物、产物超过 3 个文件。

**退出条件**：`task.md`、`handoff-context.md`、`work-log.md` 三件齐全，INDEX 中已登记。

## 3 S1 需求分析

1. 读任务卡、知识库索引与相关条目；只提取与当前任务相关的知识。
2. 用 `templates/101-requirements.md`，逐节填写：背景目标、**干系人与角色**、范围、**使用场景**、术语、功能需求、非功能需求、**数据需求**、约束限制、**假设与依赖**、待确认问题、追问记录、验收清单。
3. 每条需求给全局 ID：`SC-001`、`FR-001`、`NFR-001`、`C-001`、`A-001`、`Q-001`。
4. 每条需求必须有**可验证的验收标准**，禁止「体验好」「性能高」这类不可测描述。
5. 场景与功能要互相覆盖：每个场景至少一条 FR，每条 FR 至少被一个场景支撑；缺一即需求不完整。
6. 不确定项写进 `Q-xxx`，并说明影响范围与建议选项；**不得自行假设后当作既定需求**。追问过程记在「追问记录」，结论回流到 `Q-xxx`。
7. 文档写到 `docs/01-requirements.md`（编号与命名见 `docs/README.md`，新文档要登记到该文件的文档清单表）。
8. 自检：`python .harness/scripts/doc-lint.py --gate`，必须 0 error。它按模板逐项校验章节齐全与顺序、表格列、ID 格式与唯一性、引用是否落地、场景与功能是否互相覆盖、模糊表述与模板占位符残留。
9. 文档状态置为 `review`，提交用户确认。

**退出条件 / G1 硬门禁**：`doc-lint --gate` 无 error，且用户明确表示需求无问题，文档状态改为 `confirmed`，`confirmed_by` 填 `OWNER` 并在变更记录中记录日期。

> AI 不得自行判定门禁通过。即使用户催促进入下一步，也必须先取得对需求文档的明确确认；若用户明确要求豁免，必须在 `work-log.md` 记录豁免理由与授权人，且不得删除 `Q-xxx` 中的未决问题。

## 4 S2 设计

设计必须**层层递进**，先架构后模块，不得跳级。

1. **架构设计**（`templates/102-architecture-design.md`）：目标与原则 → 上下文与边界 → 总体架构（含组件 `CMP-xxx` 表）→ **部署与运行视图** → 技术选型 → **外部接口清单 `IF-xxx`** → 关键机制 → **安全威胁与数据分级** → NFR 落实 → 约束落实 → ADR → **演进与兼容** → 风险 → 需求追溯 → 完成度自检。
2. 每个重要取舍写一条 ADR（`ADR-001` 起）：背景、备选方案、结论、理由、后果（必须含负面代价）。
3. **模块设计**（`templates/103-module-design.md`，**一个模块一份**）：逐个模块写职责边界、总体设计、详细设计、**接口契约 `API-xxx`**、错误码、**配置项清单**、约束、非功能、测试策略、需求追溯、完成度自检。每份保存为 `docs/03-module-design-<组件ID>.md`，`doc_id` 仍为 `MOD-<架构序号>-<模块序号>`；`doc-lint` 扫描 `docs/` 下所有编号文档，自动发现并同批校验。
4. 每个 `FR-xxx` 与 `NFR-xxx` 都必须能追溯到具体设计章节或模块，出现孤儿需求即设计不完整；每条 `A-xxx` 必须有验证方式或被明确接受为风险。
5. 提交前逐项过「完成度自检」，有未勾选项不得请求确认。
6. 自检：把需求与设计文档一起交给 `doc-lint`（跨文档追溯只有同批检查才成立）：
   ```bash
   python .harness/scripts/doc-lint.py --gate
   ```
   必须 0 error。它校验：需求中每条 `FR` / `NFR` / `C` 是否都被设计覆盖、组件 `CMP` 与模块 `doc_id` 是否对应、ADR 是否有正文、接口引用的错误码是否已登记。
7. 文档状态置为 `review`，提交用户确认。

**退出条件 / G2 硬门禁**：`doc-lint --gate` 无 error，且用户明确确认设计，文档状态改为 `confirmed`，`confirmed_by` 填 `OWNER` 并记录日期。规则同 G1。

## 5 S3 编码

流程、留痕与完成判据统一见 `workflow/coding.md`，本文件不重复。

1. 按 `workflow/coding.md` 执行：读通用规范 → 读语言规范 → 对齐接口契约 → 实现 → 测试 → 自查 → 留痕。
2. 语言特化由对应的 `code-generator-*` 技能承接；规范分层为通用 `standards/_common.md` 与语言 `standards/<语言>.md`，冲突时以更严格者为准。
3. 每个子任务完成后更新「任务分解」状态，并在 `work-log.md` **最前面**写一条新记录。
4. 实现会话结束即可，**不要顺手评审自己的代码**——评审必须在 S4 的新会话进行。

## 6 S4 评审

1. 用 `templates/204-review.md`，由 `code-reviewer` **在新会话**中执行，不读实现过程日志。
2. 对照 `standards/` 与已确认设计逐项检查：门禁与追溯、接口契约一致性、命名、错误处理、并发安全、安全规范、测试覆盖。
3. 问题分 blocking / minor，每条引用具体规范章节或设计章节；无依据的「风格偏好」不得列为问题。
4. 有 blocking 问题则回到 S3 修复并重新评审（同样需新会话）。

**退出条件 / G4 硬门禁**：`review.md` 结论为「通过」，blocking 问题数为 0，用户确认后状态置 `confirmed`。

## 7 S5 归档与沉淀

1. 用户确认任务完成后，将整个任务目录移到 `tasks/archive/<TASK-ID>/`。
2. 从 `tasks/INDEX.md` 移除该任务，写入 `tasks/archive/INDEX.md`（归档索引）。
3. 用 `knowledge-curator` 抽取可复用经验：每条不超过一屏，带来源与日期，写入 `knowledge/` 并更新 `knowledge/INDEX.md`。
4. 过程流水账留在归档的工作日志中，**不要**搬进知识库。
5. 归档后运行 `python .harness/scripts/harness-check.py`，确认索引与资产仍然自洽。

## 8 追溯要求

| 链路 | 标识 | 存放位置 |
| --- | --- | --- |
| 任务 → 需求 | `TASK-xxxx` → `FR-xxx` | `docs/01-requirements.md` 头部的 `related_tasks` 与任务卡 |
| 场景 → 需求 | `SC-xxx` → `FR-xxx` | 需求文档「使用场景」与「功能需求」 |
| 需求 → 设计 | `FR-xxx` → 组件 `CMP-xxx` / 模块 | 设计文档追溯表 |
| 设计 → 代码 | `API-xxx` / 模块名 → 文件 | 代码注释头标注 `Ref: TASK-xxxx/FR-xxx` |
| 决策 → 依据 | `ADR-xxx` / `D-xxx` | 设计文档与知识库 |

任何一层出现无来源的内容，视为流程缺口，先补链路再继续。

## 9 资产自检

`.harness` 的约束能自动检查的不靠自觉：

```bash
python .harness/scripts/harness-check.py                       # 资产自洽性（模板/技能/索引/任务目录）
python .harness/scripts/doc-lint.py --gate [文档...]            # 正式文档合规性（结构/ID/追溯/表述），缺省扫 docs/
python .harness/scripts/markdown-number-fix.py <文件>           # 标题编号
```

- `harness-check.py` 校验 manifest 路径、技能 frontmatter、规范分层、模板字段、知识索引一致性、任务目录完整性、硬引用序号、标题编号，并会调用 `doc-lint` 检查 `docs/` 下的正式文档（需求与设计同批校验，跨文档追溯才成立）。换行不在检查范围内——由 `.gitattributes` 在 git 层保证。
- `doc-lint.py` 以**模板为 schema**：模板一改，校验自动跟着改。`--gate` 用于 G1 / G2 前；不加时按草稿标准，只提示未完成项。
- `confirmed` 状态的文档在 `harness-check.py` 中自动按门禁标准算 error——防止确认后又静默改动。

检查不通过先修资产，再谈业务。
