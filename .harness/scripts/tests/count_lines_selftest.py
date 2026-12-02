#!/usr/bin/env python3
"""count-lines.py 自测：验证注释识别、排除剪枝与路径模式匹配。

用法:
    python .harness/scripts/tests/count_lines_selftest.py

退出码: 0 全部通过；1 存在断言失败。
"""

import importlib.util
import sys
from pathlib import Path

# 自测加载脚本时不留 __pycache__，避免污染工作区
sys.dont_write_bytecode = True

SCRIPT = Path(__file__).resolve().parents[1] / 'count-lines.py'
FAILURES = []


def load_module():
    """按文件路径加载 count-lines.py，避免依赖包结构。"""
    spec = importlib.util.spec_from_file_location('count_lines', SCRIPT)
    module = importlib.util.module_from_spec(spec)
    sys.modules['count_lines'] = module
    spec.loader.exec_module(module)
    return module


def check(name, actual, expected):
    """断言相等并记录失败。"""
    if actual == expected:
        print(f'  ok   {name}')
        return
    FAILURES.append(f'{name}: 期望 {expected}，实际 {actual}')
    print(f'  FAIL {name}: 期望 {expected}，实际 {actual}')


def main():
    """执行全部用例。"""
    module = load_module()

    print('注释识别')
    slash_text = '\n'.join([
        '// 行注释',
        'code(); /* 块注释开始',
        '仍在块注释内',
        '*/ code2();',
        '/* 整行块注释 */',
        'let url = "http://x"; // 行尾注释',
        '   ',
    ])
    # 7 行里：空行 1 行；注释 3 行（行注释、块注释中间行、整行块注释）；其余 3 行为代码行
    check('slash 总行数', module.count_lines(slash_text, 'slash')[0], 7)
    check('slash 空行数', module.count_lines(slash_text, 'slash')[1], 1)
    check('slash 注释行数', module.count_lines(slash_text, 'slash')[2], 3)

    hash_text = '# 注释\nx = 1\n'
    check('hash 注释行数', module.count_lines(hash_text, 'hash')[2], 1)
    check('hash 总行数', module.count_lines(hash_text, 'hash')[0], 2)

    html_text = '<!-- 开始\n中间\n结束 -->\n<p>x</p>\n'
    check('html 块注释行数', module.count_lines(html_text, 'html')[2], 3)

    md_text = '# 标题\n\n正文\n'
    check('md 不把标题当注释', module.count_lines(md_text, 'none')[2], 0)

    print('括号行')
    brace_text = '{\n  a();\n}\n});\nelse {\n'
    check('括号行数', module.count_lines(brace_text, 'slash', True)[3], 3)
    check('括号行开关关闭', module.count_lines(brace_text, 'slash', False)[3], 0)
    check('非括号行不误判', module.is_structure_line('if (x) {'), False)

    print('排除规则')
    check('路径模式命中', module._match_relative_pattern('crates/app/bindings', 'crates/*/bindings'), True)
    check('路径模式不跨层', module._match_relative_pattern('crates/app/x/bindings', 'crates/*/bindings'), False)
    check('路径模式不等长', module._match_relative_pattern('crates/bindings', 'crates/*/bindings'), False)
    check('锁文件被排除', module.is_excluded_file('package-lock.json'), True)
    check('普通文件保留', module.is_excluded_file('main.rs'), False)

    print('扩展名归类')
    check('.rs 归代码', module.EXTENSION_SPECS['.rs'][0], module.CATEGORY_CODE)
    check('.md 归文档', module.EXTENSION_SPECS['.md'][0], module.CATEGORY_DOC)
    check('.toml 归配置', module.EXTENSION_SPECS['.toml'][0], module.CATEGORY_CONFIG)

    if FAILURES:
        print()
        for failure in FAILURES:
            print(f'失败：{failure}')
        return 1
    print()
    print('全部通过')
    return 0


if __name__ == '__main__':
    sys.exit(main())
