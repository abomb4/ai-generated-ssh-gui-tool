# AI 临时文件使用规范

<!-- 本规范只管 AI 操作过程中产生的一次性文件；正式源码、测试、文档与工具链自有缓存按各自规则处理。 -->

## 1 适用范围

纳入本规范的是 AI 为一次性目的在仓库内创建的文件或目录：命令输出重定向、测试与构建日志、门禁日志、提交信息文件、一次性构建产物、中间台账、抓取结果和补丁草稿等。

不纳入本规范的是 `docs/` 正式文档、源码与测试、`.harness/tasks/**` 留痕，以及 `web/node_modules/`、`web/dist/` 等由工具链自行管理的缓存与产物。

历史散落文件（`.vitest.log`、`tmp-*.txt`、`web/.build-check/` 等）只作为反面案例，不再产生。

## 2 目录结构

临时根目录固定为 `.harness/tmp/`，其下直接放会话目录，根目录本身不放散文件。

```text
.harness/tmp/
├── .gitkeep
└── task-0007/
    ├── build-check/
    ├── test-output.log
    ├── gate-test.log
    └── commit-msg.txt
```

会话目录内部可自由组织，但一个会话只占一个直接子目录；并行会话各用各的子目录。

## 3 会话标识

会话 ID 只允许小写字母、数字与连字符，正则为 `^[a-z0-9][a-z0-9-]*$`，长度不超过 64。

推荐写法：`task-0007`、`task-0009`、`review-0007`、`k7f2a9`。

禁止使用 `.`、`..`、`/`、大写字母、下划线、空格或中文；清理脚本会按同一白名单校验，`harness-check.py` 也会对不合规的会话目录报 error。

正反例：`task-0016-review` 合法；`TASK-0016-review`（大写）、`review_0016`（下划线）非法——两者都会被清理脚本拒绝，目录会变成无人清理的残留。

会话 ID 直接用任务编号或固定随机串即可，禁止为生成 ID 额外获取当前时间。

会话 ID 在开工前确定并全程复用，不得中途改名，否则旧目录会变成无人清理的残留。

## 4 使用规则

写临时文件前先创建会话目录：`mkdir -p .harness/tmp/<会话ID>`，或 PowerShell 下用 `New-Item -ItemType Directory -Force`。

所有重定向输出、构建 `outDir` 与中间文档都指向该会话目录；不在仓库根、`web/`、`docs/`、`.devdata/` 新建临时文件。

提交信息与门禁日志同样落会话目录：`git commit -F .harness/tmp/<会话ID>/commit-msg.txt`、`cargo test ... > .harness/tmp/<会话ID>/gate-test.log`；不要写成仓库根的 `commit-msg.txt`，也不要放进 `.devdata/`。

一次性构建校验使用 `--outDir .harness/tmp/<会话ID>/build-check --emptyOutDir false`，避免清空 `web/dist` 触发宿主安全策略。

用完立即清理：执行对应平台的清理脚本并传入会话 ID。脚本只删除该会话目录，不提示确认。

清理**只能**走脚本：禁止 `Remove-Item`、`rm`、`del` 或资源管理器手工删除 `.harness/tmp/**`。手工删除绕过了 ID 白名单、物理路径解析与父目录校验，也无法确认删的是自己的会话目录。

会话目录名不合规时，先把目录改名为合规 ID（或把内容移入合规目录）再执行脚本，不要用手工删除来「绕过」校验。

清理命令单独执行，不与自检、`git status` 等只读命令拼成一条命令行；批量命令一旦被拒绝，无关的检查结果会一起丢失。

清理前确认目录内没有需要留存的产物；需要留存时先移到正式位置，再执行清理。

## 5 清理脚本

| 平台 | 命令 | 行为 |
| --- | --- | --- |
| Linux / macOS / Git Bash | `bash .harness/scripts/clear-ai-tmp.sh task-0007` | 只删除 `.harness/tmp/task-0007/` |
| Windows PowerShell | `.harness/scripts/clear-ai-tmp.ps1 task-0007` | 只删除 `.harness/tmp/task-0007/` |

无参数、`-h`、`--help` 或 `-Help` 只打印帮助，不做任何删除。

一次只接受一个会话 ID；不提供 `--all`，避免误删其他并行会话的目录。

目标不存在时提示无需清理并成功退出，重复执行不产生额外副作用。

非法 ID、符号链接、重解析点，或解析后的父目录不是 `.harness/tmp`，一律拒绝删除。

## 6 并行与安全

每个会话只清理自己的 ID，不猜测也不代替其他会话清理。

脚本先解析物理路径，再要求目标父目录正是临时根目录，从根本上阻断 `..` 逃逸与符号链接跳转。

`.harness/tmp/` 下内容已被 `.gitignore` 忽略，只有 `.gitkeep` 入库，不会误提交临时产物。

临时目录不参与 `harness-check.py` 的标题编号与硬引用扫描，避免临时 Markdown 干扰资产自检；但会话目录名仍由 `harness-check.py` 校验，不合规即 error，必须改名后用脚本清理。

## 7 变更记录

| 日期 | 变更 | 作者 |
| --- | --- | --- |
| 2026-11-25 | 初版：按会话归拢临时文件，定义双平台安全清理脚本与并行约束 | task-coordinator |
| 2026-11-25 | 补齐提交信息与门禁日志的落位约定，明确禁止写入仓库根与 `.devdata/` | code-generator-js-ts |
| 2026-11-26 | 按 TASK-0016 评审会话的手工删除事故补强：①明令清理只能走脚本，禁止 `Remove-Item` / `rm` / `del`；②会话 ID 补正反例；③不合规目录先改名再走脚本；④清理命令单独执行，不与只读检查拼成一条命令行；⑤`harness-check.py` 增会话目录命名校验 | OWNER |
