//! `lithterm-core`：与界面无关的领域实现。不依赖 Tauri（NFR-023）。
//!
//! 本 crate 是共享模型、核心层服务与错误对象的唯一来源；宿主层与界面层只消费它。

#![forbid(unsafe_code)]

pub mod config;
pub mod credential;
pub mod error;
pub mod prefs;
pub mod session;
pub mod ssh;
pub mod util;

pub use config::{
    danger_tags, is_dangerous, resolve_connection, AuthConfig, AuthKind, BindingScope,
    ConfigProblem, ConfigSnapshot, ConfigStore, ConnChangeKind, ConnChanged, Connection,
    ConnectionOverrides, ConnectionView, ConnectionsFile, CredentialKind, EffectiveConnection,
    GlobalSessionDefaults, HostKeyPolicy, Keybinding, KeybindingsFile, KeymapLoadOutcome,
    KeymapStore, QuickCommand, SnippetLoadOutcome, SnippetStore, SnippetsFile, TunnelKind,
    TunnelRule, CURRENT_SCHEMA_VERSION, MAX_COMBOS_PER_ACTION,
};
pub use credential::{CredentialService, MemoryVault, Vault};
pub use error::{AppError, ErrorCategory, ErrorCode};
pub use prefs::{resolve_snapshot, EffectivePrefs, PrefValue, PrefsSnapshot, ThemeMode};
pub use session::{
    frame::encode as encode_frame, transition, OutputBatch, OutputBatcher, OutputCredit,
    OutputPipeline, ReadGate, ReplayRing, SessionActor, SessionChannel, SessionCommand,
    SessionEvent, SessionExit, SessionInfo, SessionPhase, SessionSetup, SessionSink,
    SessionTransport, SessionUiState, Transition, TunnelState, TunnelStatus,
};
pub use ssh::{
    list_keys, tier_of, AlgorithmGroup, AlgorithmSelection, AlgorithmTier, AnswerFuture,
    AuthMethod, AuthOutcome, ChannelEvent, ConnectParams, HandshakePhase, HostKeyDecision,
    HostKeyDecisionFuture, HostKeyPrompt, HostKeyRequest, HostKeyStatus, InteractivePrompt,
    KeyCandidate, NegotiatedAlgorithms, PromptItem, PromptRequest, RecordedKey, SshChannel,
    SshTransport,
};
