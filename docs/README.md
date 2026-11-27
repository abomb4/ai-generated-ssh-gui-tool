# 项目文档

本目录存放**项目级正式文档**：需求、架构、实现设计等交付物，给人和 AI 共同阅读。

与 `.harness/` 的分工：

| 目录 | 内容 | 生命周期 |
| --- | --- | --- |
| `docs/` | 需求、架构、实现设计等项目资产，描述软件本身 | 随软件演进，跨任务复用，归档任务时不搬走 |
| `.harness/` | 工作流程、模板、技能、任务留痕、知识库 | 服务 AI 协作，与软件内容无关 |

判断标准：**换了实现语言也要跟着改的，放 `docs/`；只跟 AI 工作方式有关的，放 `.harness/`。**

## 1 命名与编号

文件名格式：`<两位数字>-<语义名>.md`。

两位数字表示**软件工程阶段的先后顺序**，不是版本号，也不表示优先级：

| 编号 | 阶段 | 典型文档 |
| --- | --- | --- |
| 01 | 需求 | `01-requirements.md` |
| 02 | 架构 | `02-architecture-design.md` |
| 03 | 实现设计 | `03-implementation-design.md` |
| 04 | 实现计划与进度 | `04-implementation-plan.md` |

规则：

1. **编号由阶段决定，新增文档取当前阶段的编号**。同一阶段有多份文档时共用阶段号，用语义后缀区分（实现设计只有在超过拆分阈值时才按切片后缀拆分）。
2. **已发布文档的编号不重排**。插入新阶段文档时取未占用的数字，不为了连续而改动已有文件名。
3. **编号不复用**。删除的文档其编号作废。
4. `README.md` 不带编号，它不是交付物，只用于说明约定。
5. 文档标题编号（`## 1`、`## 2`）由 `markdown-number-fix.py` 生成，与文件名编号无关，禁止手写。
6. 实现计划（`04`）是**活文档**：`status` 固定为 `living`，随单元开工与关单更新，不要求 `confirmed`，不进 G1 / G2 门禁；结构性调整才升版本号。

## 2 文档清单

| 编号 | 文件 | 阶段 | 门禁 | 状态 | 模板 | doc_id |
| --- | --- | --- | --- | --- | --- | --- |
| 01 | `01-requirements.md` | S1 | G1 | confirmed | `101-requirements.md` | REQ-0001 |
| 02 | `02-architecture-design.md` | S2 | G2 | confirmed | `102-architecture-design.md` | ARCH-0001 |
| 03 | `03-implementation-design.md` | S2 | G2 | confirmed | `103-implementation-design.md` | DD-0001 |
| 04 | `04-implementation-plan.md` | S3 | 无（活文档） | living | `104-implementation-plan.md` | PL-0001 |

> 新增文档必须在此表登记，否则接手时无法发现。

除本目录外，源码、构建产物与测试目录的划分由 `03-implementation-design.md` 的「工程骨架」确定，本文件不预设未经验证的项目结构。

## 3 与任务区的关系

- 任务区 `.harness/tasks/active/<TASK-ID>/` 只放 `task.md`、`handoff-context.md`、`work-log.md` 与 `review.md`。
- 需求与设计改动走文档版本号：`version` +0.1、`status` 退回 `review`、重走对应门禁，并在文档的变更记录写明原因与受影响的 ID。
- 一个任务可以同时关联多份项目文档，关联关系记在文档 frontmatter 的 `related_tasks`，不在任务卡里复制文档内容。
- 任务开工与关单时同步 `04-implementation-plan.md` 的交付单元：计划只记结果（做没做完、证据是什么），过程留在任务的工作日志。

## 4 校验

```bash
python .harness/scripts/markdown-number-fix.py docs/01-requirements.md   # 标题编号
python .harness/scripts/doc-lint.py --gate                                # 结构、ID、追溯、表述
python .harness/scripts/harness-check.py                                  # 资产与文档整体自检
python .harness/scripts/plan-edit.py show                                 # 计划进度（接手时替代读全文）
python .harness/scripts/plan-edit.py check                                # 计划三态、计数、台账与自检
```

`doc-lint.py` 默认扫描本目录下所有带编号前缀的 Markdown，因此文档必须放在这里才能被门禁校验。

`04-implementation-plan.md` 的结构化变更（开工、进度、关单、新增单元、遗留台账）必须用 `plan-edit.py` 的子命令，脚本会自动同步进度总览、进行中空态说明、完成度自检与变更记录；手工只允许改说明性文字，缺操作时先扩脚本。
