// 传输视图：活动与历史两段；上传下载随 S8 的 SFTP 切片接入。
// Ref: TASK-0024 / FR-035、FR-049、DD-0001 4.3.5「各视图的交互要点」
//
// 本单元只落地两段结构与空态；队列、进度、取消与续传在 PU-023、PU-024。

import type { JSX } from 'react';

import { t } from '../../../locales';

/**
 * 渲染传输视图：活动与历史两段，队列内容随 S8 接入。
 *
 * @returns 传输视图节点
 */
export function TransfersView(): JSX.Element {
  return (
    <div className="view-transfers">
      <header className="view-head">
        <span className="view-title">{t('action.view.show-transfers')}</span>
      </header>
      <section className="xfer-section">
        <p className="xfer-title">{t('transfers.active')}</p>
        <p className="xfer-empty">{t('transfers.empty')}</p>
      </section>
      <section className="xfer-section">
        <p className="xfer-title">{t('transfers.history')}</p>
        <p className="xfer-empty">{t('transfers.empty')}</p>
      </section>
      <p className="empty-hint xfer-hint">{t('transfers.pending')}</p>
    </div>
  );
}
