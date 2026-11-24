// 连接清单视图：分组树、搜索、右键菜单与新建入口。
// Ref: TASK-0005 / DD-0001 4.3.5「连接清单」、5.1 API-007/API-050 至 API-053
//
// 单击选中、双击编辑；发起会话属 S3，本切片不接。

import { useEffect, useMemo, useState } from 'react';
import type { JSX, MouseEvent } from 'react';
import { listen } from '@tauri-apps/api/event';

import { describeError } from '../../ipc/errors';
import {
  connDelete,
  connDuplicate,
  groupCreate,
  groupDelete,
  groupRename,
} from '../../ipc/gateway';
import { t } from '../../locales';
import { useConnectionsStore } from '../../stores/connections';
import { useSessionsStore } from '../../stores/sessions';
import { useToastStore } from '../../stores/toasts';
import type { ConnectionView } from '../../types/generated/ConnectionView';
import type { Group } from '../../types/generated/Group';
import { ConfirmDialog } from './ConfirmDialog';
import { ConnectionEditor } from './ConnectionEditor';
import type { EditorTarget } from './ConnectionEditor';
import { GroupNameDialog } from './GroupNameDialog';
import { buildConnectionTree } from './tree';
import type { GroupNode } from './tree';

type MenuTarget =
  | { readonly kind: 'conn'; readonly row: ConnectionView }
  | { readonly kind: 'group'; readonly group: Group }
  | { readonly kind: 'root' };

interface MenuState {
  readonly x: number;
  readonly y: number;
  readonly target: MenuTarget;
}

type GroupDialogState =
  | { readonly mode: 'create'; readonly parentId: string | null }
  | { readonly mode: 'rename'; readonly group: Group };

