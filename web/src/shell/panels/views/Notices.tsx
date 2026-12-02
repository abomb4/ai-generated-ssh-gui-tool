// 通知视图：应用级提示历史，按时间倒序，可清空。
// Ref: TASK-0024 / FR-035、DD-0001 4.3.5「各视图的交互要点」
//
// 历史由 `useToastStore` 在每次提示时同时写入；清空只清历史，不影响浮层。

import type { JSX } from 'react';

import { t } from '../../../locales';
import { useToastStore } from '../../../stores/toasts';
import { formatClock } from './models';

/**
 * 渲染通知视图：应用级提示历史，最新在前，可清空。
 *
 * @returns 通知视图节点；无历史时显示空态
 */
export function NoticesView(): JSX.Element {
  const notices = useToastStore((state) => state.notices);
  const clearNotices = useToastStore((state) => state.clearNotices);

  return (
    <div className="view-notices">
      <header className="view-head">
        <span className="view-title">{t('action.view.show-notices')}</span>
        <span className="view-count">{notices.length}</span>
        <span className="view-actions">
          <button
            type="button"
            className="icon-btn"
            title={t('notices.clear')}
            disabled={notices.length === 0}
            onClick={clearNotices}
          >
            ⌫
          </button>
        </span>
      </header>
      {notices.length === 0 ? (
        <div className="list-empty">
          <p>{t('notices.empty')}</p>
          <p className="empty-hint">{t('notices.emptyHint')}</p>
        </div>
      ) : (
        <ul className="log-list">
          {notices.map((notice) => (
            <li key={notice.id} className="log-row">
              <span className="log-time">{formatClock(notice.time)}</span>
              <span className="log-text">{notice.text}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
