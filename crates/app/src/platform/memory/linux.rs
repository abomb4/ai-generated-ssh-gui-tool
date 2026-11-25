//! Linux 内存归属接入点（首版未实现）。
//!
//! Ref: TASK-0014 / FR-060、DD-0001 4.2.4、ARCH-0001 7.8
//!
//! 后续实现口径：从宿主 PID 沿父子关系遍历 `WebKitWebProcess`、
//! `WebKitNetworkProcess` 等子进程，按 `/proc/<pid>/smaps_rollup` 的 `Pss`
//! 求和；失败语义与 Windows 保持一致，用同一个 `MemorySnapshot`。

use super::MemorySnapshot;

/// 首版返回 `Unsupported`，不发起进程枚举。
pub fn snapshot() -> MemorySnapshot {
    MemorySnapshot::unsupported()
}
