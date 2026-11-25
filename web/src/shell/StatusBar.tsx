// 状态栏：十一个固定字段，读 `app_info`、内存快照与运行期状态。
// Ref: TASK-0004 / DD-0001 4.3.5「状态栏」；TASK-0014 / FR-059、FR-060

import type { JSX } from 'react';

import { t } from '../locales';
import { useMemStore } from '../stores/mem';
import type { AppInfo } from '../types/generated/AppInfo';
import { statusFields } from './status';

interface StatusBarProps {
  readonly info: AppInfo | null;
}

export function StatusBar({ info }: StatusBarProps): JSX.Element {
  const mem = useMemStore((state) => state.latest);
  const lastOk = useMemStore((state) => state.lastOk);
  const failStreak = useMemStore((state) => state.failStreak);
  const fields = statusFields({ info, mem, lastOk, failStreak }, t);

  return (
    <footer className="statusbar">
      {fields.map((field) => (
        <span
          className={field.stale === true ? 'status-item status-item--stale' : 'status-item'}
          key={field.key}
          title={field.title}
        >
          <span>{t(`status.${field.key}`)}</span>
          <span className="status-value">{field.value}</span>
        </span>
      ))}
    </footer>
  );
}
