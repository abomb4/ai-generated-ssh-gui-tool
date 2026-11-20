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

# 先探测能力：Windows 未开开发者模式时普通用户无法建符号链接，
# 若先删旧链接再失败，会让技能目录凭空消失。
probe="$(mktemp -d)"
if ! ln -s "$SRC" "$probe/probe" 2>/dev/null; then
  rm -rf "$probe"
  echo "当前环境不允许创建符号链接：现有链接未做任何改动。" >&2
  echo "Windows 请改用：powershell -ExecutionPolicy Bypass -File .harness/scripts/link-skills.ps1（建目录联接，无需提权）" >&2
  exit 1
fi
rm -rf "$probe"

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
