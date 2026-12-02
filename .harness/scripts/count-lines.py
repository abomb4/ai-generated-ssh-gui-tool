#!/usr/bin/env python3
"""统计代码库有效行数：按分类与扩展名汇总，并把统计口径与排除范围一并打印。

用法:
    python .harness/scripts/count-lines.py                     # 统计项目根目录
    python .harness/scripts/count-lines.py <dir>                # 统计指定目录
    python .harness/scripts/count-lines.py <dir> --top 20       # 附加最大的 20 个文件
    python .harness/scripts/count-lines.py <dir> --by-file      # 附加逐文件明细
    python .harness/scripts/count-lines.py <dir> --json         # 机器可读输出
    python .harness/scripts/count-lines.py --help               # 查看全部选项与口径

统计口径:
    总行数 = 按换行切分后的物理行数（末尾无换行也算一行）
    空行   = 去掉首尾空白后为空的行
    注释行 = 去掉首尾空白后以该语言行注释符开头，或整行落在块注释内的行
    括号行 = 去掉首尾空白后只由 {} () [] ; , 组成的行，仅代码与样式类文件剔除
    代码行 = 总行数 - 空行 - 注释行 - 括号行
    文档   = .md 等文档类文件按「非空行」计，不做注释剔除（含代码块）

退出码: 0 正常；2 参数错误或目录不存在。
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import unicodedata
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

CATEGORY_CODE = '代码'
CATEGORY_STYLE = '样式'
CATEGORY_MARKUP = '标记'
CATEGORY_DOC = '文档'
CATEGORY_CONFIG = '配置'
CATEGORY_OTHER = '其他'
CATEGORY_ORDER = (
    CATEGORY_CODE,
    CATEGORY_STYLE,
    CATEGORY_MARKUP,
    CATEGORY_DOC,
    CATEGORY_CONFIG,
    CATEGORY_OTHER,
)

SYNTAX_SLASH = 'slash'
SYNTAX_BLOCK = 'block'
SYNTAX_HASH = 'hash'
SYNTAX_DASH = 'dash'
SYNTAX_HTML = 'html'
SYNTAX_NONE = 'none'

# 每种注释语法的 (行注释符, 块注释符)
COMMENT_SYNTAX = {
    SYNTAX_SLASH: (('//',), ('/*', '*/')),
    SYNTAX_BLOCK: ((), ('/*', '*/')),
    SYNTAX_HASH: (('#',), None),
    SYNTAX_DASH: (('--',), ('/*', '*/')),
    SYNTAX_HTML: ((), ('<!--', '-->')),
    SYNTAX_NONE: ((), None),
}

# 排除目录按「为什么排除」分组，既用于剪枝，也用于输出统计口径
EXCLUDE_DIR_GROUPS = (
    (
        '版本控制',
        ('.git', '.svn', '.hg', '.jj', '.bzr'),
    ),
    (
        '编译产物与构建输出',
        (
            'target', 'dist', 'build', 'out', 'bin', 'obj', 'release', 'debug',
            'CMakeFiles', 'cmake-build-debug', 'cmake-build-release', 'CMakeCache',
            '.next', '.nuxt', '.svelte-kit', '.output', '.vercel', '.netlify',
            'coverage', 'htmlcov',
        ),
    ),
    (
        '依赖与虚拟环境',
        (
            'node_modules', 'bower_components', 'jspm_packages', 'vendor',
            '.venv', 'venv', '__pycache__', '.tox', '.eggs', 'site-packages',
        ),
    ),
    (
        '缓存目录',
        (
            '.cache', '.turbo', '.parcel-cache', '.pytest_cache', '.mypy_cache',
            '.ruff_cache', '.gradle', '.nyc_output', '.sass-cache',
        ),
    ),
    (
        '本地运行时数据',
        ('.devdata', 'logs', '.tmp'),
    ),
    (
        'IDE 与编辑器',
        ('.idea', '.vscode', '.vs', '.mvn', '.history', '.fleet'),
    ),
)

# 按相对路径排除（目录名太通用，不能按名字剪枝）；支持 * 匹配单层目录名
EXCLUDE_RELATIVE_PATTERNS = ('.harness/tmp', 'crates/*/bindings')

# 生成物与压缩产物不参与统计
EXCLUDE_FILE_PATTERNS = (
    '*.lock',
    '*-lock.json',
    '*-lock.yaml',
    '*.min.js',
    '*.min.css',
    '*.map',
    '*.snap',
    '*.bak',
    '.env',
    '.env.*',
)

MAX_FILE_BYTES = 4 * 1024 * 1024
MAX_PRUNED_PRINTED = 20
MAX_UNKNOWN_EXT_PRINTED = 6
# 排除范围列表的换行宽度，避免一行过长
WRAP_WIDTH = 100
CHINESE_NUMERALS = ('一', '二', '三', '四', '五', '六', '七', '八', '九')

# 纯括号行（只由这些字符组成）视为结构行，不计入有效代码行
STRUCTURE_CHARS = frozenset('{}()[];,')
STRUCTURE_CATEGORIES = (CATEGORY_CODE, CATEGORY_STYLE)

CATEGORY_EXTENSIONS = {
    CATEGORY_CODE: {
        SYNTAX_SLASH: (
            '.rs', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.go', '.java', '.kt',
            '.kts', '.c', '.h', '.cc', '.cpp', '.cxx', '.hxx', '.cs', '.swift', '.dart',
            '.php', '.scala', '.groovy', '.m', '.mm', '.jsonc',
        ),
        SYNTAX_HASH: ('.py', '.pyi', '.sh', '.bash', '.zsh', '.ps1', '.rb', '.pl', '.r', '.nim'),
        SYNTAX_DASH: ('.sql', '.lua', '.hs'),
    },
    CATEGORY_STYLE: {
        SYNTAX_BLOCK: ('.css', '.scss', '.sass', '.less', '.styl'),
    },
    CATEGORY_MARKUP: {
        SYNTAX_HTML: ('.html', '.htm', '.xhtml', '.xml', '.svg', '.vue', '.svelte'),
    },
    CATEGORY_DOC: {
        SYNTAX_NONE: ('.md', '.mdx', '.markdown', '.txt', '.rst', '.adoc'),
    },
    CATEGORY_CONFIG: {
        SYNTAX_HASH: ('.yaml', '.yml', '.toml', '.ini', '.cfg', '.conf', '.properties', '.cmake', '.mk'),
        SYNTAX_NONE: ('.json', '.json5'),
        SYNTAX_HTML: ('.plist',),
    },
}

# 扩展名 → (分类, 注释语法)
EXTENSION_SPECS = {}
for _category, _syntax_map in CATEGORY_EXTENSIONS.items():
    for _syntax, _extensions in _syntax_map.items():
        for _extension in _extensions:
            EXTENSION_SPECS[_extension] = (_category, _syntax)

EXCLUDE_DIR_NAMES = {
    name.lower() for _, names in EXCLUDE_DIR_GROUPS for name in names
}


@dataclass
class FileStat:
    """单个文件的统计结果。"""

    path: Path
    rel: str
    extension: str
    category: str
    total: int
    blank: int
    comment: int
    brace: int

    @property
    def code(self):
        """有效行数：总行数减去空行、纯注释行与纯括号行。"""
        return self.total - self.blank - self.comment - self.brace


@dataclass
class Aggregate:
    """一组文件的累加统计。"""

    files: int = 0
    total: int = 0
    blank: int = 0
    comment: int = 0
    brace: int = 0

    @property
    def code(self):
        """有效行数：总行数减去空行、纯注释行与纯括号行。"""
        return self.total - self.blank - self.comment - self.brace

    def add(self, stat):
        """累加一个文件的统计结果。"""
        self.files += 1
        self.total += stat.total
        self.blank += stat.blank
        self.comment += stat.comment
        self.brace += stat.brace


@dataclass
class ScanResult:
    """一次扫描的完整结果。"""

    root: Path
    stats: list
    pruned_dirs: list
    skipped: Counter
    unknown_extensions: Counter
    excluded_dirs: set
    excluded_paths: tuple


def build_parser():
    """构造命令行解析器。"""
    formatter = _HelpFormatter
    parser = argparse.ArgumentParser(
        prog='count-lines.py',
        description='统计代码库有效行数：按分类与扩展名汇总，并输出统计口径与排除范围。',
        epilog=(
            '统计口径：\n'
            '  总行数 = 按换行切分后的物理行数（末尾无换行也算一行）\n'
            '  空行   = 去掉首尾空白后为空的行\n'
            '  注释行 = 去掉首尾空白后以该语言行注释符开头，或整行落在块注释内的行\n'
            '  括号行 = 去掉首尾空白后只由 {} () [] ; , 组成的行（仅代码与样式类剔除）\n'
            '  代码行 = 总行数 - 空行 - 注释行 - 括号行\n'
            '  文档   = 文档类文件按「非空行」计，不做注释剔除（含代码块）\n'
            '排除范围（默认）：版本控制目录、编译产物、依赖与虚拟环境、缓存与覆盖率、IDE 目录、\n'
            '  锁定文件 / 压缩产物、二进制文件、超过 4 MB 的文件；实际清单在执行结果的「排除范围」中输出。'
        ),
        formatter_class=formatter,
    )
    parser.add_argument(
        'directory',
        nargs='?',
        default=str(ROOT),
        help='要统计的目录，默认项目根目录',
    )
    parser.add_argument(
        '--ext',
        action='append',
        default=[],
        metavar='.rs',
        help='只统计这些扩展名，可重复；默认统计内置白名单',
    )
    parser.add_argument(
        '--exclude',
        action='append',
        default=[],
        metavar='NAME',
        help='额外排除的目录名（不区分大小写），可重复',
    )
    parser.add_argument(
        '--top',
        type=int,
        default=10,
        metavar='N',
        help='附加「最大的 N 个文件」，0 表示不输出',
    )
    parser.add_argument(
        '--by-file',
        action='store_true',
        help='附加逐文件明细',
    )
    parser.add_argument(
        '--json',
        action='store_true',
        help='输出 JSON，便于脚本消费',
    )
    parser.add_argument(
        '--verbose',
        action='store_true',
        help='完整输出剪枝目录与被跳过的扩展名',
    )
    return parser


class _HelpFormatter(argparse.ArgumentDefaultsHelpFormatter, argparse.RawDescriptionHelpFormatter):
    """同时支持默认值展示与多行 epilog。"""


def resolve_extensions(user_extensions):
    """合并内置白名单与用户指定扩展名。"""
    if not user_extensions:
        return dict(EXTENSION_SPECS)
    specs = {}
    for raw in user_extensions:
        extension = raw.strip().lower()
        if not extension:
            continue
        if not extension.startswith('.'):
            extension = '.' + extension
        specs[extension] = EXTENSION_SPECS.get(extension, (CATEGORY_OTHER, SYNTAX_NONE))
    return specs


def is_excluded_dir(name, rel_path, extra_names, patterns):
    """判断目录是否应被剪枝。"""
    if name.lower() in extra_names:
        return True
    for pattern in patterns:
        if _match_relative_pattern(rel_path, pattern):
            return True
    return False


def _match_relative_pattern(rel_path, pattern):
    """判断相对路径是否命中路径模式，* 只匹配一层目录名。"""
    path_parts = rel_path.split('/')
    pattern_parts = pattern.split('/')
    if len(path_parts) != len(pattern_parts):
        return False
    for path_part, pattern_part in zip(path_parts, pattern_parts):
        if pattern_part == '*':
            continue
        if path_part != pattern_part:
            return False
    return True


def is_excluded_file(name):
    """判断文件名是否命中生成物 / 压缩产物规则。"""
    lowered = name.lower()
    for pattern in EXCLUDE_FILE_PATTERNS:
        if _match_pattern(lowered, pattern):
            return True
    return False


def _match_pattern(name, pattern):
    """极简通配匹配，避免引入 fnmatch 对路径分隔符的差异。"""
    if pattern.startswith('*') and pattern.endswith('*'):
        return pattern.strip('*') in name
    if pattern.startswith('*'):
        return name.endswith(pattern[1:])
    if pattern.endswith('*'):
        return name.startswith(pattern[:-1])
    return name == pattern


def collect_files(root, specs, extra_names, patterns):
    """遍历目录，返回待统计文件、剪枝目录与被跳过文件计数。"""
    files = []
    pruned_dirs = []
    skipped = Counter()
    unknown_extensions = Counter()

    for current, dirnames, filenames in os.walk(root):
        current_path = Path(current)
        kept = []
        for name in sorted(dirnames):
            child = current_path / name
            rel_path = child.relative_to(root).as_posix()
            if is_excluded_dir(name, rel_path, extra_names, patterns):
                pruned_dirs.append(rel_path)
                continue
            kept.append(name)
        dirnames[:] = kept

        for name in sorted(filenames):
            path = current_path / name
            if not path.is_file():
                continue
            if is_excluded_file(name):
                skipped['生成物 / 锁定 / 压缩文件'] += 1
                continue
            extension = path.suffix.lower()
            if extension not in specs:
                unknown_extensions[extension or '(无扩展名)'] += 1
                continue
            if path.stat().st_size > MAX_FILE_BYTES:
                skipped['超过大小上限（4 MB）'] += 1
                continue
            files.append(path)

    return files, pruned_dirs, skipped, unknown_extensions


def read_text(path):
    """读取文本；含 NUL 字节视为二进制并返回 None。"""
    data = path.read_bytes()
    if b'\x00' in data:
        return None
    text = data.decode('utf-8', errors='replace')
    if text.startswith('\ufeff'):
        text = text[1:]
    return text


def starts_with_any(text, prefixes):
    """判断文本是否以任一前缀开头。"""
    for prefix in prefixes:
        if text.startswith(prefix):
            return True
    return False


def is_structure_line(text):
    """判断是否为纯括号行：只由 {} () [] ; , 组成。"""
    for char in text:
        if char not in STRUCTURE_CHARS:
            return False
    return bool(text)


def count_lines(text, syntax, count_structure=False):
    """按注释语法统计文本的 (总行数, 空行数, 注释行数, 纯括号行数)。"""
    line_prefixes, block = COMMENT_SYNTAX[syntax]
    total = 0
    blank = 0
    comment = 0
    brace = 0
    in_block = False

    for raw in text.splitlines():
        total += 1
        stripped = raw.strip()
        if not stripped:
            blank += 1
            continue

        if in_block:
            end_pos = stripped.find(block[1])
            if end_pos < 0:
                comment += 1
                continue
            in_block = False
            rest = stripped[end_pos + len(block[1]):].strip()
            if not rest:
                comment += 1
            continue

        if starts_with_any(stripped, line_prefixes):
            comment += 1
            continue

        if block is not None and stripped.startswith(block[0]):
            end_pos = stripped.find(block[1], len(block[0]))
            if end_pos < 0:
                in_block = True
                comment += 1
                continue
            rest = stripped[end_pos + len(block[1]):].strip()
            if not rest:
                comment += 1
            continue

        if count_structure and is_structure_line(stripped):
            brace += 1
            continue

        if block is not None:
            open_pos = stripped.find(block[0])
            if open_pos >= 0:
                end_pos = stripped.find(block[1], open_pos + len(block[0]))
                if end_pos < 0:
                    in_block = True

    return total, blank, comment, brace


def scan(root, specs, extra_names):
    """扫描目录并返回完整统计结果。"""
    patterns = EXCLUDE_RELATIVE_PATTERNS
    files, pruned_dirs, skipped, unknown_extensions = collect_files(root, specs, extra_names, patterns)
    stats = []
    for path in files:
        text = read_text(path)
        if text is None:
            skipped['二进制文件'] += 1
            continue
        extension = path.suffix.lower()
        category, syntax = specs[extension]
        count_structure = category in STRUCTURE_CATEGORIES
        total, blank, comment, brace = count_lines(text, syntax, count_structure)
        stats.append(
            FileStat(
                path=path,
                rel=path.relative_to(root).as_posix(),
                extension=extension,
                category=category,
                total=total,
                blank=blank,
                comment=comment,
                brace=brace,
            )
        )
    return ScanResult(
        root=root,
        stats=stats,
        pruned_dirs=pruned_dirs,
        skipped=skipped,
        unknown_extensions=unknown_extensions,
        excluded_dirs=extra_names,
        excluded_paths=EXCLUDE_RELATIVE_PATTERNS,
    )


def aggregate_by(stats, key_func):
    """按指定维度聚合统计结果。"""
    groups = {}
    for stat in stats:
        key = key_func(stat)
        groups.setdefault(key, Aggregate()).add(stat)
    return groups


def display_width(text):
    """计算终端显示宽度，中文按两列。"""
    width = 0
    for char in text:
        if unicodedata.east_asian_width(char) in ('W', 'F'):
            width += 2
        else:
            width += 1
    return width


def pad(text, width, align='<'):
    """按显示宽度补空格。"""
    gap = width - display_width(text)
    if gap <= 0:
        return text
    if align == '>':
        return ' ' * gap + text
    return text + ' ' * gap


def format_number(value):
    """数字加千分位，便于读大数字。"""
    return f'{value:,}'


def render_table(headers, rows, aligns):
    """渲染对齐的等宽表格，中文按显示宽度补齐。"""
    widths = []
    for index, header in enumerate(headers):
        width = display_width(header)
        for row in rows:
            width = max(width, display_width(row[index]))
        widths.append(width)

    lines = []
    header_cells = [pad(header, widths[index], aligns[index]) for index, header in enumerate(headers)]
    lines.append('  ' + '  '.join(header_cells).rstrip())
    lines.append('  ' + '  '.join('-' * width for width in widths))
    for row in rows:
        cells = [pad(row[index], widths[index], aligns[index]) for index in range(len(headers))]
        lines.append('  ' + '  '.join(cells).rstrip())
    return lines


def aggregate_cells(group):
    """把聚合结果转成表格数字列：文件数 / 总行数 / 空行 / 注释行 / 括号行 / 代码行。"""
    return (
        format_number(group.files),
        format_number(group.total),
        format_number(group.blank),
        format_number(group.comment),
        format_number(group.brace),
        format_number(group.code),
    )


def build_category_rows(category_groups):
    """构造分类汇总表的行。"""
    rows = []
    for category in CATEGORY_ORDER:
        group = category_groups.get(category)
        if group is None:
            continue
        rows.append((category,) + aggregate_cells(group))
    return rows


def build_extension_rows(extension_groups):
    """构造按扩展名汇总的行，按有效行数降序。"""
    ordered = sorted(extension_groups.items(), key=lambda item: item[1].code, reverse=True)
    rows = []
    for extension, group in ordered:
        rows.append((extension,) + aggregate_cells(group))
    return rows


def build_file_rows(stats):
    """构造逐文件明细行，按有效行数降序。"""
    rows = []
    for stat in sorted(stats, key=lambda item: item.code, reverse=True):
        rows.append(
            (
                stat.rel,
                stat.category,
                format_number(stat.total),
                format_number(stat.brace),
                format_number(stat.code),
            )
        )
    return rows


def section_title(index, title):
    """生成「序号、标题」，序号从 1 开始。"""
    return f'{CHINESE_NUMERALS[index - 1]}、{title}'


def print_wrapped_list(label, items, label_width):
    """输出「标签: 若干条目」，超过宽度自动折行对齐。"""
    prefix = '  ' + pad(label, label_width) + ': '
    indent = ' ' * display_width(prefix)
    line = prefix
    first_item = True
    for item in items:
        candidate = line + item + ' '
        if display_width(candidate) > WRAP_WIDTH and not first_item:
            print(line.rstrip())
            line = indent + item + ' '
        else:
            line = candidate
        first_item = False
    print(line.rstrip())


def print_scope():
    """输出统计口径。"""
    print(section_title(1, '统计口径'))
    print('  总行数 : 按换行切分后的物理行数（末尾无换行也算一行）')
    print('  空行   : 去掉首尾空白后为空的行')
    print('  注释行 : 去掉首尾空白后以该语言行注释符开头，或整行落在块注释内的行')
    print('  括号行 : 去掉首尾空白后只由 {} () [] ; , 组成的行；仅代码与样式类文件剔除')
    print('  代码行 : 总行数 - 空行 - 注释行 - 括号行')
    print('  文档   : 文档类文件按「非空行」计，不做注释剔除（含代码块）')
    print('  说明   : 只认行首注释符，字符串里的 // 不算注释；Python 文档字符串算代码行')
    print()


def print_exclusions(result, verbose):
    """输出排除范围与剪枝结果。"""
    print(section_title(2, '排除范围（属于统计口径，不计入任何数字）'))
    labels = [reason for reason, _ in EXCLUDE_DIR_GROUPS]
    labels.extend(('额外排除目录', '按路径排除', '文件排除', '其他排除', '实际剪枝目录', '跳过文件'))
    labels.append('未纳入统计的扩展名')
    label_width = max(display_width(label) for label in labels)

    for reason, names in EXCLUDE_DIR_GROUPS:
        print_wrapped_list(reason, sorted(names), label_width)
    extra = sorted(result.excluded_dirs - EXCLUDE_DIR_NAMES)
    if extra:
        print_wrapped_list('额外排除目录', extra, label_width)
    print_wrapped_list('按路径排除', result.excluded_paths, label_width)
    print_wrapped_list('文件排除', EXCLUDE_FILE_PATTERNS, label_width)
    max_mb = MAX_FILE_BYTES // (1024 * 1024)
    print(f'  {pad("其他排除", label_width)}: 含 NUL 字节的二进制文件、超过 {max_mb} MB 的文件')

    pruned_count = len(result.pruned_dirs)
    print(f'  {pad("实际剪枝目录", label_width)}: {pruned_count} 个')
    shown = result.pruned_dirs
    if not verbose:
        shown = pruned_dirs_with_limit(result.pruned_dirs)
    for rel_path in shown:
        print(f'    - {rel_path}/')
    if pruned_count > len(shown):
        print(f'    ... 其余 {pruned_count - len(shown)} 个用 --verbose 查看')

    if result.skipped:
        skipped_items = [f'{name} {count} 个' for name, count in sorted(result.skipped.items())]
        print_wrapped_list('跳过文件', skipped_items, label_width)
    else:
        print(f'  {pad("跳过文件", label_width)}: 无')

    if result.unknown_extensions:
        items = result.unknown_extensions.most_common()
        if not verbose:
            items = items[:MAX_UNKNOWN_EXT_PRINTED]
        summary = [f'{name} {count} 个' for name, count in items]
        total = sum(result.unknown_extensions.values())
        suffix = '' if verbose else f'（共 {total} 个，用 --verbose 看全部）'
        print(f'  {pad("未纳入统计的扩展名", label_width)}: ' + '，'.join(summary) + suffix)
    print()


def pruned_dirs_with_limit(pruned_dirs):
    """只取前若干个剪枝目录用于展示。"""
    if len(pruned_dirs) <= MAX_PRUNED_PRINTED:
        return pruned_dirs
    return pruned_dirs[:MAX_PRUNED_PRINTED]


def print_tables(result, args):
    """输出分类、扩展名、关键结论与可选明细。"""
    category_groups = aggregate_by(result.stats, lambda stat: stat.category)
    extension_groups = aggregate_by(result.stats, lambda stat: stat.extension)
    total = Aggregate()
    for stat in result.stats:
        total.add(stat)

    print(section_title(3, '分类汇总'))
    rows = build_category_rows(category_groups)
    rows.append(('合计',) + aggregate_cells(total))
    aligns = ('<', '>', '>', '>', '>', '>', '>')
    headers = ('分类', '文件数', '总行数', '空行', '注释行', '括号行', '代码行')
    for line in render_table(headers, rows, aligns):
        print(line)
    print()

    print(section_title(4, '按扩展名汇总'))
    aligns = ('<', '>', '>', '>', '>', '>', '>')
    headers = ('扩展名', '文件数', '总行数', '空行', '注释行', '括号行', '代码行')
    for line in render_table(headers, build_extension_rows(extension_groups), aligns):
        print(line)
    print()

    code_group = category_groups.get(CATEGORY_CODE, Aggregate())
    doc_group = category_groups.get(CATEGORY_DOC, Aggregate())
    config_group = category_groups.get(CATEGORY_CONFIG, Aggregate())
    print(section_title(5, '关键结论'))
    print(f'  代码行数（有效）  : {format_number(code_group.code)}')
    print(f'  代码行数（物理）  : {format_number(code_group.total)}')
    print(f'  代码纯括号行      : {format_number(code_group.brace)}')
    print(f'  文档资产行数      : {format_number(doc_group.code)}  （非空行，含代码块）')
    print(f'  配置行数（有效）  : {format_number(config_group.code)}')
    print(f'  参与统计          : {format_number(total.files)} 个文件，有效行 {format_number(total.code)}')
    print(f'  物理总行数        : {format_number(total.total)}')
    ratio_text = '无文档文件' if not doc_group.code else f'1 : {code_group.code / doc_group.code:.2f}'
    print(f'  文档 : 代码       : {ratio_text}')
    print()

    next_index = 6
    if args.top > 0 and result.stats:
        print(section_title(next_index, f'最大的 {args.top} 个文件（按有效行）'))
        next_index += 1
        ordered = sorted(result.stats, key=lambda stat: stat.code, reverse=True)[: args.top]
        rows = [(stat.rel, format_number(stat.total), format_number(stat.code)) for stat in ordered]
        aligns = ('<', '>', '>')
        for line in render_table(('文件', '总行数', '代码行'), rows, aligns):
            print(line)
        print()

    if args.by_file:
        print(section_title(next_index, '逐文件明细（按有效行降序）'))
        rows = build_file_rows(result.stats)
        aligns = ('<', '<', '>', '>', '>')
        for line in render_table(('文件', '分类', '总行数', '括号行', '代码行'), rows, aligns):
            print(line)
        print()


def build_payload(result, args):
    """构造 JSON 输出。"""
    category_groups = aggregate_by(result.stats, lambda stat: stat.category)
    extension_groups = aggregate_by(result.stats, lambda stat: stat.extension)
    total = Aggregate()
    for stat in result.stats:
        total.add(stat)

    def to_dict(group):
        return {
            'files': group.files,
            'total': group.total,
            'blank': group.blank,
            'comment': group.comment,
            'brace': group.brace,
            'code': group.code,
        }

    payload = {
        'root': str(result.root),
        'scope': {
            'total_lines': '按换行切分后的物理行数',
            'blank': '去掉首尾空白后为空的行',
            'comment': '行首注释符开头或整行处于块注释内的行',
            'brace': '只由 {} () [] ; , 组成的行，仅代码与样式类文件剔除',
            'code': '总行数 - 空行 - 注释行 - 括号行',
            'document': '文档类文件按非空行计，不做注释剔除',
        },
        'exclusions': {
            'dir_groups': {reason: sorted(names) for reason, names in EXCLUDE_DIR_GROUPS},
            'extra_dirs': sorted(result.excluded_dirs - EXCLUDE_DIR_NAMES),
            'relative_patterns': list(result.excluded_paths),
            'file_patterns': list(EXCLUDE_FILE_PATTERNS),
            'max_file_bytes': MAX_FILE_BYTES,
            'pruned_dirs': result.pruned_dirs,
            'skipped_files': dict(result.skipped),
            'unknown_extensions': dict(result.unknown_extensions),
        },
        'summary': to_dict(total),
        'categories': {name: to_dict(group) for name, group in category_groups.items()},
        'extensions': {name: to_dict(group) for name, group in extension_groups.items()},
        'files': [
            {
                'path': stat.rel,
                'extension': stat.extension,
                'category': stat.category,
                'total': stat.total,
                'blank': stat.blank,
                'comment': stat.comment,
                'brace': stat.brace,
                'code': stat.code,
            }
            for stat in sorted(result.stats, key=lambda item: item.code, reverse=True)
        ],
    }
    if args.top > 0:
        payload['top_files'] = payload['files'][: args.top]
    return payload


def emit_json(payload):
    """输出 JSON；固定写 UTF-8 字节，避免 Windows 重定向时落到本地编码。"""
    text = json.dumps(payload, ensure_ascii=False, indent=2) + '\n'
    buffer = getattr(sys.stdout, 'buffer', None)
    if buffer is None:
        sys.stdout.write(text)
        return
    buffer.write(text.encode('utf-8'))
    buffer.flush()


def main(argv=None):
    """命令行入口。"""
    parser = build_parser()
    args = parser.parse_args(argv)

    root = Path(args.directory).expanduser()
    if not root.is_absolute():
        root = (Path.cwd() / root).resolve()
    if not root.is_dir():
        print(f'目录不存在或不是目录：{root}', file=sys.stderr)
        return 2

    specs = resolve_extensions(args.ext)
    extra_names = set(EXCLUDE_DIR_NAMES)
    for name in args.exclude:
        cleaned = name.strip().lower()
        if cleaned:
            extra_names.add(cleaned)

    result = scan(root, specs, extra_names)
    if args.json:
        payload = build_payload(result, args)
        emit_json(payload)
        return 0

    print('代码行数统计')
    print(f'  统计根目录: {root}')
    print(f'  统计扩展名: {len(specs)} 种' + ('（用户指定）' if args.ext else '（内置白名单）'))
    print()
    print_scope()
    print_exclusions(result, args.verbose)
    print_tables(result, args)
    return 0


if __name__ == '__main__':
    sys.exit(main())
