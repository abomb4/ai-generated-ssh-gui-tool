//! macOS 内存归属接入点（首版未实现）。
//!
//! Ref: TASK-0014 / FR-060、DD-0001 4.2.4、ARCH-0001 7.8、C-011
//!
//! 后续实现口径：用 `proc_pid_rusage` 的 `phys_footprint` 作指标，遍历
//! `com.apple.WebKit.*` XPC 进程并用 `dlsym(RTLD_DEFAULT, ...)` 取
//! Responsibility 查询做归属；符号缺失时只报宿主内存并标记 `failed`。

use super::MemorySnapshot;

/// 首版返回 `Unsupported`，不发起进程枚举。
pub fn snapshot() -> MemorySnapshot {
    MemorySnapshot::unsupported()
}
