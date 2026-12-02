#!/usr/bin/env python3
"""所有校验 / 维护脚本共用的 manifest 读取入口。

目的：脚本不硬编码路径、ID 前缀与干系人标识；换项目时只改 manifest.json，
不必逐个脚本搜索替换。本模块只读，不写任何文件。

用法:
    import harness_config as cfg
    manifest = cfg.load_manifest()
    docs = cfg.get_path(manifest, 'docs')
    prefix, digits = cfg.id_spec(manifest, 'task')
    ids = cfg.stakeholder_ids(manifest)
"""

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MANIFEST_PATH = ROOT / '.harness' / 'manifest.json'
ID_EXAMPLE_RE = re.compile(r'^([A-Z]+)-(\d+)$')


def load_manifest(path=None):
    """读取 manifest.json；返回 dict。文件缺失或非法直接抛出，调用方不应静默降级。"""
    target = Path(path) if path else MANIFEST_PATH
    return json.loads(target.read_text(encoding='utf-8'))


def get_path(manifest, key):
    """从 manifest.paths 取路径并相对仓库根解析；未配置即报错，不用默认值掩盖配置遗漏。"""
    value = manifest.get('paths', {}).get(key)
    if not value:
        raise KeyError(f'manifest.paths.{key} 未配置：脚本不能依赖硬编码路径')
    return ROOT / value


def id_spec(manifest, key):
    """从 id_conventions 的示例值推导 (前缀, 位数)，例如 TASK-0001 → ('TASK', 4)。"""
    example = manifest.get('id_conventions', {}).get(key)
    match = ID_EXAMPLE_RE.match(example or '')
    if not match:
        raise KeyError(f'manifest.id_conventions.{key} 缺失或格式不合规：{example}')
    return match.group(1), len(match.group(2))


def id_regex(manifest, key, anchored=True):
    """按 manifest 的 ID 约定生成正则，anchored 控制是否加 ^ $。"""
    prefix, digits = id_spec(manifest, key)
    # ID 约定的示例形如 TASK-0001 / PU-001，分隔符必须保留，否则 PU-001 匹配不到
    pattern = re.escape(prefix) + r'[-_]' + r'\d{' + str(digits) + r'}'
    return re.compile(('^' if anchored else '') + pattern + ('$' if anchored else ''))


def stakeholder_ids(manifest):
    """干系人标识列表；兼容旧版单值 fixed_id，新配置优先读 ids。"""
    config = manifest.get('stakeholders', {})
    ids = config.get('ids')
    if not ids:
        legacy = config.get('fixed_id')
        ids = [legacy] if legacy else []
    if not ids or any(not isinstance(item, str) or not item for item in ids):
        raise KeyError('manifest.stakeholders.ids 必须是非空字符串数组')
    return ids


def primary_stakeholder(manifest):
    """默认确认人：显式 primary 优先，否则取 ids 第一项。本项目只配一人时即唯一干系人。"""
    config = manifest.get('stakeholders', {})
    primary = config.get('primary')
    ids = stakeholder_ids(manifest)
    if primary and primary in ids:
        return primary
    return ids[0]
