---
template_version: 1.0
task_id: TASK-0003
updated: 2026-11-20 17:55
stage: S2
status: done
stakeholder: OWNER
resume_from: "S2-09 已完成：OWNER 于 2026-11-20 确认 G2，ARCH-0001 v1.8 与 DD-0001 v0.7 置 confirmed；确认时补 FR-058「设置项即配置项」（REQ-0001 v1.9），登记 NV-007"
next_action: "开 S1 骨架编码任务（TASK-0004）：按 DD 8.1 切片表 S1 行与 8.2 完成判据执行；本任务待归档"
---

# 交接摘要：实现设计（DD-0001）

## 1 一句话现状

`docs/03-implementation-design.md`（DD-0001 v0.7，1502 行）已通过 G2：72 条动作注册表、115 条接口、50 个错误码、38 个配置键、12 项连接级覆盖、62 条测试要点、9 个交付切片、58 条 FR 追溯、7 条「首版不实现」登记；评审的 8 条 blocking 与 22 条 minor 全部关单，`doc-lint --gate` 与 `harness-check` 均 0 error。

## 2 已完成

- `.harness` 口径改造：模板 103 改为实现设计、`doc-lint` 的 kind 映射与 CMP 覆盖校验、manifest、sdlc、design-writer 技能、docs/README、模板 102 组件表列。
- 命名收敛：Lithium Terminal / LithTerm / lithterm，唯一对照表在 DD 的 2.1「命名与标识」。
- DD 全篇：工程骨架到文件、19 个领域模型、会话与隧道与传输三张状态机、三层实现、契约表、动作注册表、测试要点与边界台账、切片与追溯、首版不实现清单。
- 评审处置（v0.5，按 OWNER 逐条裁定）：
  - B-01 动作注册表 72 条 + 「动作域 → 六个菜单」映射；按键解析改六步，用户绑定优先于裸 Ctrl 下发，裸 Ctrl 冲突二次确认。
  - B-02 补 `group_*` / `snippet_*` / `theme_*` / `key_*` 共 14 条 + `ssh_list_keys`、`ssh_forget_host`（API-050 至 API-065），补「文件 ↔ 写入方 ↔ 命令」对应表。
  - B-03 冷区降级为首版不实现（NV-001）：回滚压到 30 万行、编码切换改 4MB `ReplayRing`、删 spill 与 `term.spill_enabled` 及两个落盘相关依赖。
  - B-04 取消布局持久化（NV-003）：`Tab.session_id` 必填、不存 `layout.json`、启动即默认布局（4.3.5 有快照）。
  - B-05/B-06/B-07：裸 Ctrl 归属、嵌套不设上限（NV-006）、`SessionInfo.exit` 四值判定（正常结束关标签、异常断开保留可重连），删 `conn.disconnect_action`（NV-005）与 `accept-new`（NV-004）。
  - B-08 `ssh_list_keys` 判为纯查询（无错误码、幂等）、`ssh_forget_host` 判为写命令（`E-HOST-005`）。
  - 22 条 minor 全部回写；补 13 条测试要点（TP-048 至 TP-060），其中 5 条补在界面侧；接口编号按阅读顺序重排为命令 001–065 / 事件 066–088 / 内部接口 089–108 / 前端 109–115。
- 四个全局体系定死（v0.6，防返工）：①组合键规范形式（修饰键固定顺序、主键取物理键位、字母不分大小写、存储与显示分离）；②焦点归属（`focus` 单值枚举 + 当前聚焦会话由焦点分屏激活标签派生）；③视图 ID 与出厂归属（`connections`/`sessions`/`files` 归左、`transfers` 归右、`sendlog`/`notices` 归底），面板头部的移动与关闭明确为参数化操作不进注册表；④设置项索引（条目 ID 取配置键、构建期汇总断言、错误码直达映射），命令面板与设置搜索共用定位函数。
- 确认时补的需求与口径（v0.7，OWNER 于 2026-11-20 确认）：FR-058「设置项与配置键一一对应」——键名即条目标识，界面与 `config.json` 双向一致，文件可直接编辑但保存设置会整体重写、不保留注释，解析失败回退默认值（`E-CFG-002`）；架构侧补「偏好键即设置项标识，只增不改、废弃保留读取」；NV-007 登记「不做内置 JSONC 编辑器」；快捷键预设方案确认不做，`key.preset` 已删不复原。
- 原型 `docs/prototype/ui-prototype.html` 已与设计对齐：六个一级菜单（分屏降为「视图」子菜单）、F1 归命令面板、`win.new` 无默认键位、右键键位读注册表、高级页 12 项、默认值 10s / 120s / 100000 行、错误码改 `E-NET-002` 与 `E-TUN-001`、说明区口径同步。

