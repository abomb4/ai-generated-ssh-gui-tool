// 关闭窗口确认：仍有打开的标签时先弹确认，确认后再销毁窗口。
// Ref: TASK-0007 / FR-016、DD-0001 4.3.6「编辑器与对话框」
//
// 标题栏关闭、Alt+F4 与任务栏关闭都会走 `onCloseRequested`，因此统一在这里拦截。
// 首版恒为「有标签就确认」；`win.confirm_on_close` 偏好接入随 S9 落地。

import { useEffect, useRef, useState } from 'react';
import type { JSX } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';

import { t } from '../locales';
import { useSessionsStore } from '../stores/sessions';
import { shouldConfirmWindowClose } from './close-guard';
import { ConfirmDialog } from './ui/ConfirmDialog';

export function WindowCloseGuard(): JSX.Element | null {
  const [pending, setPending] = useState(false);
  const allowCloseRef = useRef(false);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    const appWindow = getCurrentWindow();
    void appWindow
      .onCloseRequested((event) => {
        if (allowCloseRef.current) {
          return;
        }
        const openTabs = useSessionsStore.getState().tabs.length;
        if (!shouldConfirmWindowClose(openTabs)) {
          return;
        }
        event.preventDefault();
        setPending(true);
      })
      .then((dispose) => {
        if (disposed) {
          dispose();
          return;
        }
        unlisten = dispose;
      })
      .catch((error: unknown) => {
        console.warn('[window] 关闭确认注册失败', error);
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  if (!pending) {
    return null;
  }

  return (
    <ConfirmDialog
      title={t('window.close.title')}
      message={t('window.close.confirm')}
      confirmText={t('window.close.confirmAction')}
      onCancel={() => {
        setPending(false);
      }}
      onConfirm={async () => {
        allowCloseRef.current = true;
        await getCurrentWindow().destroy();
      }}
    />
  );
}
