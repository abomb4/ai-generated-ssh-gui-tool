// 连接清单视图：分组树、搜索、右键菜单与新建入口。
// Ref: TASK-0005 / DD-0001 4.3.5「连接清单」、5.1 API-007/API-050 至 API-053；TASK-0018 / FR-038
// Ref: TASK-0023 / FR-035（作为面板内视图，容器与页签由 `shell/panels/Panel.tsx` 提供）
//
// 单击选中、双击打开会话；右键菜单由动作注册表生成，编辑器与对话框目标放在 `ui` 切片，
// 由壳层的 `ConnectionsDialogs` 统一渲染，切换页签或隐藏面板不会把对话框埋在隐藏节点里。
// Ref: TASK-0024 / RV-0010 R-013（事件订阅失败必须提示，不允许悬空拒绝）

import { useEffect, useMemo, useState } from 'react';
import type { JSX, MouseEvent } from 'react';
import { listen } from '@tauri-apps/api/event';

import {
  buildConnectionContextModel,
  buildGroupContextModel,
  contextMenuEntries,
} from '../../actions/context';
import { describeError } from '../../ipc/errors';
import { t } from '../../locales';
import { useConnectionsStore } from '../../stores/connections';
import { useLayoutStore } from '../../stores/layout';
import { useToastStore } from '../../stores/toasts';
import { useMenuStore } from '../menu/menu';
import type { ConnectionView } from '../../types/generated/ConnectionView';
import { useUiStore } from '../../stores/ui';
import { buildConnectionTree } from './tree';
import type { GroupNode } from './tree';

type MenuTarget =
  | { readonly kind: 'conn'; readonly row: ConnectionView }
  | { readonly kind: 'group'; readonly groupId: string }
  | { readonly kind: 'root' };

