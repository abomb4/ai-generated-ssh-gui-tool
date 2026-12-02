# .harness — AI 工程资产

本目录是本仓库 AI 资产的**单一事实源**。AGENTS.md 只保留简短规范，细节全部在这里；机器可读清单见 `manifest.json`，自洽性由 `scripts/harness-check.py` 校验。

**边界：这是过程治理层，不是完整的软件工程方法论。** 它只保证「过程正确且可追溯」——需求 / 设计 / 代码 / 评审 / 归档的门禁、留痕与机器校验。**不覆盖**交付有效性：真机手感与设备兼容、性能基准与容量压测、用户反馈闭环、线上故障与运维、产品取舍的商业判断。这些必须由人（`manifest.stakeholders` 登记的干系人）另行验证，不能用「门禁全绿」替代。

对本体系自身的审核与改进见 `audit/INDEX.md`：它是独立于项目 `tasks/` 的治理层，可随 `.harness/` 整体迁移。

## 1 设计原则

1. **流程有门禁**：需求确认、设计确认、评审通过是硬门禁，未过门禁不得进入下一阶段。
2. **任务可接续**：任何 AI 在任何时刻都能通过任务目录恢复上下文，换会话/换模型不丢状态。
3. **知识要短小**：知识库存结论与意图，不存流水账；工作日志存过程，两者分离。
4. **文档可机读**：YAML 头 + 稳定标题 + 全局 ID，便于检索、校验和后续代码生成。
5. **约束要可校验**：能自动检查的约束都写成脚本，不靠 AI 自觉。
6. **链接可重建**：技能只有一份，工具目录通过 junction / symlink 指向它。

## 2 目录说明

| 目录 | 职责 | 谁写 | 谁读 |
| --- | --- | --- | --- |
| `workflow/` | 阶段定义、门禁条件、编码流程、接手协议、角色定义 | 维护者 | 所有 AI（每次接手必读） |
| `standards/` | 通用规范 + 分语言规范（语言只写落地与特化） | 维护者 | 编码与评审角色 |
| `templates/` | 1xx 项目文档 / 2xx 工作流程模板 | 维护者 | 需求、设计、协调、评审角色 |
| `skills/` | 角色技能定义（唯一副本） | 维护者 | 工具自动发现 |
| `knowledge/` | 项目意图、术语、决策摘要、经验 | 知识管理员 | 所有 AI（按需检索） |
| `tasks/active/` | 在办任务的卡、分解、交接摘要、日志 | 协调员与各角色 | 所有 AI（接手必读） |
| `tasks/archive/` | 已完成任务 | 协调员 | 仅在明确追溯时读取 |
| `audit/` | AI 资产审核结论、改进建议、整改台账与复评记录 | `harness-auditor` | 所有 AI（治理时按索引读取） |
| `scripts/` | 技能链接、Markdown 编号、资产校验、正式文档合规校验、实现计划结构化编辑、知识 ID 分配、代码行统计 | 维护者 | 开发者 / 所有写文档的 AI |
| `.github/workflows/` | CI 门禁：push / PR 跑资产自检、文档合规与四个自测 | 维护者 | CI 系统 |
| `tmp/` | AI 临时文件，按会话分子目录；内容不入库，只保留 `.gitkeep` | 所有 AI | 清理脚本 |

> 需求、架构、实现设计等**项目级正式文档不在本目录**，统一放仓库根的 `docs/`，命名与编号规则见 `docs/README.md`。本目录只放 AI 工作资产与任务留痕。

## 3 标准工作流

```
S0 接手 → S1 需求分析 → [G1 硬门禁: 用户确认需求]
        → S2 设计（架构 → 模块） → [G2 硬门禁: 用户确认设计]
        → S3 编码（workflow/coding.md + 语言规范） → S4 评审（新会话） → [G4 硬门禁: 评审通过]
        → S5 归档与知识沉淀
```

详见 `workflow/sdlc.md`、`workflow/handoff.md`、`workflow/roles.md`。

## 4 干系人与角色

干系人配置以 `manifest.json` 的 `stakeholders` 为准，脚本从此处读取标识，不在代码里写死。本项目 `mode: single`，唯一真人干系人是 `OWNER`（**不记真实姓名**），角色按阶段由 AI 承担。

- `OWNER`：提出诉求、定优先级、确认需求与设计、终验。
- AI 角色：分析、设计、实现、评审、沉淀，分别对应各阶段技能。

多人项目改 `mode: multi` 并在 `ids` 列出全部标识，角色承担与确认责任见 `workflow/roles.md`——口子已留，脚本不用改。唯一强制分离的是**实现与评审**：至少新开会话，避免自证；多人模式还要求不同真人承担。

