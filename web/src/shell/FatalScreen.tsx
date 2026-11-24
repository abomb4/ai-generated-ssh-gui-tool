// 启动失败画面：只在首次渲染拉快照失败时出现，纯展示、不放操作按钮。
// Ref: TASK-0004 / DD-0001 4.3.3「断线覆盖层」的同类口径——只说明原因与去处。

import type { JSX } from 'react';

import { describeError } from '../ipc/errors';
import { t } from '../locales';

interface FatalScreenProps {
  readonly error: unknown;
}

export function FatalScreen({ error }: FatalScreenProps): JSX.Element {
  return (
    <div className="fatal">
      <strong>{t('error.fatal.title')}</strong>
      <span className="fatal-detail">{describeError(error, t)}</span>
    </div>
  );
}
