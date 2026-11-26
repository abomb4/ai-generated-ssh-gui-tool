#!/usr/bin/env python3
"""校验 .harness 资产自洽性。所有约束能自动检查的，就不要靠 AI 自觉。

用法:
    python .harness/scripts/harness-check.py            # 全量检查
    python .harness/scripts/harness-check.py --quiet     # 只输出问题

检查项:
    A. manifest.json 可解析，且登记的文件路径真实存在
    B. 技能：frontmatter 含 name / description，name 与目录名一致
    C. 规范分层：语言规范含「不可让渡的硬约束」+「通用条款的落地」，且每种语言都被某个 code-generator 技能引用
    D. 模板：含 template_version 与「模板变更记录」
    E. 知识库：条目与 INDEX.md 双向一致，每条带来源与日期
    F. 任务：active 目录必备文件齐全，doc_id 与目录名一致，INDEX 已登记
    G. 反模式：禁止「第 N 节」这类硬引用序号（编号由脚本生成，会漂移）
    H. 编号：所有 Markdown 标题编号与脚本输出一致
    I. 文档：docs/ 下的需求 / 设计文档按模板校验（confirmed 的按门禁标准算 error）；
       docs/ 只放带两位数字前缀的正式文档，约定说明见 docs/README.md
    J. 临时目录：`.harness/tmp/` 下的会话目录名符合工作流白名单（小写字母、数字、连字符，≤64），
       否则清理脚本会拒绝，目录变成残留

不做换行检查：换行由 `.gitattributes` 在 add / checkout 时保证（提交进仓库的一律 LF，
检出时文本为 LF、Windows 脚本为 CRLF），工作区现状不影响仓库内容，无需脚本校验。
临时目录 `.harness/tmp/` 只放一次性产物，不参与 Markdown 编号与硬引用检查。

退出码: 0 全部通过；1 存在 error。
"""

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HARNESS = ROOT / '.harness'
TEMP_DIR = HARNESS / 'tmp'
DOCS = ROOT / 'docs'
DOC_FILE_RE = re.compile(r'^\d{2}-[A-Za-z0-9][A-Za-z0-9-]*\.md$')
INDEX_ENTRY_RE = re.compile(r'^## ([A-Z]{1,5}-\d+)[：:]', re.MULTILINE)
INDEX_ROW_RE = re.compile(r'^\|\s*([A-Z]{1,5}-\d+)\s*\|', re.MULTILINE)
SECTION_REF_RE = re.compile(r'第\s?\d+\s?节')
REQUIRED_TASK_FILES = ('task.md', 'handoff-context.md', 'work-log.md')
TEMP_SESSION_RE = re.compile(r'^[a-z0-9][a-z0-9-]*$')
MAX_TEMP_SESSION_LENGTH = 64

errors = []
warnings = []


def fail(message):
    errors.append(message)


def warn(message):
    warnings.append(message)


def parse_frontmatter(path):
    """极简 frontmatter 解析：只取顶层 key: value，不处理嵌套。"""
    text = path.read_text(encoding='utf-8')
    lines = text.splitlines()
    if not lines or lines[0].strip() != '---':
        return {}, text
    data = {}
    for line in lines[1:]:
        if line.strip() == '---':
            break
        if line.startswith((' ', '\t', '#')) or ':' not in line:
            continue
        key, _, value = line.partition(':')
        data[key.strip()] = value.split('#')[0].strip().strip('"')
    return data, text


