//! 会话引擎（CMP-007）。
//!
//! Ref: DD-0001 4.1.1「会话引擎」
//!
//! 本模块只放与传输无关的部分：相位状态机与会话快照。SSH 传输、输出批次、
//! 编码与原文环随 S3 的后续子任务接入，接入时不得改动相位语义。

pub mod info;
pub mod phase;

pub use info::{SessionInfo, TunnelState, TunnelStatus};
pub use phase::{transition, SessionEvent, SessionExit, SessionPhase, SessionUiState, Transition};
