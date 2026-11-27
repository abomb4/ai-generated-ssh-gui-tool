---
template_version: 1.0
doc_id: RV-0006
doc_type: review
stage: S4
status: confirmed
stakeholder: OWNER
related_tasks: ["TASK-0019"]
reviewed_scope:
  - ".harness/scripts/plan-edit.py"
  - ".harness/scripts/tests/plan_edit_selftest.py"
  - "AGENTS.md（计划编辑条款）"
  - ".harness/workflow/token-efficiency.md"
  - "docs/README.md"
  - ".harness/README.md"
  - ".harness/manifest.json（scripts.plan_edit）"
based_on: ["PL-0001"]
reviewer: "code-reviewer"
version: 1.0
updated: 2026-11-27
---

# 代码评审：流程改进：实现计划文档的结构化编辑脚本

## 1 评审范围

| 类型 | 路径 / 模块 | 说明 |
| --- | --- | --- |
| 源码 | `.harness/scripts/plan-edit.py` | 全文 827 行：解析、表格编辑、派生段落、校验、原子写入与十个子命令 |
| 测试 | `.harness/scripts/tests/plan_edit_selftest.py` | 全文 221 行：在临时副本上跑完整变更序列 |
| 规范与登记 | `AGENTS.md` 的「工作规范」；`.harness/workflow/token-efficiency.md` 的「计划文档用脚本改」；`docs/README.md` 的「文档清单」与「校验」；`.harness/README.md` 的「约定」；`.harness/manifest.json` 的 `scripts.plan_edit` | 只核对「只能经脚本编辑」「子命令集合」「登记字段」三件事 |

未覆盖范围：

- `docs/01` 至 `docs/03`：本任务不涉及，未评审。
- 其它脚本（`doc-lint.py`、`harness-check.py`、`archive-task.py`）与 `markdown-number-fix.py`：只作为门禁与被调用方，未评审实现。
- `docs/04-implementation-plan.md` 的行级内容：只作为只读基线用于构造探针副本，不作为交付物评审。
- `work-log.md` 的实现过程日志：按角色分离要求未读。

复核执行（全部在本会话内实跑，副本放在 `.harness/tmp/review-0019/`）：

| 命令 | 结果 |
| --- | --- |
| `python .harness/scripts/tests/plan_edit_selftest.py` | 18 项断言全部通过 |
| `python .harness/scripts/plan-edit.py check` | 检查通过（0 issue） |
| `python .harness/scripts/harness-check.py` | 0 error，0 warning |
| `python .harness/scripts/doc-lint.py` | 4 个文档 0 error，0 warning |
| 探针：注入计数漂移 / 单元重复 | `check` 以 1 退出并报出具体条目与期望值，行为符合验收标准 |
| 探针：`--dry-run`、`sync` 幂等、`start` / `finish` 最小改动 | 未写入；二次 `sync` 提示已一致；单次写操作只改 7 至 10 行，LF 与末尾换行保持 |
| 探针：三态表缺列 / 必填单元格为空 / 跨状态复用任务编号 | 均未被 `check` 拦下，见 R-001、R-002 |

## 2 门禁与追溯检查

| 检查项 | 结果 | 说明 |
| --- | --- | --- |
| G1 需求已确认 | 不适用 | 流程改进类交付物无 `docs/01`：诉求与验收标准由 OWNER 于 2026-11-27 直接写入 `task.md` 的「原始诉求」「目标与验收标准」，`handoff-context.md` 的门禁表记为不适用 |
| G2 设计已确认 | 不适用 | 沿用 `templates/104-implementation-plan.md` 的十一章结构与 `task.md` 的「已知约束」，无 `docs/02` / `docs/03` |
| 代码标注 `Ref: TASK-xxxx/FR-xxx` | 否 | 模块 docstring 未标注追溯，见 R-010 |
| 引用的需求 ID 真实存在 | 不适用 | 交付物是工作流脚本，不引用 `docs/01` 的 FR / NFR 编号 |
| 实现与实现设计的接口契约一致 | 不适用 | 接口即 CLI 子命令；已核对模块 docstring（第 11 至 32 行）、`manifest.json` 的 `scripts.plan_edit.usage`、`AGENTS.md` 的「计划用脚本改」三处列出的子命令集合完全一致（`show` / `check` / `sync` / `start` / `progress` / `finish` / `add-unit` / `leftover-add` / `leftover-close` / `next-id`） |