## 3 当前卡点

无技术卡点、无待确认项。剩余两项事务：

1. **仓库目录改名**：`D:/Workspaces/buddy/terminal-tarui` → `lithterm` 在会话运行中无法完成（目录被工作区进程占用），需 OWNER 关闭会话后在外部终端执行，随后重跑 `link-skills.ps1` 修复技能链接。
2. **归档**：本任务已 `status: done`，按 S5 归档并登记 `archive/INDEX.md`，从 `tasks/INDEX.md` 移除。

## 4 下一步

1. 开 S1 骨架编码任务（TASK-0004）：按 DD 8.1 的 S1 行（工程骨架、构建链、六产物流水线雏形、令牌与样式基线）与 8.2 完成判据执行。
2. 编码阶段优先验证三处实现难点：`exit` 判定要对上 russh 的实际事件序列（TP-048/049 守门）、极深布局树的渲染与拖拽命中（TP-031 只验到 200 层）、裸 Ctrl 二次确认后的撤销路径（TP-033）。
3. SPIKE-A~D 未实测（吞吐、内存、六产物打包判据仍是估算），在 S1 与 S3 期间补测，结果回写 DD 7.4 与 ARCH 的 SPIKE 表。

## 5 不要做的事

- 不要按 `CMP` 把设计拆成多份；切片是开发单位，组件是结构索引。
- 不要在实现里改设计结论；需要改就升 DD 版本并重过 G2。
- 不要把具体色值写进文档或组件；只进 `tokens.css`。
- 不要漏登错误码与配置键；代码里出现的每个码都必须在 DD 的错误码表里，每个键都要有条目声明（FR-058，构建期断言）。
- 不要恢复已登记为「首版不实现」的能力（NV-001 冷区、NV-002 全量重放、NV-003 布局持久化、NV-004 `accept-new`、NV-005 `disconnect_action`、NV-006 嵌套上限、NV-007 内置配置文件编辑器）；要恢复先补 FR 再动架构。

## 6 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/tasks/INDEX.md`
3. `docs/03-implementation-design.md`（DD-0001 v0.7，先读第 1 章阅读地图）
4. `docs/02-architecture-design.md`（ARCH-0001 v1.8）
5. `docs/01-requirements.md`（REQ-0001 v1.9）
6. `docs/prototype/ui-prototype.html`（交互与视觉权威来源）
7. `.harness/tasks/active/TASK-0003/review.md`（评审结论、逐条处置落点与 4.3 确认记录）

## 7 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER / 2026-11-20 |
| G2 设计 | 已确认（doc-lint --gate 0 error / 0 warning） | OWNER / 2026-11-20 |
| G4 评审 | 未到 | — |

## 8 本轮定下的口径（避免下一会话再问）

- 保活语义（D-017）：探针只标记「连接可疑」，不断开、不自动重连；断开只由 `exit-status` / EOF / 通道正常关闭（→ `remote-normal`）或传输层错误（→ `remote-abnormal`）触发；`remote-normal` 由前端关标签，`remote-abnormal` 保留标签与缓冲，重连入口统一为标签右键「重新连接」。
- 裸 Ctrl：出厂除 `term.copy` 的 `Ctrl+C` 外一律不给；用户绑定即应用优先，保存时二次确认提示「远端将收不到该按键」。
- 布局与会话状态不落盘；终端内容不落盘；配置只落五个文件——`connections.json`（连接与分组）、`snippets.json`、`keybindings.json`、`themes.json`、`config.json`，每个文件只有一个写入方（见 DD 4.1.5 的「文件 ↔ 写入方 ↔ 命令」表）。
- 设置项即配置项（FR-058）：条目 ID 就是配置键，界面、命令面板、配置文件三者同名对齐；`config.json` 是严格 JSON，应用保存设置时整体重写，因此不支持手写注释（NV-007）；偏好键只增不改，废弃时保留读取、不删键。
