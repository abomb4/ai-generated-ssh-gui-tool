// 连接库对话框：连接编辑器与分组命名，挂在壳层而不是面板视图内。
// Ref: TASK-0005 / DD-0001 4.3.6「连接编辑器」；TASK-0018 / FR-038
// Ref: TASK-0023 / FR-035（视图切换或面板隐藏时对话框不能随之卸载）
//
// 对话框目标由 `ui` 切片持有；放在壳层可避免「切走连接清单页签后对话框被隐藏但仍在 DOM 里」。

import type { JSX } from 'react';

import { describeError } from '../../ipc/errors';
import { groupCreate, groupRename } from '../../ipc/gateway';
import { t } from '../../locales';
import { useConnectionsStore } from '../../stores/connections';
import { useToastStore } from '../../stores/toasts';
import { useUiStore } from '../../stores/ui';
import { ConnectionEditor } from './ConnectionEditor';
import { GroupNameDialog } from './GroupNameDialog';

export function ConnectionsDialogs(): JSX.Element {
  const groups = useConnectionsStore((state) => state.groups);
  const refresh = useConnectionsStore((state) => state.refresh);
  const pushToast = useToastStore((state) => state.push);
  const editor = useUiStore((state) => state.connectionEditor);
  const groupDialog = useUiStore((state) => state.groupDialog);
  const closeEditor = useUiStore((state) => state.closeConnectionEditor);
  const closeGroupDialog = useUiStore((state) => state.closeGroupDialog);

  const submitGroupName = async (name: string): Promise<void> => {
    if (groupDialog === null) {
      return;
    }
    if (groupDialog.mode === 'create') {
      await groupCreate(groupDialog.parentId, name, null);
      await refresh();
      pushToast(t('toast.groupCreated'));
    } else {
      await groupRename(groupDialog.group.id, name);
      await refresh();
      pushToast(t('toast.saved'));
    }
    closeGroupDialog();
  };

  return (
    <>
      {editor !== null ? (
        <ConnectionEditor
          target={editor}
          groups={groups}
          onClose={() => {
            closeEditor();
          }}
          onSaved={(message) => {
            closeEditor();
            void refresh()
              .then(() => {
                pushToast(message);
              })
              .catch((cause: unknown) => {
                pushToast(describeError(cause, t));
              });
          }}
        />
      ) : null}

      {groupDialog !== null ? (
        <GroupNameDialog
          title={
            groupDialog.mode === 'create' ? t('dialog.group.new') : t('dialog.group.rename')
          }
          initial={groupDialog.mode === 'rename' ? groupDialog.group.name : ''}
          onCancel={() => {
            closeGroupDialog();
          }}
          onSubmit={submitGroupName}
        />
      ) : null}
    </>
  );
}