## 3 问题清单

| ID | 级别 | 位置（文件:行） | 问题 | 依据（规范 / 设计） | 修复建议 |
| --- | --- | --- | --- | --- | --- |
| R-001 | blocking | `.harness/scripts/plan-edit.py:405-435`、`:397-401`、`:512-514` | `issues()` 只校验单元编号连续与重复、进行中承载任务、待开始是否占号、进度总览计数、空态说明、遗留台账、自检是否已勾选；**不校验三态表的列数，也不校验已完成行的「承载任务 / 验证证据」与待开始行的「验收判据 / 依赖」是否为空**。`finish_write()` 又先调用 `refresh_checklist()` 把「完成度自检」的所有 `- [ ]` 无条件改成 `- [x]`，于是「每个已完成单元都有承载任务与验证证据」「每个待开始单元都有可验证判据与依赖」这两条断言在无据时也被勾选，`check` 仍输出「检查通过：…完成度自检均一致」。实测副本：待开始行判据与依赖清空、已完成行承载任务改为 `—`、已完成行验证证据清空三种情形，`plan-edit.py check` 与 `doc-lint.py` 均报 0 error，即无任何一道防线能拦住。 | `templates/104-implementation-plan.md` 的「完成度自检」五条与「遗留与缺口台账」的必填口径；`task.md`「目标与验收标准」的写操作同步条款与 `check` 报错条款；`standards/_common.md` 的「错误处理」（不返回假成功）与「禁止清单」（为绕过门禁写的临时逻辑） | 在 `issues()` 增加行级校验：①每行单元格数等于表头列数；②已完成行「承载任务」匹配 `TASK-\d{4}` 且「验证证据」非空；③待开始行「验收判据」「依赖」非空；④进行中行「剩余判据」非空。把 `refresh_checklist()` 移到「上述校验全部通过」之后，未通过的项保持 `[ ]` 并列入失败原因。同步在自测里补三条负例（缺列、已完成行无证据、待开始行无判据），断言 `check` 以 1 退出且报出对应条目 |
| R-002 | minor | `.harness/scripts/plan-edit.py:617-624`、`:418-430` | `start --task` 只校验格式，不校验该编号是否已被「已完成」表占用：`start --unit PU-014 --task TASK-0004`（TASK-0004 属 PU-001）写入成功，`check` 仍报通过，形成「一个任务号承载两个单元」的矛盾事实。默认路径（不传 `--task`）自动取号，不会触发，故定为 minor。 | `templates/104-implementation-plan.md` 的「编号与状态口径」（任务编号只在单元开工时领取）；`task.md`「目标与验收标准」的首条；`standards/_common.md` 的「错误处理」（用户输入先校验再使用） | 把任务号唯一性校验从「仅进行中」扩到三态表：收集三张表的全部承载任务，`start` 的 `--task` 命中任一已用编号即报错并提示下一个可用编号；`issues()` 同步增加跨状态重复检查 |
| R-003 | minor | `.harness/scripts/plan-edit.py:379`、`:384-388`、`:325`、`:348`、`:444`、`:462` | 空态说明文案把章节号写死为「下一单元按 4.3 的依赖顺序取 PU-014」，章节编号由 `markdown-number-fix.py` 生成，章节顺序一变文案即错；该行插入后与随后的待开始标题之间没有空行，与文档其余段落间距不一致。另「合计」字面量在条件与构造中散落 4 处，未常量化。 | `AGENTS.md` 的「工作规范」（引用章节用标题名或 ID）与 `.harness/manifest.json` 的 `section_reference_rule`；`standards/_common.md` 的「常量与魔法值」 | 文案改为按标题名引用，例如「当前无进行中单元；下一单元按「待开始」表的依赖顺序取 {PU}」；插入空态说明时同时保证前后各一个空行；新增 `TOTAL_LABEL = '合计'` 常量替换 4 处字面量 |
| R-004 | minor | `.harness/scripts/tests/plan_edit_selftest.py:176-179` | 自测缺异常路径与关键验收点的有效断言：①空态说明的断言 `(bool(doing_rows) and not notes) or (not doing_rows and len(notes) == 1)` 在基线的进行中表非空时恒为真，「进行中表清空时补回空态说明」这条验收标准实际未被覆盖（本次关单 PU-035 才第一次走到该分支，并发现 R-003）；②未覆盖 `check` 报计数漂移、编号跳号、单元重复并以 1 退出；③未覆盖 `--dry-run` 不写文件、失败路径的 `.tmp` 残留。 | `standards/_common.md` 的「测试与提交」（覆盖正常 / 边界 / 异常三条路径；无测试的实现不算完成）；`task.md`「目标与验收标准」中关单、`check` 与自测三条 | 把进行中表清空后再关单的用例补成显式场景（先 `finish` 唯一进行中单元，再断言空态说明恰好出现一次且含下一单元编号）；新增三类 `check` 失败用例（改计数 / 删中间编号 / 复制行），断言退出码 1 且 stderr 含具体条目；补 `--dry-run` 前后字节比对 |
| R-005 | minor | `.harness/scripts/plan-edit.py:328`、`:241`、`:310`、`:147-152` | 未捕获异常直接抛堆栈：进度总览行缺列时 `refresh_overview` 取 `cells[7]` 触发 `IndexError`（实测 `sync` 输出完整 traceback 而非可读错误）；`units()` / `counts()` 取 `cells[1]`、`bump_minor` 对非数字版本触发 `ValueError`，同样走 traceback。 | `standards/_common.md` 的「错误处理」（错误必须携带上下文、统一错误出口） | 复用 R-001 的行级列数校验即可消除 `IndexError`；`bump_minor` 用正则校验版本号后抛出 `PlanError`；`main()` 兜底捕获 `PlanError` 之外的结构异常并输出「文档结构异常，建议先跑 check」 |
| R-006 | minor | `.harness/scripts/plan-edit.py:804`、`:740` | `--date` 不做格式校验，原样写入 `frontmatter.updated` 与变更记录：实测 `--date 2026-13-99` 被接受并落到文档。 | `standards/_common.md` 的「错误处理」（外部输入先校验再使用） | 用 `datetime.date.fromisoformat` 校验，非法即报错退出且不写文件 |
| R-007 | minor | `.harness/scripts/plan-edit.py:686-687` | frontmatter 缺 `version` 时，`add-unit` 写入空值 `version: `，同时变更记录回落到 `0.0`，产生空版本号。 | `templates/104-implementation-plan.md` 的 frontmatter 约定（`version` 为结构性调整的版本号）；`standards/_common.md` 的「错误处理」 | 缺 `version` 或格式不合规时直接报错，不执行结构性调整 |
| R-008 | minor | `.harness/scripts/plan-edit.py:71-78` | `HEADERS` 与 `templates/104-implementation-plan.md` 重复维护六张表的列定义。模板加列时脚本以 `PlanError` 失败（不写坏数据，方向正确），但与「表格列由模板决定」的约束相比仍是两份口径。 | `task.md`「已知约束」中「章节与表格列由模板决定」一条；`standards/_common.md` 的「设计与依赖」（单一职责、显式优于隐式） | 二选一：①从 `templates/104-implementation-plan.md` 解析表头作为期望值（模板是唯一 schema）；②保留常量，在模块 docstring 写明「改模板必须同步 `HEADERS` 与自测」 |
| R-009 | minor | `.harness/scripts/plan-edit.py:522-524` | 原子写入用同目录 `.tmp` 再 `replace`；`replace` 失败（权限、占用）时 `.tmp` 残留在 `docs/`，无清理路径。 | `standards/_common.md` 的「资源与内存」（正常、异常、取消、超时四条路径都要释放；临时文件在适用对象内） | `try / finally` 包住写入，失败时删除 `.tmp` 并抛出带路径的 `PlanError` |
| R-010 | minor | `.harness/scripts/plan-edit.py:1-33`；`.harness/standards/`（无 `python.md`） | 模块 docstring 未标注 `Ref: TASK-0019`；仓库新增 Python 工具脚本但没有 `standards/python.md`，`manifest.json` 的 `standards.by_language` 也未登记 python，`.harness/README.md` 的「约定」中「新增语言必须同时加语言规范与技能」未被覆盖（属既有缺口，非本任务引入）。 | `standards/_common.md` 的「命名」（代码标注 `Ref: TASK-xxxx/FR-xxx`）；`.harness/README.md` 的「约定」 | docstring 补一行 `Ref: TASK-0019`；Python 语言规范与 `python` 登记另开任务处理，本任务不改，记入遗留台账 |

