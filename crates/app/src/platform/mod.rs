//! 数据目录解析。启动时解析一次，进程生命周期内不变（ARCH-0001 4.1）。
//!
//! Ref: TASK-0004 / ARCH-0001 4.1「数据目录与便携模式」、FR-053

pub mod memory;
pub mod paths;
pub mod theme;

pub use paths::{resolve_paths, HostPaths};
