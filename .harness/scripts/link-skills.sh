#!/usr/bin/env bash
# 重建技能链接（Linux / macOS）：工具目录 -> .harness/skills
# 用法：bash .harness/scripts/link-skills.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SRC="$ROOT/.harness/skills"

if [ ! -d "$SRC" ]; then
  echo "技能源目录不存在：$SRC" >&2
  exit 1
fi

for rel in ".workbuddy/skills" ".claude/skills"; do
  link="$ROOT/$rel"
  mkdir -p "$(dirname "$link")"

  if [ -L "$link" ]; then
    rm "$link"
  elif [ -e "$link" ]; then
    if [ -d "$link" ] && [ -z "$(ls -A "$link")" ]; then
      rmdir "$link"
    else
      echo "拒绝覆盖已存在的路径：$link" >&2
      exit 1
    fi
  fi

  # 相对链接，便于跨平台版本控制
  ln -s ../.harness/skills "$link"
  echo "OK  $rel -> .harness/skills"
done

echo "技能链接已就绪。"