## 4 规范执行情况

| 规范章节 | 结果 | 关联问题 |
| --- | --- | --- |
| 语言「不可让渡的硬约束」（逐条） | 不适用 | 仓库未登记 Python 语言规范，见 R-010；本次按 `_common.md` 逐条核对 |
| 设计与依赖 | 通过 | 解析 / 表格编辑 / 派生段落 / 校验 / 子命令五层职责清晰，无「到处加 if」的分支膨胀；`Plan` 一次持有内存副本，写操作收敛到 `finish_write` |
| 依赖注入与共享状态 | 通过 | 依赖（路径、日期、作者、dry-run）从 `main()` 显式传入；无模块级可变状态，`ROOT` / `HEADERS` / 正则均为只读常量 |
| 结构与括号 / 命名 | 通过 | 全文件有早返回与卫语句，最长函数 `refresh_progress_note` 约 28 行，未超 50 行与 3 层嵌套；命名表意，`Plan` / `Table` / `PlanError` 职责单一 |
| 常量与魔法值 | 有问题 | R-003（章节号「4.3」与「合计」字面量散落） |
| 错误处理 | 有问题 | R-005（结构异常走 traceback）、R-006（`--date` 未校验） |
| 资源与内存 | 有问题 | R-009（失败路径的 `.tmp` 残留） |
| 确定性与并发 | 通过 | 不依赖遍历顺序与时钟做业务判断（`--date` 只用于写入）；单进程顺序执行，无共享可变状态 |
| 安全 | 通过 | 无密钥与敏感信息；`--plan` 只接受已存在的文件并解析为绝对路径；写入走同目录原子替换，不执行外部命令 |
| 测试与提交（含静态检查） | 有问题 | R-004（异常路径与关键验收点缺有效断言）；仓库无 Python lint / 格式化配置，本次以人工走查代替，随 R-010 一并处置 |

