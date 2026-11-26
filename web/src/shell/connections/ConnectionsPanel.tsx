// 连接清单视图：分组树、搜索、右键菜单与新建入口。
// Ref: TASK-0005 / DD-0001 4.3.5「连接清单」、5.1 API-007/API-050 至 API-053；TASK-0018 / FR-038
//
// 单击选中、双击打开会话；右键菜单由动作注册表生成，编辑器与对话框目标放在 `ui` 切片。

import { useEffect, useMemo, useState } from 'react';
import type { JSX, MouseEvent } from 'react';
import { listen } from '@tauri-apps/api/event';

import { buildConnectionContextModel, contextMenuEntries } from '../../actions/context';
import { groupCreate, groupRename } from '../../ipc/gateway';
import { t } from '../../locales';
import { useConnectionsStore } from '../../stores/connections';
import { useLayoutStore } from '../../stores/layout';
import { useMenuStore } from '../menu/menu';
import { useToastStore } from '../../stores/toasts';
import type { ConnectionView } from '../../types/generated/ConnectionView';
import { useUiStore } from '../../stores/ui';
import { ConnectionEditor } from './ConnectionEditor';
import { GroupNameDialog } from './GroupNameDialog';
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
  const load = useConnectionsStore((state) => state.load);
  const refresh = useConnectionsStore((state) => state.refresh);
  const search = useConnectionsStore((state) => state.search);
  const pushToast = useToastStore((state) => state.push);

  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const editor = useUiStore((state) => state.connectionEditor);
  const groupDialog = useUiStore((state) => state.groupDialog);
  const openEditor = useUiStore((state) => state.openConnectionEditor);
  const closeEditor = useUiStore((state) => state.closeConnectionEditor);
  const openGroupDialog = useUiStore((state) => state.openGroupDialog);
  const closeGroupDialog = useUiStore((state) => state.closeGroupDialog);
  const openContextMenu = useMenuStore((state) => state.openMenu);

  const searching = query.trim() !== '';
  const tree = useMemo(() => buildConnectionTree(groups, rows), [groups, rows]);

  useEffect(() => {
    void load();
    const unlisten = listen('conn:changed', () => {
      void refresh();
    });
    return () => {
      void unlisten.then((dispose) => {
        dispose();
      });
    };
  }, [load, refresh]);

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

  const afterMutation = async (message: string): Promise<void> => {
    await refresh();
    pushToast(message);
  };

  const submitGroupName = async (name: string): Promise<void> => {
    if (groupDialog === null) {
      return;
    }
    if (groupDialog.mode === 'create') {
      await groupCreate(groupDialog.parentId, name, null);
      await afterMutation(t('toast.groupCreated'));
    } else {
      await groupRename(groupDialog.group.id, name);
      await afterMutation(t('toast.saved'));
    }
    closeGroupDialog();
  };

  const showMenu = (event: MouseEvent, target: MenuTarget): void => {
    event.preventDefault();
    event.stopPropagation();
    if (target.kind === 'conn') {
      const model = buildConnectionContextModel('connection');
      openContextMenu(event.clientX, event.clientY, contextMenuEntries(model), {
        connectionId: target.row.id,
      });
      return;
    }
    const kind = target.kind === 'group' ? 'group' : 'root';
    const model = buildConnectionContextModel(kind);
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
    <section
      className="side-panel"
      onContextMenu={(event) => {
        showMenu(event, { kind: 'root' });
      }}
    >
      <header className="panel-head">
        <span className="panel-title">{t('connections.title')}</span>
        <span className="panel-count">{all.length}</span>
        <div className="panel-actions">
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

      <div className="panel-search">
        <input
          value={query}
          placeholder={t('connections.search')}
          spellCheck={false}
          onChange={(event) => {
            search(event.target.value);
          }}
        />
      </div>

      <div className="tree">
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

      {error !== null ? <p className="panel-error">{error}</p> : null}

      <footer className="panel-foot">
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

      {editor !== null ? (
        <ConnectionEditor
          target={editor}
          groups={groups}
          onClose={() => {
            closeEditor();
          }}
          onSaved={(message) => {
            const created = editor.kind === 'new';
            closeEditor();
            void refresh().then(() => {
              pushToast(message);
            });
            if (created) {
              setSelected(null);
            }
          }}
        />
      ) : null}

      {groupDialog !== null ? (
        <GroupNameDialog
          title={
            groupDialog.mode === 'create'
              ? t('dialog.group.new')
              : t('dialog.group.rename')
          }
          initial={groupDialog.mode === 'rename' ? groupDialog.group.name : ''}
          onCancel={() => {
            closeGroupDialog();
          }}
          onSubmit={submitGroupName}
        />
      ) : null}
    </section>
  );
}
