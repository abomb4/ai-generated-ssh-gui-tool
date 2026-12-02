// 发送记录视图：每次发送一条，含时间、范围、命令首行与结果标记，可按范围筛选。
// Ref: TASK-0024 / FR-024、DD-0001 4.3.5「各视图的交互要点」
// Ref: TASK-0027 / FR-024、API-019、TP-057、TP-060
//
// 数据来自 `useSendLogStore`；写入方是命令发送栏与快捷命令栏，本视图只读。
// 筛选值属视图内部状态，只按运行期记忆，重启回到「全部」。

import { useState } from 'react';
import type { JSX } from 'react';

import { t } from '../../../locales';
import { useSendLogStore } from '../../../stores/sendlog';
import { filterRecords } from '../../send';
import type { SendLogFilter } from '../../send';
import { commandFirstLine, formatClock } from './models';

/** 筛选下拉的三个取值；`any` 表示不筛选。 */
const FILTERS: ReadonlyArray<{ readonly value: SendLogFilter; readonly key: string }> = [
  { value: 'any', key: 'sendlog.filter.any' },
  { value: 'current', key: 'sendlog.scope.current' },
  { value: 'all', key: 'sendlog.scope.all' },
];

/**
 * 渲染发送记录视图：时间、范围、命令首行与结果标记。
 *
 * @returns 发送记录节点；无记录或筛选无命中时显示空态
 */
export function SendLogView(): JSX.Element {
  const records = useSendLogStore((state) => state.records);
  const clear = useSendLogStore((state) => state.clear);
  const [filter, setFilter] = useState<SendLogFilter>('any');
  const rows = filterRecords(records, filter);

  return (
    <div className="view-sendlog">
      <header className="view-head">
        <span className="view-title">{t('action.view.show-sendlog')}</span>
        <span className="view-count">{rows.length}</span>
        <span className="view-actions">
          <select
            className="sendlog-filter"
            aria-label={t('sendlog.filter.label')}
            value={filter}
            onChange={(event) => setFilter(event.target.value as SendLogFilter)}
          >
            {FILTERS.map((option) => (
              <option key={option.key} value={option.value}>
                {t(option.key)}
              </option>
            ))}
          </select>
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
      {rows.length === 0 ? (
        <div className="list-empty">
          <p>{t(records.length === 0 ? 'sendlog.empty' : 'sendlog.emptyFilter')}</p>
          <p className="empty-hint">{t('sendlog.emptyHint')}</p>
        </div>
      ) : (
        <ul className="send-log">
          {rows.map((record) => (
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
                {record.suspects.length === 0 ? null : (
                  <span className="sl-suspect" title={record.suspects.join('、')}>
                    {t('sendlog.suspect').replace('{count}', String(record.suspects.length))}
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