## 5 结论

- 结论：存在 blocking 问题，退回 S3。
- blocking 问题数：1。
- minor 问题数：9。
- 遗留项处理：R-001 必须整改并复评（复评同样新开会话）。R-002 至 R-007 建议与 R-001 同批提交（同一文件、改动量小）；R-008 至 R-010 可由 OWNER 决定是否本任务处理，不处理则记入 `docs/04-implementation-plan.md` 的遗留台账并指定承接单元。已复核通过的部分：Markdown 仍是唯一事实源（无第二份数据文件，单次写操作只改 7 至 10 行、LF 与末尾换行保持）、写操作校验失败不落盘（`--dry-run` 与非法开工均实测字节不变）、模板六张表的列定义均被覆盖、治理侧四处登记（`AGENTS.md`、`token-efficiency.md`、`docs/README.md`、`.harness/README.md`、`manifest.json`）与脚本实际子命令集合一致。
- OWNER 确认：2026-11-27 会话中 OWNER 授权「直接确认」，G4 通过，本文档置 `confirmed`（v1.0）。

## 6 变更记录

| 版本 | 日期 | 变更内容 | 作者 |
| --- | --- | --- | --- |
| 0.1 | 2026-11-27 | 初稿（基于模板 v1.0）：新会话评审，未读 `work-log.md` 实现过程；实跑自测、`check`、`harness-check`、`doc-lint` 与 12 组边界探针，输出 1 条 blocking 与 9 条 minor | code-reviewer |
| 0.2 | 2026-11-27 | 追加复核记录：R-001 至 R-009 全部关闭，blocking 0，另记 4 条观察（O-001 至 O-004）；结论改为通过 | code-reviewer |
| 1.0 | 2026-11-27 | OWNER 确认 G4，文档置 confirmed；O-001 至 O-003 整改完成、O-004 转 `PL-0001` 遗留，见复核记录的观察处置 | task-coordinator |

