// 启动打点：把前端关键点经 `startup:mark` 事件交给宿主，写进同一份启动日志。
// Ref: TASK-0015 / NFR-001、DD-0001 4.2.1「启动与退出」

import { emit } from '@tauri-apps/api/event';

/** 事件名，与 `crates/app/src/startup.rs` 的 `FRONTEND_MARK_EVENT` 一致。 */
const STARTUP_MARK_EVENT = 'startup:mark';

/** 上报一条启动阶段；观测失败只写控制台，不阻断启动。 */
export function markStartup(stage: string): void {
  void emit(STARTUP_MARK_EVENT, { stage, js_ms: performance.now() }).catch(
    (error: unknown) => {
      console.error('启动打点失败', stage, error);
    },
  );
}
