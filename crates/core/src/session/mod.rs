//! 会话引擎（CMP-007）。
//!
//! Ref: DD-0001 4.1.1「会话引擎」
//!
//! 本模块只放与传输无关的部分：相位状态机、会话快照、输出批次、信用账本与原文环。
//! SSH 传输由 `crate::ssh` 提供，会话任务（`actor.rs`）与编码在 S3 的后续步骤接入，
//! 接入时不得改动相位语义。

pub mod actor;
pub mod batcher;
pub mod credit;
pub mod frame;
pub mod info;
pub mod phase;
pub mod pipeline;
pub mod replay;

pub use actor::{
    SessionActor, SessionChannel, SessionCommand, SessionSetup, SessionSink, SessionTransport,
};
pub use batcher::{OutputBatch, OutputBatcher};
pub use credit::{OutputCredit, ReadGate};
pub use info::{SessionInfo, TunnelState, TunnelStatus};
pub use phase::{transition, SessionEvent, SessionExit, SessionPhase, SessionUiState, Transition};
pub use pipeline::OutputPipeline;
pub use replay::ReplayRing;