## 7 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：门禁与追溯前置检查、问题分级、规范执行表（先语言硬约束、后通用各节）、结论二选一 |

## 8 复核记录（2026-11-27，`RV-0006` 复评）

本次复评为新会话，未读 `TASK-0019/work-log.md`；只依据 `task.md`、`handoff-context.md`、上文原问题条目、`.harness/standards/_common.md`、`.harness/templates/104-implementation-plan.md` 与整改后的代码和自测。上文原条目一律不改写，逐条记「关闭 / 未关闭」；新发现的问题按 `O-` 编号追加，不并入原 `R-` 序列。

### 8.1 复核方式与实测

| 项 | 结果与证据 |
| --- | --- |
| 门禁 | G1 / G2 仍为不适用（流程改进类交付物，诉求与验收标准由 OWNER 2026-11-27 写入 `task.md`），与初评一致，未重开 |
| 追溯 | `plan-edit.py:12`、`plan_edit_selftest.py:8` 均已标 `Ref: TASK-0019`；初评 R-010 指出的追溯缺失已补，R-010 的 Python 规范缺口已在 `PL-0001` 台账登记（承接「另开任务（Python 规范）」） |
| 自测 | `python .harness/scripts/tests/plan_edit_selftest.py` 41 条断言全部通过（初评 18 条） |
| 计划自检 | `python .harness/scripts/plan-edit.py check` 退出 0；`show` 显示已完成 11 / 进行中 1 / 未开始 23，合计 35，与单元表一致 |
| 资产自检 | `python .harness/scripts/harness-check.py` 0 error，0 warning |
| 文档合规 | `python .harness/scripts/doc-lint.py docs/04-implementation-plan.md` 0 error；95 条 `REF-002` warning 是单文档运行时无法回链 `01` / `02` / `03` 所致，与本任务无关 |
| 治理侧一致性 | `manifest.json` 的 `scripts.plan_edit.usage` 列出 10 个子命令（`show` / `check` / `sync` / `start` / `progress` / `finish` / `add-unit` / `leftover-add` / `leftover-close` / `next-id`），与 `plan-edit.py` 的模块 docstring 和 `build_parser()` 完全一致；`AGENTS.md` 的「计划用脚本改」仍规定只能经脚本编辑并列出 9 个（未列 `next-id`，属操作提示而非契约清单），与脚本不冲突；`manifest.json` 的 `selftest` 路径存在 |
| 探针 | 13 组，全部在 `.harness/tmp/task-0019-review-r2/` 的副本上执行，工作区文档未改；覆盖新切片 `add-unit`、进行中/已完成行必填为空、承载任务格式错、跨状态复用任务号、`sync` 遇验证证据为空、表头缺列、总览行缺列、`version` 缺失、非法日期、待开始行塞任务号、自造自检条目 |
| 评审视角 | 未采信交接摘要的自述结论，逐条回源码与副本实测核对 |

### 8.2 原 blocking 项复核（R-001）

