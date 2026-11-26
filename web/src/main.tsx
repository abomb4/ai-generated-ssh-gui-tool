// 启动入口：先拿偏好快照并套用主题，再渲染首帧，最后显示窗口。
// Ref: TASK-0004 / DD-0001 4.2.1 启动顺序第 7 步（前端首帧完成后再显示窗口）

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { getCurrentWindow } from '@tauri-apps/api/window';

import { App } from './App';
import { FatalScreen } from './shell/FatalScreen';
import { installNativeChrome } from './shell/native-chrome';
import { markStartup } from './startup';
import { usePrefsStore } from './stores/prefs';
import { applyEffectivePrefs } from './styles/theme';

import './styles/tokens.css';
import './styles/base.css';
import './styles/shell.css';

markStartup('module_start');

const ROOT_ID = 'root';
/// 隐藏窗口可能不派发 requestAnimationFrame，用定时器兜底等待一帧
const FIRST_PAINT_TIMEOUT_MS = 120;

function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (): void => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    requestAnimationFrame(() => {
      requestAnimationFrame(finish);
    });
    setTimeout(finish, FIRST_PAINT_TIMEOUT_MS);
  });
}

async function revealWindow(): Promise<void> {
  try {
    await getCurrentWindow().show();
  } catch (error: unknown) {
    // 显示失败时由宿主在 3s 后兜底显示，这里只留痕
    console.error('显示窗口失败', error);
  }
}

async function bootstrap(): Promise<void> {
  const container = document.getElementById(ROOT_ID);
  if (container === null) {
    throw new Error(`找不到挂载点 #${ROOT_ID}`);
  }
  // 先关掉 WebView 的浏览器默认行为（右键菜单、Ctrl+滚轮、文件拖入导航），
  // 再渲染界面，避免首帧到安装完成之间露出网页行为
  installNativeChrome();

  const root = createRoot(container);

  try {
    const snapshot = await usePrefsStore.getState().load();
    markStartup('prefs_loaded');
    applyEffectivePrefs(snapshot.effective);
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    markStartup('render_called');
  } catch (error: unknown) {
    console.error('启动失败', error);
    markStartup('render_failed');
    root.render(
      <StrictMode>
        <FatalScreen error={error} />
      </StrictMode>,
    );
  }

  await nextPaint();
  markStartup('painted');
  await revealWindow();
}

bootstrap().catch((error: unknown) => {
  console.error('启动流程异常', error);
});