## 5 链接说明

Windows 下符号链接需要管理员权限，因此使用 **junction**；Linux/macOS 使用 symlink。链接目标：

- `.workbuddy/skills` → `.harness/skills`
- `.claude/skills` → `.harness/skills`

重建方式：

```bash
# Windows (PowerShell)
powershell -ExecutionPolicy Bypass -File .harness/scripts/link-skills.ps1

# Linux / macOS
bash .harness/scripts/link-skills.sh
```

新增工具目录时，在 `manifest.json` 的 `skill_links` 中登记，并同步更新两个脚本。

## 6 模板编号

- `1xx`：项目文档模板 —— `101-requirements.md`、`102-architecture-design.md`、`103-implementation-design.md`、`104-implementation-plan.md`
- `2xx`：AI 工作流程模板 —— `201-task.md`（任务卡 + 分解合并）、`202-handoff-context.md`、`203-work-log.md`、`204-review.md`
- 数字前缀只用于排序和分类；产出文件去掉前缀，保存为语义化文件名。
- 每个模板内都有 HTML 注释形式的填写指令，AI 填模板前必须阅读并遵守，不得自由发挥。
- **模板版本**：模板带 `template_version` 与「模板变更记录」；产出文档继承版本号后不再变更，模板升级不回改已有文档。

## 7 标题编号（强制用脚本）

写任何 Markdown 文档时**禁止手写章节编号**——AI 自己数编号既费 token 又易错。正确做法：

1. 标题一律写成 `## 标题`、`### 标题`（不带数字）。
2. 写完正文后运行：
   ```bash
   python .harness/scripts/markdown-number-fix.py <文件.md>
   ```
   默认生成 `.bak` 备份；加 `--no-backup` 跳过备份；加 `--check` 只校验不写文件。
3. 脚本按层级自动编号：`##` → `1`、`###` → `1.1`、`####` → `1.1.1`；跳过 frontmatter、跳过代码块；以 ID 开头的标题（`D-001`、`ADR-001`）保持不编号。

## 8 资产自检

修改 `.harness` 任何内容后运行：

```bash
python .harness/scripts/harness-check.py
```

检查 manifest 路径、技能 frontmatter、模板字段、知识索引一致性、任务目录完整性、硬引用序号、标题编号，并调用 `doc-lint` 检查在办任务的正式文档。有 error 先修资产。

## 9 文档合规校验

`doc-lint.py` 校验**产出文档**（不是资产）：需求、架构、实现设计、实现计划是否真的按模板写完了。设计取向是**模板即 schema**——章节清单与表格列直接从 `templates/10x-*.md` 推导，不另建第三份配置。

```bash
python .harness/scripts/doc-lint.py                      # 检查 docs/ 下所有正式文档
python .harness/scripts/doc-lint.py --gate <文档...>      # 门禁前：所有规则按 error
python .harness/scripts/doc-lint.py --json               # 机器可读，供 CI / 脚本消费
python .harness/scripts/doc-lint.py --list-rules         # 列出规则
```

| 类别 | 规则 | 查什么 |
| --- | --- | --- |
| SEC | 001 / 002 / 003 | 模板要求的章节缺失 / 顺序错乱 / 章节为空 |
| TBL | 001 / 002 | 表格列与模板不一致 / 单元格为空 |
| ID | 001 / 002 / 003 | 编号格式、同文档重复、跳号 |
| REF | 001 / 002 | 引用的 ID 无人定义 / 归属文档未提供（仅提示） |
| GRP | 001–004 | 需求未被设计覆盖、组件与模块不对应、ADR 无正文、错误码未登记 |
| CHK | 001 | 完成度自检未勾选 |
| CTX | 001 / 002 | 模板占位符残留、INCOSE 定义的模糊表述 |
| DOC | 001 / 002 | frontmatter 不合规 / 门禁状态未就绪 |

草稿模式下只有结构性错误（缺章节、列不符、ID 重复、悬空引用）算 error；`--gate` 时全部按 error。`status: confirmed` 的文档自动按门禁标准检查，防止确认后静默改动。

改了模板或规则后，跑一遍自测（从模板生成合规样例，再注入 15 类缺陷，确认每条规则真的会命中）：

```bash
python .harness/scripts/tests/doc_lint_selftest.py
```

## 10 代码行统计

`count-lines.py` 统计有效行数，并把统计口径与排除范围一起打印出来，口径以它的输出为准：

```bash
python .harness/scripts/count-lines.py                    # 统计项目根目录
python .harness/scripts/count-lines.py <dir> --top 20      # 指定目录，附加最大文件榜
python .harness/scripts/count-lines.py <dir> --by-file     # 附加逐文件明细
python .harness/scripts/count-lines.py <dir> --json        # 机器可读
```

