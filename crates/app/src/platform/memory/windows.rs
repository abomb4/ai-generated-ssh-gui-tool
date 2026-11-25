//! Windows 内存归属：WebView2 同用户数据目录的进程 + 私有工作集。
//!
//! Ref: TASK-0014 / FR-059、FR-060、DD-0001 4.2.4、ARCH-0001 7.8、ADR-019
//!
//! 归属判定只用 WebView2 的 `GetProcessInfos`：它按用户数据目录返回浏览器、
//! 渲染、GPU 与工具进程，因此不会把 Edge 或其它 Tauri 应用的 WebView2 进程
//! 算进来。指标用 `QueryWorkingSetEx` 累加非共享驻留页，与任务管理器「内存」
//! 列的私有工作集同口径。

use std::collections::BTreeSet;
use std::ffi::c_void;
use std::mem::size_of;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc;
use std::sync::OnceLock;
use std::time::Duration;

use tauri::{AppHandle, Manager};
use thiserror::Error;
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2Environment, ICoreWebView2Environment8,
};
use windows_core::Interface;
use windows_sys::Win32::Foundation::{
    CloseHandle, GetLastError, ERROR_BAD_LENGTH, ERROR_INSUFFICIENT_BUFFER, HANDLE,
};
use windows_sys::Win32::System::ProcessStatus::{
    QueryWorkingSet, QueryWorkingSetEx, PSAPI_WORKING_SET_BLOCK, PSAPI_WORKING_SET_EX_BLOCK,
    PSAPI_WORKING_SET_EX_INFORMATION,
};
use windows_sys::Win32::System::SystemInformation::{GetSystemInfo, SYSTEM_INFO};
use windows_sys::Win32::System::Threading::{OpenProcess, PROCESS_QUERY_INFORMATION};

use super::{now_ms, MemorySnapshot, MemoryStatus};
use crate::window::MAIN_WINDOW_LABEL;

/// 等待主线程完成 WebView2 进程枚举的上限。
const ENUMERATION_TIMEOUT: Duration = Duration::from_secs(2);
/// 失败日志的最小间隔，避免每 5 秒刷屏。
const LOG_INTERVAL_MS: u64 = 30_000;
/// `QueryWorkingSet` 的初始条目容量。
const INITIAL_PAGE_CAPACITY: usize = 16 * 1024;
/// `QueryWorkingSet` 的条目容量上限；按 4KB 页约覆盖 4GB 工作集。
const MAX_PAGE_CAPACITY: usize = 1024 * 1024;
/// 工作集条目里低 12 位是 Protection / ShareCount / Shared / Node。
const PAGE_OFFSET_MASK: usize = 0xFFF;
/// 工作集页是否有效。
const VALID_BIT: usize = 1;
/// `PSAPI_WORKING_SET_EX_BLOCK` 中 Shared 标志的位序号。
const SHARED_BIT: u32 = 15;

/// 平台内存读取错误；只在本模块内产生并立即转日志，不跨边界传播。
#[derive(Debug, Error)]
pub(super) enum MemoryError {
    /// `OpenProcess` 失败，携带 Win32 错误码。
    #[error("OpenProcess 失败：错误码 {0}")]
    OpenProcess(u32),
    /// `QueryWorkingSet` 失败，携带 Win32 错误码。
    #[error("QueryWorkingSet 失败：错误码 {0}")]
    QueryWorkingSet(u32),
    /// `QueryWorkingSetEx` 失败，携带 Win32 错误码。
    #[error("QueryWorkingSetEx 失败：错误码 {0}")]
    QueryWorkingSetEx(u32),
    /// WebView2 环境不支持进程枚举。
    #[error("WebView2 环境不支持进程枚举：{0}")]
    Environment(String),
    /// WebView2 进程枚举调用失败。
    #[error("WebView2 进程枚举失败：{0}")]
    Enumeration(String),
    /// 等待主线程枚举超时。
    #[error("等待 WebView2 进程枚举超时")]
    EnumerationTimeout,
    /// 找不到主窗口。
    #[error("找不到主窗口")]
    WindowMissing,
}

/// 30 秒窗口限流器；只用于日志，不参与业务判定。
struct RateLimit {
    last_ms: AtomicU64,
}

impl RateLimit {
    const fn new() -> Self {
        Self {
            last_ms: AtomicU64::new(0),
        }
    }

    fn allow(&self) -> bool {
        let now = now_ms();
        let last = self.last_ms.load(Ordering::Relaxed);
        if now.saturating_sub(last) < LOG_INTERVAL_MS {
            return false;
        }
        self.last_ms.store(now, Ordering::Relaxed);
        true
    }
}