def check_manifest():
    manifest_path = HARNESS / 'manifest.json'
    try:
        manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
    except (OSError, json.JSONDecodeError) as exc:
        fail(f'manifest.json 无法解析：{exc}')
        return None

    for key, value in manifest.get('standards', {}).get('by_language', {}).items():
        if not (ROOT / value).is_file():
            fail(f'manifest standards.{key} 指向的文件不存在：{value}')

    for key, value in manifest.get('paths', {}).items():
        if isinstance(value, str) and value.endswith('.md') and not (ROOT / value).is_file():
            fail(f'manifest paths.{key} 指向的文件不存在：{value}')

    for key, value in manifest.get('templates', {}).items():
        if isinstance(value, str) and value.endswith('.md') and not (ROOT / value).is_file():
            fail(f'manifest templates.{key} 指向的文件不存在：{value}')

    for skill in manifest.get('skills', []):
        path = HARNESS / skill['path']
        if not path.is_file():
            fail(f'manifest 登记的技能不存在：{skill["path"]}')

    for name in ('number_headings', 'check_assets'):
        entry = manifest.get('scripts', {}).get(name, {})
        if isinstance(entry, dict) and entry.get('path') and not (ROOT / entry['path']).is_file():
            fail(f'manifest scripts.{name} 指向的文件不存在：{entry["path"]}')

    template_names = [p.name for p in (HARNESS / 'templates').glob('*.md')]
    for stage in manifest.get('stages', []):
        for output in stage.get('output', []):
            if '<' in output or not output.endswith('.md'):
                continue
            # 产物在 docs/ 下带两位数字前缀（docs/01-requirements.md），比对时去掉目录与前缀
            stem = re.sub(r'^\d{2}-', '', Path(output).name)
            # 模板文件名带三位前缀（101-requirements.md），按后缀匹配
            if not any(name.endswith(stem) for name in template_names):
                warn(f'阶段 {stage["id"]} 声明的产物无对应模板：{output}')

    return manifest


def check_skills(manifest):
    skill_dir = HARNESS / 'skills'
    for path in sorted(skill_dir.glob('*/SKILL.md')):
        data, _ = parse_frontmatter(path)
        if not data.get('name'):
            fail(f'{path.relative_to(ROOT)} 缺少 name')
        elif data['name'] != path.parent.name:
            fail(f'{path.relative_to(ROOT)} 的 name 与目录名不一致：{data["name"]}')
        if not data.get('description'):
            fail(f'{path.relative_to(ROOT)} 缺少 description')

    registered = {skill['id'] for skill in (manifest or {}).get('skills', [])}
    for path in sorted(skill_dir.glob('*/SKILL.md')):
        if path.parent.name not in registered:
            fail(f'技能未在 manifest.skills 登记：{path.parent.name}')


def check_standards():
    """规范分层：通用 + 语言两层，语言规范两层结构固定，且每种语言都有技能承接。"""
    std_dir = HARNESS / 'standards'
    lang_docs = set()
    for path in sorted(std_dir.glob('*.md')):
        if path.name.startswith('_'):
            continue
        text = path.read_text(encoding='utf-8')
        for title in ('不可让渡的硬约束', '通用条款的落地'):
            if title not in text:
                fail(f'{path.relative_to(ROOT)} 缺少「{title}」节：语言规范必须分「硬约束」与「通用条款落地」两节')
        lang_docs.add(path.name)

    covered = set()
    for path in sorted((HARNESS / 'skills').glob('code-generator-*/SKILL.md')):
        text = path.read_text(encoding='utf-8')
        refs = set(re.findall(r'standards/([A-Za-z0-9_.\-]+\.md)', text))
        if not refs:
            fail(f'{path.relative_to(ROOT)} 未引用任何 standards 文件')
        for name in refs:
            if not (std_dir / name).is_file():
                fail(f'{path.relative_to(ROOT)} 引用的 standards/{name} 不存在')
            covered.add(name)
        for required in ('workflow/coding.md', '_common.md'):
            if required not in text:
                fail(f'{path.relative_to(ROOT)} 未引用 {required}：编码技能必须挂在通用流程与通用规范上')

    for name in sorted(lang_docs - covered):
        fail(f'standards/{name} 没有对应的 code-generator 技能引用：新增语言需同步建技能')


