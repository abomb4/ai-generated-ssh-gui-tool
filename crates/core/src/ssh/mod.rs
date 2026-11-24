//! SSH 传输与认证（CMP-008）。
//!
//! Ref: DD-0001 4.1.2「SSH 传输与认证」
//!
//! 目录边界：russh 的类型不出本目录，对上只暴露 `SshTransport`、`SshChannel` 与两条
//! 主机侧查询（`list_keys`、`known_hosts::forget`）。除 `known_hosts` 与私钥发现外，
//! 其余部件都在真连接上工作，测试口径见 DD-0001 7.3 的 SSH 条目。

pub mod algorithms;
pub mod auth;
pub mod handler;
pub mod keys;
pub mod known_hosts;
pub mod transport;

pub use algorithms::{
    tier_of, AlgorithmGroup, AlgorithmSelection, AlgorithmTier, NegotiatedAlgorithms,
};
pub use auth::{
    AnswerFuture, AuthMethod, AuthOutcome, InteractivePrompt, PromptItem, PromptRequest,
};
pub use handler::{
    HandshakePhase, HostKeyDecision, HostKeyDecisionFuture, HostKeyPrompt, HostKeyRequest,
};
pub use keys::{list_keys, KeyCandidate};
pub use known_hosts::{HostKeyStatus, RecordedKey};
pub use transport::{ChannelEvent, ConnectParams, SshChannel, SshTransport};