| 检查点 | 结果 | 证据 |
| --- | --- | --- |
| 三态表列数校验 | 已补 | `units()` 对每行比对 `len(cells)` 与 `len(table.header)` 并抛 `PlanError`；`find_row()`、`update_row()` 同样拦截；探针「待开始表头删掉最后一列」→ `check` 退出 1，报出「表格列与约定不一致」并列出应有列与实有列 |
| 六张表逐行必填 | 已补 | `_cell_issues()` 遍历 `SECTION_TITLES`（已完成 / 进行中 / 待开始 / 进度总览 / 遗留台账 / 变更记录）：列数不符即报；除 `说明`、`备注` 外，单元格落在 `EMPTY_VALUES`（空、`-`、`—`）即报 |
| 已完成行「验证证据」 | 已补 | 探针清空 PU-001 的验证证据 → `sync` 退出 1，报「「已完成」第 88 行列「验证证据」为空」，文件字节不变 |
| 已完成行「承载任务」格式 | 已补 | `_unit_issues()` 要求已完成 / 进行中行的承载任务 `fullmatch(TASK-\d{4})`；探针改成 `TASK-19` → 报「不是任务编号」 |
| 待开始行「验收判据」「依赖」 | 已补 | 由 `_cell_issues()` 覆盖（两列均非可选）；分别清空即各自被点名 |
| 进行中行「剩余判据」 | 已补 | 探针清空 PU-035 的剩余判据 → `check` 退出 1，报「「进行中」第 104 行列「剩余判据」为空」 |
| 校验通过后才勾选自检 | 已实现且实测有效 | `finish_write()` 先跑 `content_issues()`，有问题即抛 `PlanError`，不进入 `refresh_checklist()` 也不落盘；探针「已完成行无证据 + 五行全部改回 `[ ]` + `sync`」→ 退出 1、文件字节不变、五个 `- [ ]` 原样保留 |
| 自测负例 | 已补 | `broken_case()` 覆盖 done-task / done-evidence / todo-criteria / todo-deps / missing-column / overview-drift / id-gap / duplicate-id 八条，每条断言退出码 1 且输出含指定条目；另有「写操作在内容校验失败时被拒绝且不勾选自检」的整链断言 |

判定：**关闭**。`content_issues()` 与模板五条自检一一对应（已完成有任务与证据；待开始有判据与依赖；未开始不占号；遗留有承接单元；编号连续无重复），勾选已有据。模板之外的自定义条目仍会被无据勾选，属边界外的新观察 O-002，不影响本条关闭。

### 8.3 任务号唯一性复核（R-002）

| 检查点 | 结果 | 证据 |
| --- | --- | --- |
| `start` 拒绝已完成表占用的编号 | 已实现 | `cmd_start()` 用 `assigned_tasks()` 取三态表已占编号；探针 `start --unit PU-014 --task TASK-0004`（TASK-0004 属已完成 PU-001）→ 退出 1，报「已被 PU-001 占用；任务编号不复用，下一个可用编号：TASK-0020」，文件字节不变 |
| 三态表跨状态重复检测 | 已实现 | `_unit_issues()` 汇总三态表任务号，重复即报；探针把 PU-035 的承载任务改成 `TASK-0004` → `check` 退出 1，报「任务 TASK-0004 同时承载 PU-001 与 PU-035」 |
| 未开始行占号 | 已实现 | `_unit_issues()` 对 `待开始` 行任一单元格命中任务编号即报；探针把 PU-014 的「切片」列填入 `TASK-0004` → 报「未开始却占用了任务编号」 |
| 自测覆盖 | 已有 | `plan_edit_selftest.py:266` 用已关单的 TASK-0099 复开工，断言输出含「占用」 |

判定：**关闭**。默认路径（不传 `--task`）与显式路径都被同一份三态占用集合约束，不再存在「一个任务号承载两个单元」的静默事实。

### 8.4 逐条判定（R-003 至 R-009）