static SELF_WARN: RateLimit = RateLimit::new();
static ENUMERATION_WARN: RateLimit = RateLimit::new();
static PARTIAL_DEBUG: RateLimit = RateLimit::new();

/// 取一帧 Windows 快照。宿主内存始终尝试读取；WebView 进程逐个累加。
pub fn snapshot(app: &AppHandle) -> MemorySnapshot {
    let mut failed = false;
    let self_bytes = match private_working_set(std::process::id()) {
        Ok(bytes) => bytes,
        Err(error) => {
            if SELF_WARN.allow() {
                tracing::warn!(detail = %error, "读取宿主进程内存失败");
            }
            failed = true;
            0
        }
    };

    let mut webview_bytes = 0_u64;
    let mut process_count = 0_u32;
    let mut failed_reads = 0_u32;
    let mut first_failure: Option<MemoryError> = None;
    match webview_process_ids(app) {
        Ok(process_ids) => {
            for process_id in process_ids {
                if process_id == std::process::id() {
                    continue;
                }
                match private_working_set(process_id) {
                    Ok(bytes) => {
                        webview_bytes = webview_bytes.saturating_add(bytes);
                        process_count = process_count.saturating_add(1);
                    }
                    Err(error) => {
                        failed_reads = failed_reads.saturating_add(1);
                        if first_failure.is_none() {
                            first_failure = Some(error);
                        }
                        failed = true;
                    }
                }
            }
        }
        Err(error) => {
            if ENUMERATION_WARN.allow() {
                tracing::warn!(detail = %error, "枚举 WebView2 进程失败");
            }
            failed = true;
        }
    }
    if failed_reads > 0 && PARTIAL_DEBUG.allow() {
        let detail = first_failure
            .as_ref()
            .map(ToString::to_string)
            .unwrap_or_default();
        tracing::debug!(
            failed_count = failed_reads,
            detail = detail.as_str(),
            "读取部分 WebView 进程内存失败"
        );
    }

    let status = if failed {
        MemoryStatus::Failed
    } else {
        MemoryStatus::Ok
    };
    MemorySnapshot::from_parts(status, self_bytes, webview_bytes, process_count)
}

/// 读取指定进程的私有工作集字节数。
///
/// # Errors
/// 进程不存在、权限不足或系统调用失败时返回原因。
pub(super) fn private_working_set(process_id: u32) -> Result<u64, MemoryError> {
    // `QueryWorkingSet` 要求 PROCESS_QUERY_INFORMATION；LIMITED 不保证可用。
    // 只申请查询权限，不申请读写进程内存。
    // SAFETY: OpenProcess 只申请查询权限，句柄由 ProcessHandle 在作用域结束时关闭。
    let handle = unsafe { OpenProcess(PROCESS_QUERY_INFORMATION, 0, process_id) };
    if handle.is_null() {
        // SAFETY: GetLastError 无参数，任何线程可调用。
        let code = unsafe { GetLastError() };
        return Err(MemoryError::OpenProcess(code));
    }
    let handle = ProcessHandle(handle);

    let mut capacity = INITIAL_PAGE_CAPACITY;
    loop {
        let mut pages = vec![PSAPI_WORKING_SET_BLOCK { Flags: 0 }; capacity];
        let byte_len = capacity.saturating_mul(size_of::<PSAPI_WORKING_SET_BLOCK>());
        // SAFETY: pages 至少可写 byte_len 字节；句柄具备 PROCESS_QUERY_INFORMATION。
        let succeeded =
            unsafe { QueryWorkingSet(handle.0, pages.as_mut_ptr().cast(), byte_len as u32) };
        if succeeded != 0 {
            return private_bytes_from_pages(handle.0, &pages);
        }
        // SAFETY: GetLastError 无参数，任何线程可调用。
        let code = unsafe { GetLastError() };
        if (code != ERROR_BAD_LENGTH && code != ERROR_INSUFFICIENT_BUFFER)
            || capacity >= MAX_PAGE_CAPACITY
        {
            return Err(MemoryError::QueryWorkingSet(code));
        }
        capacity = capacity.saturating_mul(2).min(MAX_PAGE_CAPACITY);
    }
}

