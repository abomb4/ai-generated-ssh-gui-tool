//! 进程内存采样：宿主进程与归属本应用的 WebView 进程。
//!
//! Ref: TASK-0014 / FR-059、FR-060、NFR-031、DD-0001 4.2.4、API-116
//!
//! 采样器每 5 秒推送一帧 `app:mem`，全部窗口最小化或隐藏时暂停；恢复可见时
//! 由窗口事件触发一次立即采样。指标按平台取最接近「私有工作集」的口径，
//! 平台之间不可直接比较（ARCH-0001 7.8、ADR-019）。

#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(windows)]
mod windows;

use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, WindowEvent};
use tokio::sync::Notify;
use ts_rs::TS;

/// 事件名，见 DD-0001 5.2 API-116。
pub const MEMORY_EVENT: &str = "app:mem";

/// 采样周期；固定值，不读配置。
const SAMPLE_INTERVAL: Duration = Duration::from_secs(5);

/// 一帧内存快照的状态。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum MemoryStatus {
    /// 本帧所有需要的进程都读取成功。
    Ok,
    /// 至少一个进程或归属枚举失败；字节数只含成功读取的部分。
    Failed,
    /// 当前平台首版未实现统计。
    Unsupported,
}

/// 推送给状态栏的内存快照。字段与 DD-0001 的 `MemorySnapshot` 一致。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
pub struct MemorySnapshot {
    /// 本帧状态。
    pub status: MemoryStatus,
    /// 当前平台是否提供真实统计。
    pub platform_supported: bool,
    /// 宿主进程的私有工作集字节数。
    #[ts(type = "number")]
    pub self_bytes: u64,
    /// 归属本应用的 WebView 进程私有工作集之和。
    #[ts(type = "number")]
    pub webview_bytes: u64,
    /// 宿主与 WebView 之和。
    #[ts(type = "number")]
    pub total_bytes: u64,
    /// 成功读取的 WebView 进程数，不含宿主。
    pub process_count: u32,
    /// 采样时间，Unix 毫秒。
    #[ts(type = "number")]
    pub sampled_at_ms: u64,
}

impl MemorySnapshot {
    /// 由分项构造一帧，并计算合计。
    #[must_use]
    pub fn from_parts(
        status: MemoryStatus,
        self_bytes: u64,
        webview_bytes: u64,
        process_count: u32,
    ) -> Self {
        Self {
            status,
            platform_supported: platform_supported(),
            self_bytes,
            webview_bytes,
            total_bytes: self_bytes.saturating_add(webview_bytes),
            process_count,
            sampled_at_ms: now_ms(),
        }
    }

    /// 平台未实现时的固定快照。
    #[must_use]
    pub fn unsupported() -> Self {
        Self {
            status: MemoryStatus::Unsupported,
            platform_supported: false,
            self_bytes: 0,
            webview_bytes: 0,
            total_bytes: 0,
            process_count: 0,
            sampled_at_ms: now_ms(),
        }
    }

    /// 采样任务自身失败时的占位快照；宿主内存仍取当前进程值。
    #[must_use]
    pub fn failed() -> Self {
        let self_bytes = current_process_bytes().unwrap_or_default();
        Self::from_parts(MemoryStatus::Failed, self_bytes, 0, 0)
    }
}

/// 当前平台是否实现真实统计；首版只有 Windows。
#[must_use]
pub const fn platform_supported() -> bool {
    cfg!(windows)
}

/// 取一帧快照。非 Windows 返回 `Unsupported`，不发起进程枚举。
#[must_use]
pub fn snapshot(app: &AppHandle) -> MemorySnapshot {
    #[cfg(windows)]
    {
        windows::snapshot(app)
    }
    #[cfg(target_os = "linux")]
    {
        let _ = app;
        linux::snapshot()
    }
    #[cfg(target_os = "macos")]
    {
        let _ = app;
        macos::snapshot()
    }
    #[cfg(not(any(windows, target_os = "linux", target_os = "macos")))]
    {
        let _ = app;
        MemorySnapshot::unsupported()
    }
}