def check_templates():
    for path in sorted((HARNESS / 'templates').glob('*.md')):
        data, text = parse_frontmatter(path)
        name = path.relative_to(ROOT)
        if not data.get('template_version'):
            fail(f'{name} 缺少 template_version')
        if '模板变更记录' not in text:
            fail(f'{name} 缺少「模板变更记录」')
        if not re.match(r'^\d{3}-', path.name):
            fail(f'{name} 文件名缺少三位数字前缀')


def check_knowledge():
    index_path = HARNESS / 'knowledge' / 'INDEX.md'
    if not index_path.is_file():
        fail('knowledge/INDEX.md 不存在')
        return

    index_text = index_path.read_text(encoding='utf-8')
    declared = set(INDEX_ROW_RE.findall(index_text))

    actual = {}
    for path in sorted((HARNESS / 'knowledge').glob('*.md')):
        if path.name in ('INDEX.md', 'README.md'):
            continue
        text = path.read_text(encoding='utf-8')
        for ident in INDEX_ENTRY_RE.findall(text):
            actual.setdefault(ident, path.name)
            block = text.split(f'## {ident}', 1)[1].split('\n## ', 1)[0]
            if '来源' not in block or '日期' not in block:
                fail(f'{path.name} 的 {ident} 缺少来源或日期')

    for ident in sorted(set(actual) - declared):
        fail(f'知识条目 {ident}（{actual[ident]}）未登记到 knowledge/INDEX.md')
    for ident in sorted(declared - set(actual)):
        fail(f'knowledge/INDEX.md 登记的 {ident} 在条目文件中不存在')


def check_tasks():
    active_dir = HARNESS / 'tasks' / 'active'
    index_path = HARNESS / 'tasks' / 'INDEX.md'
    index_ids = set(INDEX_ROW_RE.findall(index_path.read_text(encoding='utf-8'))) if index_path.is_file() else set()

    for task_dir in sorted(p for p in active_dir.iterdir() if p.is_dir()) if active_dir.is_dir() else []:
        if not re.match(r'^TASK-\d{4}$', task_dir.name):
            fail(f'任务目录命名不合规（应 TASK-0001）：{task_dir.name}')
            continue
        for required in REQUIRED_TASK_FILES:
            if not (task_dir / required).is_file():
                fail(f'{task_dir.name} 缺少 {required}')
        task_card = task_dir / 'task.md'
        if task_card.is_file():
            data, _ = parse_frontmatter(task_card)
            if data.get('doc_id') != task_dir.name:
                fail(f'{task_dir.name}/task.md 的 doc_id 与目录名不一致：{data.get("doc_id")}')
        if task_dir.name not in index_ids:
            fail(f'任务 {task_dir.name} 未登记到 tasks/INDEX.md')


def check_temp_sessions():
    """临时会话目录名必须能被清理脚本接受，否则目录无法按规范清除。"""
    if not TEMP_DIR.is_dir():
        return
    for path in sorted(p for p in TEMP_DIR.iterdir() if p.is_dir()):
        too_long = len(path.name) > MAX_TEMP_SESSION_LENGTH
        if TEMP_SESSION_RE.match(path.name) and not too_long:
            continue
        fail(
            f'.harness/tmp/{path.name} 会话 ID 不合规（只允许小写字母、数字、连字符，'
            f'长度不超过 {MAX_TEMP_SESSION_LENGTH}）：清理脚本会拒绝该目录。'
            f'先改名为合规 ID，再运行 .harness/scripts/clear-ai-tmp.ps1 <会话ID> 清理，'
            f'不要手工删除'
        )


def check_section_refs():
    targets = list(HARNESS.rglob('*.md')) + list(DOCS.glob('*.md'))
    targets = [path for path in targets if TEMP_DIR not in path.parents]
    for path in sorted(targets):
        for number, line in enumerate(path.read_text(encoding='utf-8').splitlines(), 1):
            if SECTION_REF_RE.search(line):
                fail(f'{path.relative_to(ROOT)}:{number} 使用了硬引用序号「第 N 节」，请改用标题名')