export function ConnectionsPanel(): JSX.Element {
  const groups = useConnectionsStore((state) => state.groups);
  const rows = useConnectionsStore((state) => state.rows);
  const all = useConnectionsStore((state) => state.all);
  const query = useConnectionsStore((state) => state.query);
  const loading = useConnectionsStore((state) => state.loading);
  const error = useConnectionsStore((state) => state.error);
  const ensureLoaded = useConnectionsStore((state) => state.ensureLoaded);
  const refresh = useConnectionsStore((state) => state.refresh);
  const search = useConnectionsStore((state) => state.search);

  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const openEditor = useUiStore((state) => state.openConnectionEditor);
  const openGroupDialog = useUiStore((state) => state.openGroupDialog);
  const openContextMenu = useMenuStore((state) => state.openMenu);

  const searching = query.trim() !== '';
  const tree = useMemo(() => buildConnectionTree(groups, rows), [groups, rows]);

  useEffect(() => {
    void ensureLoaded();
    let cancelled = false;
    let dispose: (() => void) | null = null;
    listen('conn:changed', () => {
      void refresh();
    })
      .then((unlisten) => {
        if (cancelled) {
          unlisten();
          return;
        }
        dispose = unlisten;
      })
      .catch((cause: unknown) => {
        // 订阅失败只影响实时刷新，提示一次即可；列表仍可手动刷新
        useToastStore.getState().push(describeError(cause, t));
      });
    return () => {
      cancelled = true;
      if (dispose !== null) {
        dispose();
      }
    };
  }, [ensureLoaded, refresh]);

  const toggle = (id: string): void => {
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const showMenu = (event: MouseEvent, target: MenuTarget): void => {
    event.preventDefault();
    event.stopPropagation();
    if (target.kind === 'conn') {
      const model = buildConnectionContextModel();
      openContextMenu(event.clientX, event.clientY, contextMenuEntries(model), {
        connectionId: target.row.id,
      });
      return;
    }
    const model = buildGroupContextModel({ hasGroup: target.kind === 'group' });
    const context = target.kind === 'group' ? { groupId: target.groupId } : {};
    openContextMenu(event.clientX, event.clientY, contextMenuEntries(model), context);
  };

  const renderConnection = (row: ConnectionView, depth: number): JSX.Element => (
    <button
      key={row.id}
      type="button"
      className={selected === row.id ? 'conn-row active' : 'conn-row'}
      style={{ paddingLeft: `calc(var(--sp-2) + ${depth} * var(--sp-4))` }}
      title={`${row.user}@${row.host}:${row.port}`}
      onClick={() => {
        setSelected(row.id);
      }}
      onDoubleClick={() => {
        useLayoutStore.getState().openTab(row.id, row.name);
      }}
      onContextMenu={(event) => {
        showMenu(event, { kind: 'conn', row });
      }}
    >
      <span
        className="conn-dot"
        style={{ background: row.color ?? 'var(--fg-3)' }}
      />
      <span className="conn-name">{row.name}</span>
      <span className="conn-host">{row.host}</span>
    </button>
  );

  const renderGroup = (node: GroupNode, depth: number): JSX.Element | null => {
    if (searching && node.total === 0) {
      return null;
    }
    const closed = !searching && collapsed.has(node.group.id);
    return (
      <div key={node.group.id}>
        <div
          className="tree-group"
          style={{ paddingLeft: `calc(var(--sp-2) + ${depth} * var(--sp-4))` }}
          onClick={() => {
            toggle(node.group.id);
          }}
          onContextMenu={(event) => {
            showMenu(event, { kind: 'group', groupId: node.group.id });
          }}
        >
          <span className={closed ? 'caret closed' : 'caret'}>▾</span>
          <span className="gname">{node.group.name}</span>
          <span className="gcount">{node.total}</span>
        </div>
        {closed ? null : (
          <div>
            {node.children.map((child) => renderGroup(child, depth + 1))}
            {node.connections.map((row) => renderConnection(row, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  const isEmpty = !loading && groups.length === 0 && all.length === 0;

  return (
    <div className="view-connections">
      <header className="view-head">
        <span className="view-title">{t('connections.title')}</span>
        <span className="view-count">{all.length}</span>
        <div className="view-actions">
          <button
            type="button"
            className="icon-btn"
            title={t('connections.new')}
            onClick={() => {
              openEditor({ kind: 'new', groupId: null });
            }}
          >
            ＋
          </button>
        </div>
      </header>

      <div className="view-search">
        <input
          value={query}
          placeholder={t('connections.search')}
          spellCheck={false}
          onChange={(event) => {
            search(event.target.value);
          }}
        />
      </div>

      <div
        className="tree"
        onContextMenu={(event) => {
          showMenu(event, { kind: 'root' });
        }}
      >
        {loading && all.length === 0 ? (
          <p className="empty-hint">{t('connections.loading')}</p>
        ) : null}

        {isEmpty ? (
          <div className="tree-empty">
            <p className="tree-empty-title">{t('connections.empty')}</p>
            <p className="field-hint">{t('connections.emptyHint')}</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                openEditor({ kind: 'new', groupId: null });
              }}
            >
              {t('connections.new')}
            </button>
          </div>
        ) : null}

        {tree.roots.map((node) => renderGroup(node, 0))}
        {tree.loose.map((row) => renderConnection(row, 0))}

        {searching && rows.length === 0 && !isEmpty ? (
          <p className="empty-hint">{t('connections.noMatch')}</p>
        ) : null}

        {!isEmpty ? (
          <button
            type="button"
            className="tree-new"
            onClick={() => {
              openGroupDialog({ mode: 'create', parentId: null });
            }}
          >
            ＋ {t('connections.newGroup')}
          </button>
        ) : null}
      </div>

      {error !== null ? <p className="view-error">{error}</p> : null}

      <footer className="view-foot">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            openEditor({ kind: 'new', groupId: null });
          }}
        >
          {t('connections.new')}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            openGroupDialog({ mode: 'create', parentId: null });
          }}
        >
          {t('connections.newGroup')}
        </button>
      </footer>
    </div>
  );
}