/// 启动采样器；每个进程只调用一次。
///
/// 非 Windows 平台推送一帧 `Unsupported` 后不再启动定时器。
pub fn start(app: AppHandle) {
    if !platform_supported() {
        // 首帧可能在界面订阅前发出；周期重发保证晚加载的窗口也能拿到状态。
        emit(&app, MemorySnapshot::unsupported());
        tauri::async_runtime::spawn(async move {
            let mut interval = tokio::time::interval(SAMPLE_INTERVAL);
            interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
            loop {
                interval.tick().await;
                if any_window_visible(&app) {
                    emit(&app, MemorySnapshot::unsupported());
                }
            }
        });
        return;
    }

    let notify = Arc::new(Notify::new());
    register_window_events(&app, Arc::clone(&notify));

    tauri::async_runtime::spawn(async move {
        let mut interval = tokio::time::interval(SAMPLE_INTERVAL);
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        let mut first = true;
        loop {
            tokio::select! {
                _ = interval.tick() => {}
                () = notify.notified() => {}
            }
            // 首帧在窗口显示前发出，之后只在至少一个窗口可见时继续采样。
            if !first && !any_window_visible(&app) {
                continue;
            }
            first = false;
            let sample_app = app.clone();
            let snapshot =
                tauri::async_runtime::spawn_blocking(move || snapshot(&sample_app)).await;
            match snapshot {
                Ok(snapshot) => emit(&app, snapshot),
                Err(error) => {
                    tracing::warn!(%error, "内存采样任务异常结束");
                    emit(&app, MemorySnapshot::failed());
                }
            }
        }
    });
}

/// 当前进程的私有工作集；只用于采样任务失败时的兜底。
#[cfg(windows)]
fn current_process_bytes() -> Option<u64> {
    windows::private_working_set(std::process::id()).ok()
}

/// 非 Windows 没有私有工作集口径，兜底值留空。
#[cfg(not(windows))]
fn current_process_bytes() -> Option<u64> {
    None
}

fn register_window_events(app: &AppHandle, notify: Arc<Notify>) {
    for window in app.webview_windows().into_values() {
        let notify = Arc::clone(&notify);
        window.on_window_event(move |event| {
            // 最小化恢复在 Windows 上以 Resized 到达；Focused 覆盖从其它窗口切回。
            if matches!(event, WindowEvent::Resized(_) | WindowEvent::Focused(true)) {
                notify.notify_one();
            }
        });
    }
}

fn any_window_visible(app: &AppHandle) -> bool {
    app.webview_windows().values().any(|window| {
        // 查询失败时按可见处理，宁可多采一次也不静默停更。
        let visible = window.is_visible().unwrap_or(true);
        let minimized = window.is_minimized().unwrap_or(false);
        visible && !minimized
    })
}

fn emit(app: &AppHandle, snapshot: MemorySnapshot) {
    if let Err(error) = app.emit(MEMORY_EVENT, snapshot) {
        tracing::warn!(%error, "发送 app:mem 失败");
    }
}

pub(super) fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn should_sum_parts_when_snapshot_is_built() {
        let snapshot = MemorySnapshot::from_parts(MemoryStatus::Ok, 41, 210, 3);

        assert_eq!(snapshot.total_bytes, 251);
        assert_eq!(snapshot.process_count, 3);
        assert_eq!(snapshot.status, MemoryStatus::Ok);
    }

    #[test]
    fn should_report_unsupported_without_bytes_when_platform_is_not_supported() {
        let snapshot = MemorySnapshot::unsupported();

        assert_eq!(snapshot.status, MemoryStatus::Unsupported);
        assert!(!snapshot.platform_supported);
        assert_eq!(snapshot.total_bytes, 0);
        assert_eq!(snapshot.process_count, 0);
    }

    #[cfg(windows)]
    #[test]
    fn should_read_private_working_set_of_current_process() {
        let bytes =
            windows::private_working_set(std::process::id()).expect("读取当前进程私有工作集应成功");

        assert!(bytes > 0);
    }
}
