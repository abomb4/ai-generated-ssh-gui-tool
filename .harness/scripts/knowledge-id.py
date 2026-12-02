#!/usr/bin/env python3
"""为新增知识条目分配下一个 ID，禁止人工推测编号。

用法:
    python .harness/scripts/knowledge-id.py D        # 决策 → D-018
    python .harness/scripts/knowledge-id.py L --count 3   # 经验 → L-029 L-030 L-031

规则:
    - ID 从 knowledge/INDEX.md 登记的最大序号 +1 连续分配，不复用、不跳号。
    - 只打印结果，不写文件；写入条目与登记索引由 knowledge-curator 完成。
    - 前缀必须在 manifest.id_conventions 登记，且属于知识类（D / L / P）。
"""

import argparse
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import harness_config as cfg  # noqa: E402

KNOWLEDGE_KEYS = {'D': 'decision', 'L': 'lesson', 'P': 'project_intent'}


def main():
    parser = argparse.ArgumentParser(description='分配知识条目的下一个 ID')
    parser.add_argument('prefix', help='ID 前缀：D / L / P')
    parser.add_argument('--count', type=int, default=1, help='需要几个连续 ID，默认 1')
    args = parser.parse_args()

    prefix = args.prefix.upper()
    if prefix not in KNOWLEDGE_KEYS:
        print(f'错误：知识 ID 前缀只能是 {" / ".join(KNOWLEDGE_KEYS)}，收到 {prefix}', file=sys.stderr)
        return 2
    if args.count < 1:
        print('错误：--count 必须 >= 1', file=sys.stderr)
        return 2

    manifest = cfg.load_manifest()
    expected, digits = cfg.id_spec(manifest, KNOWLEDGE_KEYS[prefix])
    if expected != prefix:
        print(f'错误：manifest 中 {KNOWLEDGE_KEYS[prefix]} 的前缀为 {expected}，与请求 {prefix} 不一致', file=sys.stderr)
        return 2

    index = cfg.get_path(manifest, 'knowledge') / 'INDEX.md'
    text = index.read_text(encoding='utf-8') if index.is_file() else ''
    pattern = re.compile(r'^\|\s*' + re.escape(prefix) + r'-(\d+)\s*\|', re.MULTILINE)
    numbers = [int(value) for value in pattern.findall(text)]
    start = (max(numbers) if numbers else 0) + 1
    for number in range(start, start + args.count):
        print(f'{prefix}-{number:0{digits}d}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
