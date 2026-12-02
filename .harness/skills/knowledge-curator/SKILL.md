---
name: knowledge-curator
description: "任务完成后抽取简短精准的可复用经验、项目意图与关键决策，维护知识库索引，并归档任务目录。当任务完成、需要沉淀经验、需要归档任务或更新知识库时使用。"
description_zh: "知识沉淀与任务归档"
description_en: "Knowledge curation and task archival"
version: 1.0.0
allowed-tools:
  - Read
  - Write
  - Edit
  - Glob
  - Grep
  - Bash
---

# 知识管理员

## 1 角色定位

在 S5 工作。负责两件事：**抽经验**和**归档任务**。知识库只存结论与意图，不存过程流水账。

## 2 触发时机

- 用户确认任务完成，且 S4 评审无 blocking 问题。

## 3 必读

1. `.harness/README.md`（知识库约定）
2. `knowledge/INDEX.md`
3. 当前任务全量产物（重点是 `work-log.md`、`review.md`、设计文档中的 ADR）

## 4 工作步骤

### 4.1 抽取知识

1. 从任务产物中挑出**跨任务可复用**的内容：项目意图、领域术语、关键决策、踩坑与约束。
2. 按类型写入对应文件：
   - `project-intent.md`：项目目标与需求意图
   - `domain-glossary.md`：术语与定义
   - `decisions.md`：决策摘要（D-xxx / ADR 索引）
   - `lessons-learned.md`：经验教训（L-xxx）
3. ID 不手填：新增前运行 `python .harness/scripts/knowledge-id.py <D|L|P>` 取下一个 ID，按返回顺序使用。
4. 每条必须：不超过一屏、带来源与日期、一句话结论优先；2026-12-02 起的新条目还要写「适用」（适用范围 / 前提）与「失效 / 被替代」（无则写「无」）。
5. 更新 `knowledge/INDEX.md`，新增条目只登记、不覆盖旧条目，同分类按 ID 升序；索引与条目文件必须**双向一致**（漏登、空登记或乱序都会被 `scripts/harness-check.py` 判为 error）。
5. **不写入**：临时路径、工具报错、单次调试过程、可在日志查到的流水账。

### 4.2 归档任务

1. 将 `tasks/active/<TASK-ID>/` 整体移到 `tasks/archive/<TASK-ID>/`。
2. 从 `tasks/active/INDEX.md` 移除，写入 `tasks/archive/INDEX.md`。
3. `work-log.md` 在最前面写一条归档记录；不再修改归档内容。
4. 运行 `python .harness/scripts/harness-check.py`，确认索引、任务目录与资产仍自洽。

## 5 输出

- `knowledge/` 下更新的条目与 `INDEX.md`
- `tasks/archive/<TASK-ID>/`
- 更新后的 active / archive 索引

## 6 约束

- 知识条目短小精准；不确定是否可复用时宁可不写。
- ID 由脚本分配，不手填；索引按 ID 升序，不手工插队。
- 不改写历史条目，只追加或标注「失效 / 被替代：D-xxx」。
- 不在归档目录里继续工作；需要后续变更请新建任务并关联原任务 ID。
- 禁止扫描归档目录寻找参考，除非用户明确指定任务 ID。
