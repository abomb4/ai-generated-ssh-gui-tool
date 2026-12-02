// 发送记录视图：每次发送一条，含时间、范围、命令首行与结果标记。
// Ref: TASK-0024 / FR-024、DD-0001 4.3.5「各视图的交互要点」
//
// 数据来自 `useSendLogStore`；写入方是 PU-020 的命令发送栏，本视图只读。

import type { JSX } from 'react';

import { t } from '../../../locales';
import { useSendLogStore } from '../../../stores/sendlog';
import { commandFirstLine, formatClock } from './models';

/**
 * 渲染发送记录视图：时间、范围、命令首行与结果标记。
 *
 * @returns 发送记录节点；无记录时显示空态
 */
export function SendLogView(): JSX.Element {
  const records = useSendLogStore((state) => state.records);
  const clear = useSendLogStore((state) => state.clear);

  return (
    <div className="view-sendlog">
      <header className="view-head">
        <span className="view-title">{t('action.view.show-sendlog')}</span>
        <span className="view-count">{records.length}</span>
        <span className="view-actions">
          <button
            type="button"
            className="icon-btn"
            title={t('sendlog.clear')}
            disabled={records.length === 0}
            onClick={clear}
          >
            ⌫
          </button>
        </span>
      </header>
      {records.length === 0 ? (
        <div className="list-empty">
          <p>{t('sendlog.empty')}</p>
          <p className="empty-hint">{t('sendlog.emptyHint')}</p>
        </div>
      ) : (
        <ul className="send-log">
          {records.map((record) => (
            <li key={record.id} className="sl-row">
              <span className="sl-time">{formatClock(record.time)}</span>
              <span className="sl-scope">
                {t(record.scope === 'all' ? 'sendlog.scope.all' : 'sendlog.scope.current')}
              </span>
              <span className="sl-command" title={record.command}>
                {commandFirstLine(record.command)}
              </span>
              <span className="sl-result">
                <span className="sl-ok">
                  {t('sendlog.delivered').replace('{count}', String(record.delivered))}
                </span>
                {record.failures.length === 0 ? null : (
                  <span className="sl-err">
                    {t('sendlog.failed').replace('{count}', String(record.failures.length))}
                  </span>
                )}
              </span>
              {record.failures.length === 0 ? null : (
                <ul className="sl-failures">
                  {record.failures.map((failure) => (
                    <li key={failure.session + failure.reason}>
                      {failure.session}：{failure.reason}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