def check_numbering():
    script = HARNESS / 'scripts' / 'markdown-number-fix.py'
    if not script.is_file():
        fail('编号脚本缺失，无法校验标题编号')
        return
    targets = sorted(HARNESS.rglob('*.md')) + sorted(DOCS.glob('*.md')) + [ROOT / 'AGENTS.md', ROOT / 'CLAUDE.md']
    targets = [path for path in targets if TEMP_DIR not in path.parents]
    for path in targets:
        if not path.is_file():
            continue
        result = subprocess.run(
            [sys.executable, str(script), str(path), '--check'],
            capture_output=True, text=True, encoding='utf-8', errors='replace'
        )
        if result.returncode == 2:
            fail(f'{path.relative_to(ROOT)} 标题编号未按脚本重排，运行 markdown-number-fix.py')
        elif result.returncode not in (0, 2):
            warn(f'编号脚本处理 {path.relative_to(ROOT)} 失败：{result.stderr.strip()}')


def check_docs_layout():
    """docs/ 是项目级正式文档的唯一位置：必须有约定说明，正式文档必须带两位数字前缀。"""
    if not DOCS.is_dir():
        fail('docs/ 目录不存在：项目级正式文档必须放 docs/，见 AGENTS.md')
        return
    if not (DOCS / 'README.md').is_file():
        fail('docs/README.md 缺失：目录命名与编号约定必须落文件，否则新文档无从遵守')
    for path in sorted(DOCS.glob('*.md')):
        if path.name == 'README.md':
            continue
        if not DOC_FILE_RE.match(path.name):
            fail(f'docs/{path.name} 缺少两位数字前缀（形如 01-requirements.md），'
                 f'编号表示软件工程阶段顺序')


def check_formal_docs():
    """正式文档按模板校验。已 confirmed 的文档按门禁标准算 error，草稿只提示。"""
    script = HARNESS / 'scripts' / 'doc-lint.py'
    if not script.is_file():
        fail('doc-lint.py 缺失，无法校验需求 / 设计文档是否符合模板')
        return

    docs = sorted(path for path in DOCS.glob('*.md') if DOC_FILE_RE.match(path.name)) if DOCS.is_dir() else []
    if not docs:
        return
    # 需求与设计必须同批校验，跨文档追溯（FR/NFR/C 是否被设计覆盖）才成立
    result = subprocess.run(
        [sys.executable, str(script), *[str(doc) for doc in docs], '--respect-status', '--json', '--quiet'],
        capture_output=True, text=True, encoding='utf-8', errors='replace'
    )
    if result.returncode not in (0, 1):
        warn(f'docs 文档校验执行失败：{result.stderr.strip()[:200]}')
        return
    try:
        findings = json.loads(result.stdout or '[]')
    except json.JSONDecodeError:
        warn('docs 文档校验输出无法解析')
        return
    for item in findings:
        message = f'{item["file"]}:{item["line"]} [{item["rule"]}] {item["message"]}'
        fail(message) if item['level'] == 'error' else warn(message)


def main():
    parser = argparse.ArgumentParser(description='校验 .harness 资产自洽性')
    parser.add_argument('--quiet', action='store_true', help='全部通过时不输出成功信息')
    args = parser.parse_args()

    manifest = check_manifest()
    check_skills(manifest)
    check_standards()
    check_templates()
    check_knowledge()
    check_tasks()
    check_docs_layout()
    check_temp_sessions()
    check_section_refs()
    check_formal_docs()
    check_numbering()

    for message in warnings:
        print(f'WARN  {message}')
    for message in errors:
        print(f'ERROR {message}')

    if errors:
        print(f'\n检查未通过：{len(errors)} 个 error，{len(warnings)} 个 warning')
        sys.exit(1)

    if not args.quiet:
        print(f'检查通过：0 个 error，{len(warnings)} 个 warning')
    sys.exit(0)


if __name__ == '__main__':
    main()