fn private_bytes_from_pages(
    handle: HANDLE,
    pages: &[PSAPI_WORKING_SET_BLOCK],
) -> Result<u64, MemoryError> {
    let mut entries = Vec::with_capacity(pages.len());
    for page in pages {
        // SAFETY: `Flags` 是已初始化的 union 字段，读取不依赖其它字段。
        let flags = unsafe { page.Flags };
        let address = flags & !PAGE_OFFSET_MASK;
        if address == 0 {
            continue;
        }
        entries.push(PSAPI_WORKING_SET_EX_INFORMATION {
            VirtualAddress: address as *mut c_void,
            VirtualAttributes: PSAPI_WORKING_SET_EX_BLOCK { Flags: 0 },
        });
    }
    if entries.is_empty() {
        return Ok(0);
    }

    let byte_len = entries
        .len()
        .saturating_mul(size_of::<PSAPI_WORKING_SET_EX_INFORMATION>());
    // SAFETY: entries 可写 byte_len 字节；地址来自该进程的工作集查询。
    let succeeded =
        unsafe { QueryWorkingSetEx(handle, entries.as_mut_ptr().cast(), byte_len as u32) };
    if succeeded == 0 {
        // SAFETY: GetLastError 无参数，任何线程可调用。
        let code = unsafe { GetLastError() };
        return Err(MemoryError::QueryWorkingSetEx(code));
    }

    let mut private_pages = 0_u64;
    for entry in &entries {
        // SAFETY: `Flags` 是已初始化的 union 字段，读取不依赖其它字段。
        let flags = unsafe { entry.VirtualAttributes.Flags };
        let valid = flags & VALID_BIT != 0;
        let shared = (flags >> SHARED_BIT) & 1 != 0;
        if valid && !shared {
            private_pages = private_pages.saturating_add(1);
        }
    }
    Ok(private_pages.saturating_mul(page_size() as u64))
}

/// 本应用 WebView2 用户数据目录下的进程标识，按标识升序去重。
fn webview_process_ids(app: &AppHandle) -> Result<BTreeSet<u32>, MemoryError> {
    let window = app
        .get_webview_window(MAIN_WINDOW_LABEL)
        .ok_or(MemoryError::WindowMissing)?;
    let (sender, receiver) = mpsc::sync_channel(1);
    window
        .with_webview(move |webview| {
            let environment = webview.environment();
            let _ = sender.send(query_process_ids(&environment));
        })
        .map_err(|error| MemoryError::Enumeration(error.to_string()))?;
    receiver
        .recv_timeout(ENUMERATION_TIMEOUT)
        .map_err(|_| MemoryError::EnumerationTimeout)?
}

/// 在主线程用 WebView2 环境枚举归属进程，去重后返回。
fn query_process_ids(environment: &ICoreWebView2Environment) -> Result<BTreeSet<u32>, MemoryError> {
    let environment8: ICoreWebView2Environment8 = environment
        .cast()
        .map_err(|error| MemoryError::Environment(error.to_string()))?;
    // SAFETY: 这是缓存环境上的 COM 调用，返回的集合拥有自己的数据。
    let collection = unsafe { environment8.GetProcessInfos() }
        .map_err(|error| MemoryError::Enumeration(error.to_string()))?;
    let mut count = 0_u32;
    // SAFETY: 集合有效，count 是有效的 u32 指针。
    unsafe { collection.Count(&mut count) }
        .map_err(|error| MemoryError::Enumeration(error.to_string()))?;

    let mut process_ids = BTreeSet::new();
    for index in 0..count {
        // SAFETY: index 小于集合长度，返回的进程信息在本次迭代内有效。
        let info = unsafe { collection.GetValueAtIndex(index) }
            .map_err(|error| MemoryError::Enumeration(error.to_string()))?;
        let mut process_id = 0_i32;
        // SAFETY: process_id 是有效的 i32 指针，进程信息有效。
        unsafe { info.ProcessId(&mut process_id) }
            .map_err(|error| MemoryError::Enumeration(error.to_string()))?;
        if process_id > 0 {
            process_ids.insert(process_id as u32);
        }
    }
    Ok(process_ids)
}

fn page_size() -> usize {
    static PAGE_SIZE: OnceLock<usize> = OnceLock::new();
    *PAGE_SIZE.get_or_init(|| {
        // SAFETY: SYSTEM_INFO 是纯数据结构，GetSystemInfo 会完整写入。
        let mut info = unsafe { std::mem::zeroed::<SYSTEM_INFO>() };
        // SAFETY: info 是可写指针，调用不保留引用。
        unsafe { GetSystemInfo(&mut info) };
        info.dwPageSize as usize
    })
}

/// `OpenProcess` 的句柄守卫，保证所有返回路径都关闭句柄。
struct ProcessHandle(HANDLE);

impl Drop for ProcessHandle {
    fn drop(&mut self) {
        // SAFETY: 句柄来自 OpenProcess，且只在本结构体销毁时关闭一次。
        unsafe { CloseHandle(self.0) };
    }
}
