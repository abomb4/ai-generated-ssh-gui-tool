# 任务区

## 1 目录语义

| 路径 | 语义 | 默认检索 |
| --- | --- | --- |
| `active/` | 在办任务 | **是**，接手时只读这里 |
| `archive/` | 已完成任务 | 否，仅在用户明确指定任务 ID 时读取 |
| `INDEX.md` | 活跃任务索引 | 接手第一站 |
| `archive/INDEX.md` | 归档索引 | 明确追溯时读取 |

## 2 任务目录必备文件

| 文件 | 作用 | 对应模板 |
| --- | --- | --- |
| `task.md` | 原始诉求、验收标准、范围、**任务分解**、阶段状态、阻塞项 | `201-task.md` |
| `handoff-context.md` | 交接摘要：现状、卡点、下一步、必读清单 | `202-handoff-context.md` |
| `work-log.md` | 工作日志（倒序，新记录在最前） | `203-work-log.md` |
| ~~`requirements.md`~~ | S1 产物，**已移出任务区**，现为 `docs/01-requirements.md` | `101-requirements.md` |
| ~~`architecture-design.md`~~ | S2 产物，现为 `docs/02-architecture-design.md` | `102-architecture-design.md` |
| ~~`module-design.md`~~ | S2 产物，现为 `docs/03-module-design-*.md` | `103-module-design.md` |
| `review.md` | S4 产物，需 G4 确认 | `204-review.md` |

> 任务卡与分解表已合并为 `task.md` 一个文件（分解在「任务分解」一节），一般任务不再拆成两个文件。
> 模板文件名的数字前缀只用于排序；产出文件去掉前缀，并放到 `docs/` 下按编号命名（见 `docs/README.md`）。
> **任务区只放过程留痕**：需求与设计属于项目资产，跨任务复用，不随任务归档移动。

## 3 何时建子任务目录

一般任务不建议建子目录——管理信息集中在 `task.md` 一个文件即可。满足以下**任一**条件时才建 `<子任务ID>/`：

1. 该子任务需要独立交接（换会话 / 换模型后单独续做）。
2. 该子任务本身可拆出 3 个以上可独立验收的产物。
3. 该子任务产物超过 3 个文件。

子目录内复用同一套模板：

```
tasks/active/TASK-0001/
├── task.md                  # 顶层任务卡 + 「任务分解」总表
├── handoff-context.md
├── work-log.md
└── S3-02/                   # 复杂子任务目录
    ├── task.md              # 子任务卡 + 子任务自己的分解
    ├── work-log.md          # 可选，子任务独立交接时才建
    └── <产物>
```

建子目录后，在顶层「任务分解」表的「产物」列写明子目录路径，便于接手时定位。

## 4 使用规则

1. 新任务由 `task-coordinator` 建目录、分配 `TASK-xxxx`、登记 `INDEX.md`。
2. 状态变更同步更新「阶段状态」「任务分解」和 `handoff-context.md`，并在 `work-log.md` **最前面**写一条新记录。
3. 门禁未过不得推进阶段；未决问题留在需求文档的 `Q-xxx` 表中。
4. S4 评审必须新开会话执行，不复用实现上下文。
5. 完成后整体移到 `archive/`，知识抽到 `knowledge/`，不再修改归档内容。
6. 干系人固定 `OWNER`，任务卡与产出文档不写真实姓名。