| ID | 原级别 | 判定 | 证据 |
| --- | --- | --- | --- |
| R-003 | minor | 关闭 | 空态文案改为按标题名引用（`f'{EMPTY_NOTE_PREFIX}；下一单元按「{SECTION_TODO}」表的依赖顺序取 {next_unit}。'`），硬写的「4.3」已消失；插入前后各补一个空行；`TOTAL_LABEL` 常量替换了条件与构造中的 4 处「合计」，剩余字面量只出现在提示文案里。自测断言文案含待开始表名、且前后各一空行 |
| R-004 | minor | 关闭（③ 的 `.tmp` 残留断言见 O-004） | 自测先关掉副本全部进行中单元，再显式断言空态说明恰好一条、含下一单元编号、前后各一空行；`check` 失败用例补了计数漂移、跳号、单元重复、缺列、已完成无任务 / 无证据、待开始无判据 / 无依赖八条，均断言退出码 1 与具体条目；`--dry-run` 与「失败路径不写文件」均有前后字节比对 |
| R-005 | minor | 关闭 | `refresh_overview()` 先校验总览行列数，缺列抛 `PlanError`；探针「总览行缺列 + `sync`」→ 输出「进度总览第 67 行列数为 7，应为 8」，不再抛 traceback；`bump_minor()` 对非法版本抛 `PlanError`；`main()` 兜底 `IndexError / KeyError / ValueError` 并提示先跑 `check` |
| R-006 | minor | 关闭 | `main()` 用 `datetime.date.fromisoformat` 校验，`2026-13-99` 与 `2026-02-30` 均被拒绝且文件字节不变 |
| R-007 | minor | 关闭 | `cmd_add_unit()` 与 `log()` 均先校验 `version`；探针删除 frontmatter 的 `version` 后 `add-unit` → 退出 1，报「version 缺失或格式不合规：空」，字节不变，不再写入空版本号 |
| R-008 | minor | 关闭（取初评方案①） | `load_template_headers()` / `expected_header()` 从 `104` 模板解析六张表表头，`table()` 以模板表头为准；模板加列时脚本自动跟随，第二份列定义已消除。副作用见 O-003 |
| R-009 | minor | 关闭 | `finish_write()` 用 `try / except OSError / finally` 包住 `.tmp` 写入与替换：失败时 `unlink` 并抛带路径的 `PlanError`，清理失败只向 stderr 打警告，不掩盖原始错误 |

### 8.5 复核新增观察（minor，均不阻塞）

| ID | 级别 | 位置（文件:行） | 问题 | 依据（规范 / 设计） | 修复建议 |
| --- | --- | --- | --- | --- | --- |
| O-001 | minor | `.harness/scripts/plan-edit.py:390`、`:400`、`:534`、`:80` | `add-unit` 给新切片建档且不传 `--scope` 时，`refresh_overview()` 用 `EMPTY_CELL`（`—`）填「范围」，`_cell_issues()` 又把 `—` 当空值，于是本次写操作被自己的校验拒绝：实测 `add-unit --slice "S99 新切片" --goal ... --criteria ... --paths ...`（无 `--scope`）退出 1，报「「进度总览」第 80 行列「范围」为空」；补 `--scope` 才成功。而 `--scope` 在 `build_parser()` 中声明为可选，模块 docstring 的用法示例也不含它，契约与行为不一致 | `standards/_common.md` 的「错误处理」（不返回假成功、错误必须携带上下文）与「显式优于隐式」（可选参数的真实约束要写明） | 二选一：①对「进度总览」的 `范围` / `说明` 采用与 `OPTIONAL_COLUMNS` 相同口径（或把 `EMPTY_CELL` 从 `EMPTY_VALUES` 拆出，仅对 ID 类列严格）；②`--scope` 缺省落到切片名，或在 `cmd_add_unit()` 里对「新切片且无 `--scope`」直接报可读错误，同步写进 docstring 与 `--help`。并补一条「新切片不带 `--scope`」的自测 |
| O-002 | minor | `.harness/scripts/plan-edit.py:459-463`、`:615-619` | `refresh_checklist()` 把「完成度自检」章节内任意 `- [ ]` 行改成 `[x]`，不按条目映射校验结果：探针追加一行 `- [ ] 自造条目：每个切片都有说明` 后 `sync`，该行被勾选，而 `content_issues()` 中没有任何规则与之对应，即模板之外的自定义条目仍是无据勾选。当前 `docs/04` 的自检恰为模板五条，逐条都能映射，故不构成 blocking | `templates/104-implementation-plan.md` 的「完成度自检」五条；`standards/_common.md` 的「错误处理」（不返回假成功） | 按条目文案建立「条目 → 校验规则」映射；未登记的条目保持 `[ ]` 并作为 `check` 失败原因报出，提示先更新脚本再改文档 |
| O-003 | minor | `.harness/scripts/plan-edit.py:150-181` | `_HEADER_CACHE` 是模块级可变字典，`expected_header()` 首次调用时原地填充；结果虽确定（只取决于模板文件内容），形式仍落在 `_common.md` 明列的「禁止可变全局状态」内 | `standards/_common.md` 的「依赖注入与共享状态」 | 用 `functools.lru_cache` 包装无参纯函数 `load_template_headers()`，去掉模块级字典 |
| O-004 | minor | `.harness/scripts/tests/plan_edit_selftest.py:263-272`、`:308-320` | 自测断言了「失败不写文件」，但未断言失败后目录内不残留 `*.tmp`。整改后校验失败发生在建临时文件之前，残留路径只在 `replace` 失败时可达，需故障注入才能覆盖，故初评 R-004 ③ 的这部分实际未被守护 | `standards/_common.md` 的「资源与内存」（临时文件四路径释放）与「测试与提交」 | 用只读目录或占用目标文件的方式制造一次 `replace` 失败，断言退出码 1、错误含路径、目录内无 `*.tmp` |