interface Confirmation {
  readonly title: string;
  readonly message: string;
  readonly confirmText: string;
  readonly action: () => Promise<void>;
}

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
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [groupDialog, setGroupDialog] = useState<GroupDialogState | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);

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

  useEffect(() => {
    if (menu === null) {
      return;
    }
    const close = (): void => {
      setMenu(null);
    };
    document.addEventListener('mousedown', close);
    return () => {
      document.removeEventListener('mousedown', close);
    };
  }, [menu]);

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

  const openMenu = (event: MouseEvent, target: MenuTarget): void => {
    event.preventDefault();
    event.stopPropagation();
    setMenu({ x: event.clientX, y: event.clientY, target });
  };

  const afterMutation = async (message: string): Promise<void> => {
    await refresh();
    pushToast(message);
  };

  const duplicate = async (row: ConnectionView): Promise<void> => {
    try {
      await connDuplicate(row.id);
      await afterMutation(t('toast.duplicated'));
    } catch (cause: unknown) {
      pushToast(describeError(cause, t));
    }
  };

  const removeConnection = (row: ConnectionView): void => {
    setConfirmation({
      title: t('dialog.delete.title'),
      message: `${row.name}：${t('dialog.delete.message')}`,
      confirmText: t('common.delete'),
      action: async () => {
        await connDelete(row.id, true);
        await afterMutation(t('toast.deleted'));
      },
    });
  };

  const removeGroup = (group: Group): void => {
    setConfirmation({
      title: t('dialog.deleteGroup.title'),
      message: `${group.name}：${t('dialog.deleteGroup.message')}`,
      confirmText: t('common.delete'),
      action: async () => {
        await groupDelete(group.id);
        await afterMutation(t('toast.deleted'));
      },
    });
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
    setGroupDialog(null);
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
        useSessionsStore.getState().open(row.id, row.name);
      }}
      onContextMenu={(event) => {
        openMenu(event, { kind: 'conn', row });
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
            openMenu(event, { kind: 'group', group: node.group });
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

  const menuItems = (): JSX.Element[] => {
    if (menu === null) {
      return [];
    }
    const items: JSX.Element[] = [];
    if (menu.target.kind === 'conn') {
      const row = menu.target.row;
      items.push(
        <button
          key="edit"
          type="button"
          className="ctx-item"
          onClick={() => {
            setMenu(null);
            setEditor({ kind: 'edit', id: row.id });
          }}
        >
          {t('conn.menu.edit')}
        </button>,
        <button
          key="duplicate"
          type="button"
          className="ctx-item"
          onClick={() => {
            setMenu(null);
            void duplicate(row);
          }}
        >
          {t('conn.menu.duplicate')}
        </button>,
        <div key="sep" className="ctx-sep" />,
        <button
          key="delete"
          type="button"
          className="ctx-item danger"
          onClick={() => {
            setMenu(null);
            removeConnection(row);
          }}
        >
          {t('conn.menu.delete')}
        </button>,
      );
      return items;
    }

    const group = menu.target.kind === 'group' ? menu.target.group : null;
    items.push(
      <button
        key="new"
        type="button"
        className="ctx-item"
        onClick={() => {
          setMenu(null);
          setEditor({ kind: 'new', groupId: group?.id ?? null });
        }}
      >
        {t('menu.newConn')}
      </button>,
    );
    if (group !== null) {
      items.push(
        <button
          key="sub"
          type="button"
          className="ctx-item"
          onClick={() => {
            setMenu(null);
            setGroupDialog({ mode: 'create', parentId: group.id });
          }}
        >
          {t('group.menu.newSubgroup')}
        </button>,
        <button
          key="rename"
          type="button"
          className="ctx-item"
          onClick={() => {
            setMenu(null);
            setGroupDialog({ mode: 'rename', group });
          }}
        >
          {t('group.menu.rename')}
        </button>,
        <div key="sep" className="ctx-sep" />,
        <button
          key="delete"
          type="button"
          className="ctx-item danger"
          onClick={() => {
            setMenu(null);
            removeGroup(group);
          }}
        >
          {t('group.menu.delete')}
        </button>,
      );
    } else {
      items.push(
        <button
          key="new-group"
          type="button"
          className="ctx-item"
          onClick={() => {
            setMenu(null);
            setGroupDialog({ mode: 'create', parentId: null });
          }}
        >
          {t('menu.newGroup')}
        </button>,
      );
    }
    return items;
  };

  const isEmpty = !loading && groups.length === 0 && all.length === 0;

  return (
    <section
      className="side-panel"
      onContextMenu={(event) => {
        event.preventDefault();
        setMenu({ x: event.clientX, y: event.clientY, target: { kind: 'root' } });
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
              setEditor({ kind: 'new', groupId: null });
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
                setEditor({ kind: 'new', groupId: null });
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
              setGroupDialog({ mode: 'create', parentId: null });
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
            setEditor({ kind: 'new', groupId: null });
          }}
        >
          {t('connections.new')}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setGroupDialog({ mode: 'create', parentId: null });
          }}
        >
          {t('connections.newGroup')}
        </button>
      </footer>

      {menu !== null ? (
        <div
          className="ctx-menu"
          style={{ left: menu.x, top: menu.y }}
          onMouseDown={(event) => {
            event.stopPropagation();
          }}
        >
          {menuItems()}
        </div>
      ) : null}

      {editor !== null ? (
        <ConnectionEditor
          target={editor}
          groups={groups}
          onClose={() => {
            setEditor(null);
          }}
          onSaved={(message) => {
            const created = editor.kind === 'new';
            setEditor(null);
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
            setGroupDialog(null);
          }}
          onSubmit={submitGroupName}
        />
      ) : null}

      {confirmation !== null ? (
        <ConfirmDialog
          title={confirmation.title}
          message={confirmation.message}
          confirmText={confirmation.confirmText}
          onCancel={() => {
            setConfirmation(null);
          }}
          onConfirm={async () => {
            await confirmation.action();
            setConfirmation(null);
          }}
        />
      ) : null}
    </section>
  );
}