口径：总行数 − 空行 − 纯注释行 − 纯括号行 = 代码行（括号行只对代码与样式类文件剔除）；文档类文件按非空行计，不剔注释。排除版本控制目录、编译产物、依赖与缓存、运行时数据、IDE 目录、锁定 / 压缩产物、二进制与大文件，实际剪枝清单随结果输出。改口径后跑自测：

```bash
python .harness/scripts/tests/count_lines_selftest.py
```

## 11 约定

- **换行由 git 保证，不设检查也不人工转换**：文本一律 LF，只有 Windows 专用脚本（`.ps1` / `.bat` / `.cmd`）用 CRLF。`.gitattributes` 的 `text` 属性让 git 在 `add` 时把工作区内容归一为 LF 入库，`eol` 属性让 checkout 还原为约定形式；因此工作区即使被某个脚本写成 CRLF，仓库内容仍然合规，无需处理。新增扩展名时在 `.gitattributes` 补一行；接手的旧仓库若已有 CRLF 入库，跑一次 `git add --renormalize .` 再提交即可修正。
- 干系人：标识以 `manifest.json` 的 `stakeholders` 为准（当前 `single` / `OWNER`，不写真实姓名）；多人项目改 `mode` 与 `ids`，脚本从配置读取。
- **规范分三层**：通用 `standards/_common.md`（语言无关：设计原则、依赖与状态、括号与魔法值、错误、资源归属、并发、安全、测试）+ 语言 `standards/<语言>.md`（只写「不可让渡的硬约束」与「通用条款的落地」两节，**只能收紧、不得放宽**）+ 流程 `workflow/coding.md`（S3 只此一份）。五个 `code-generator-*` 技能不复述流程与条款。
- 新增语言时必须同时加 `standards/<语言>.md`（含两节）与 `code-generator-<语言>` 技能，`harness-check.py` 会校验两者的对应关系。
- ID 格式：`TASK-0001`、`REQ-0001`、`ARCH-0001`、`DD-0001`、`PL-0001`、`PU-001`、`RV-0001`、`FR-001`、`NFR-001`、`SC-001`、`C-001`、`A-001`、`Q-001`、`CMP-001`、`IF-001`、`API-001`、`ADR-001`、`R-001`、`D-001`、`L-001`、`P-001`。
- 设计文档用独立 `doc_id` + `related_tasks` 列表，**不绑定单一 task_id**（多个任务可共同设计 / 调整 / 校验同一文档）。
- 文档状态：`draft` → `review` → `confirmed` / `archived`；实现计划（`PL-0001`）是活文档，状态固定为 `living`，不进 G1 / G2 门禁。
- 任务状态：`todo` → `in_progress` → `blocked` → `done` → `archived`。
- **工作日志倒序**：新记录写在最前面，旧记录往下排；禁止删除历史条目，更正用新条目说明。
- 需求分析必须执行拷问机制（grill-me 风格）：每条关键需求至少追问 3 轮，不接受模糊答复；过程记「追问记录」，结论记 `Q-xxx`。
- 引用章节一律用标题名或 ID，**禁止「第 N 节」**——编号由脚本生成，硬引用必然漂移。
- **文档写完必须过 `doc-lint`**：G1 / G2 前用 `--gate`，0 error 才能请求确认。模板改了，校验规则自动跟着改，不需要同步维护第二份清单。
- Shell 脚本默认只打印 `--help`，只有显式指令才执行；help 末尾附常用用法。
- **临时文件**：一律写入 `.harness/tmp/<会话ID>/`，用完执行 `clear-ai-tmp.*` 清理；规范见 `workflow/ai-temp-files.md`。
- **任务归档**：关单后执行 `python .harness/scripts/archive-task.py <TASK-ID>`，禁止直接 `Move-Item` / `mv`。
- **资产审核与任务分离**：对 `.harness` 自身的审核走 `audit/`，用 `AU-xxxx` / `AF-xxx` / `IM-xxx` 编号，不占 `TASK` 编号；报告按 `YYYY-MM-DD-<语义名>.md` 命名，整改与复评只在原报告追加，规则见 `audit/README.md`。
- **实现计划**：`docs/04-implementation-plan.md` 只能经 `plan-edit.py` 编辑（`show` / `start` / `progress` / `finish` / `add-unit` / `leftover-add` / `leftover-close` / `sync` / `check`）；脚本负责同步进度总览、空态说明、完成度自检、`updated` 与变更记录，禁止逐段 `replace_in_file`。
- 知识条目不超过一屏，且必须带来源与日期。