### 8.6 复核结论

- 结论：**通过**（原 blocking 已关闭，本轮 blocking 为 0）。
- R-001 至 R-009：全部关闭（R-004 的 `.tmp` 残留断言部分转为 O-004 观察）。
- blocking 问题数：0。
- minor 问题数：原 9 条全部关闭；本轮新增 4 条观察（O-001 至 O-004），均不阻塞 G4。
- 遗留项处理建议：O-001 与 O-002 同在 `plan-edit.py` 与同一份自测，改动小，建议合并为一次小整改后再请 OWNER 确认 G4；O-003、O-004 可由 OWNER 决定是否本任务处理，不处理则按脚本登记到 `PL-0001` 遗留台账并指定承接单元。
- 给 OWNER 的一句话结论（供 G4 确认）：「`plan-edit.py` 已能对六张表逐行校验列数与必填、跨三态保证任务号唯一，且只在内容校验通过后才勾选完成度自检；`RV-0006` 的 1 条 blocking 与 9 条 minor 全部关闭，实测 41 条自测断言、`check`、`harness-check`、`doc-lint` 均通过，可以确认 G4。」

### 8.7 观察项处置（G4 确认前）

| ID | 处置 | 证据 |
| --- | --- | --- |
| O-001 | 采纳建议②：新切片必须给 `--scope`，缺失即报可读错误；docstring 示例与 `AGENTS.md` 第 8 条同步 | 自测断言「新切片缺 `--scope` 退出 1」「补 `--scope` 后进度总览写入范围值」 |
| O-002 | 采纳建议：自检条目从模板解析，只勾选模板内条目；模板外条目保持 `[ ]`，写操作以「完成度自检未全部勾选」拒绝 | 自测断言「自造条目保持 `[ ]`」「写操作被拒绝且不写文件」 |
| O-003 | 采纳建议：删除模块级 `_HEADER_CACHE`，改用 `functools.lru_cache` 返回不可变 `tuple` | 脚本无模块级可变状态；自测与 `check` 复跑通过 |
| O-004 | 本任务不处理：登记 `PL-0001` 遗留「自测未覆盖 .tmp 残留的故障注入」，承接「另开任务（故障注入测试基建）」；自测补「正常路径无 `*.tmp` 残留」断言 | `docs/04-implementation-plan.md` 遗留台账新增一行；自测 45 条断言全部通过 |
