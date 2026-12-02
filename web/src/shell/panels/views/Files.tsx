// 文件视图：跟随聚焦会话；SFTP 浏览随 S8 的文件传输切片接入。
// Ref: TASK-0024 / FR-035、FR-048、DD-0001 4.3.5「各视图的交互要点」
//
// 本单元只落地「跟随哪个会话」与空态；列目录、上传下载与权限操作在 PU-023、PU-024。

import type { JSX } from 'react';

import { t } from '../../../locales';
import { useLayoutStore } from '../../../stores/layout';
import { useSessionsStore } from '../../../stores/sessions';
import { focusTabKey } from './models';

/**
 * 渲染文件视图：显示跟随的聚焦会话，SFTP 内容随 S8 接入。
 *
 * @returns 文件视图节点；无聚焦会话时显示空态
 */
export function FilesView(): JSX.Element {
  const tabs = useSessionsStore((state) => state.tabs);
  const root = useLayoutStore((state) => state.root);
  const focusGroupId = useLayoutStore((state) => state.focusGroupId);
  const tabKey = focusTabKey(root, focusGroupId);
  const tab = tabs.find((item) => item.key === tabKey) ?? null;

  return (
    <div className="view-files">
      <header className="view-head">
        <span className="view-title">{t('action.view.show-files')}</span>
      </header>
      {tab === null ? (
        <div className="list-empty">
          <p>{t('files.noSession')}</p>
          <p className="empty-hint">{t('files.noSessionHint')}</p>
        </div>
      ) : (
        <div className="view-note">
          <p className="view-note-title">
            {t('files.following')}
            <span className="view-note-value">{tab.title}</span>
          </p>
          <p className="empty-hint">{t('files.pending')}</p>
        </div>
      )}
    </div>
  );
}
