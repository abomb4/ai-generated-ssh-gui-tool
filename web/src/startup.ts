// 启动打点：把前端关键点经 `startup:mark` 事件交给宿主，写进同一份启动日志。
// Ref: TASK-0015 / NFR-001、DD-0001 4.2.1「启动与退出」

import { emit } from '@tauri-apps/api/event';

/** 事件名，与 `crates/app/src/startup.rs` 的 `FRONTEND_MARK_EVENT` 一致。 */
const STARTUP_MARK_EVENT = 'startup:mark';

let shellReadySent = false;

/** 上报一条启动阶段；`dark` 只由 `shell_ready` 携带，宿主据此设置窗口背景。 */
export function markStartup(stage: string, dark?: boolean): void {
  const payload: { stage: string; js_ms: number; dark?: boolean } = {
    stage,
    js_ms: performance.now(),
  };
  if (dark !== undefined) {
    payload.dark = dark;
  }
  void emit(STARTUP_MARK_EVENT, payload).catch((error: unknown) => {
    console.error('启动打点失败', stage, error);
  });
}

/** 主体框架挂载后上报一次；StrictMode 重挂载或主题变化时重复调用直接忽略。 */
export function markShellReady(dark: boolean): void {
  if (shellReadySent) {
    return;
  }
  shellReadySent = true;
  markStartup('shell_ready', dark);
}
