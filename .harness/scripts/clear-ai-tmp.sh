#!/usr/bin/env bash
# 用途：安全清理 .harness/tmp 下指定会话的临时目录，不提示确认。
# 参数：<会话ID>；-h / --help 或无参数打印帮助。
# 依赖：bash、coreutils（rm、dirname、pwd）；在仓库任意目录均可调用。
# 副作用：仅递归删除 .harness/tmp/<会话ID>；不触碰其他路径。
# 幂等：目标不存在时提示并成功退出，重复执行无额外副作用。

set -euo pipefail
export LC_ALL=C

readonly MAX_SESSION_LENGTH=64
readonly SESSION_PATTERN='^[a-z0-9][a-z0-9-]*$'
readonly SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
readonly REPO_ROOT="$(cd -- "${SCRIPT_DIR}/../.." && pwd -P)"
readonly TMP_ROOT="${REPO_ROOT}/.harness/tmp"

# 输出脚本帮助。
# @param 无
# @return 0，帮助已输出到 stdout
print_help() {
  cat <<'EOF'
用途：安全清理 .harness/tmp 下指定会话的临时目录，不提示确认。

参数：
  <会话ID>   只含小写字母、数字与连字符，长度不超过 64，例：task-0009
  -h, --help 打印帮助，不执行清理

约束：无参数只打印帮助；一次只接受一个会话 ID；不接受 --all；目标必须是临时根目录的直接子目录。

常用用法：
  bash .harness/scripts/clear-ai-tmp.sh task-0007
  bash .harness/scripts/clear-ai-tmp.sh task-0009
  bash .harness/scripts/clear-ai-tmp.sh --help
EOF
}

if [[ $# -eq 0 ]]; then
  print_help
  exit 0
fi

if [[ "$1" == "-h" ]]; then
  print_help
  exit 0
fi

if [[ "$1" == "--help" ]]; then
  print_help
  exit 0
fi

if [[ $# -ne 1 ]]; then
  echo "错误：一次只接受一个会话 ID。" >&2
  print_help
  exit 2
fi

readonly SESSION_ID="$1"

if (( ${#SESSION_ID} > MAX_SESSION_LENGTH )); then
  echo "错误：会话 ID 超过 ${MAX_SESSION_LENGTH} 个字符。" >&2
  exit 2
fi

if [[ ! "$SESSION_ID" =~ ${SESSION_PATTERN} ]]; then
  echo "错误：会话 ID 只能包含小写字母、数字与连字符，且不能以连字符开头。" >&2
  exit 2
fi

if [[ ! -d "$TMP_ROOT" ]]; then
  echo "错误：临时根目录不存在：${TMP_ROOT}" >&2
  exit 2
fi

readonly TMP_ROOT_REAL="$(cd -- "$TMP_ROOT" && pwd -P)"
readonly TARGET="${TMP_ROOT_REAL}/${SESSION_ID}"

if [[ -L "$TARGET" ]]; then
  echo "错误：目标为符号链接，拒绝清理：${TARGET}" >&2
  exit 2
fi

if [[ ! -d "$TARGET" ]]; then
  echo "会话 ${SESSION_ID} 的临时目录不存在，无需清理。"
  exit 0
fi

readonly TARGET_REAL="$(cd -- "$TARGET" && pwd -P)"
readonly TARGET_PARENT="$(dirname -- "$TARGET_REAL")"

if [[ "$TARGET_PARENT" != "$TMP_ROOT_REAL" ]]; then
  echo "错误：目标不在临时根目录的直接下一层，拒绝清理：${TARGET_REAL}" >&2
  exit 2
fi

rm -rf -- "$TARGET_REAL"
echo "已清理临时会话目录：${SESSION_ID}"
