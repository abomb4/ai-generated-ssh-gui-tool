// 状态栏：十个固定字段，读 `app_info` 与运行期状态。
// Ref: TASK-0004 / DD-0001 4.3.5「状态栏」

import type { JSX } from 'react';

import { t } from '../locales';
import type { AppInfo } from '../types/generated/AppInfo';
import { statusFields } from './status';

interface StatusBarProps {
  readonly info: AppInfo | null;
}

export function StatusBar({ info }: StatusBarProps): JSX.Element {
  const fields = statusFields({ info }, t);

  return (
    <footer className="statusbar">
      {fields.map((field) => (
        <span className="status-item" key={field.key}>
          <span>{t(`status.${field.key}`)}</span>
          <span className="status-value">{field.value}</span>
        </span>
      ))}
    </footer>
  );
}
