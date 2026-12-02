//! 连接库（CMP-011）：模型、校验、分组树、迁移与仓储。
//!
//! Ref: DD-0001 4.1.5「配置仓储」、3.1「领域模型」
//!
//! 对外只暴露仓储与模型；校验与迁移是仓储的内部步骤，测试可直接调用。

pub mod effective;
pub mod group;
pub mod keymap;
pub mod migrate;
pub mod model;
pub mod snippet;
pub mod store;
pub mod validate;

/// `conn.timeout_s` 下限（秒），DD-0001 6.2
pub const CONNECT_TIMEOUT_MIN_S: u32 = 3;
/// `conn.timeout_s` 上限（秒）
pub const CONNECT_TIMEOUT_MAX_S: u32 = 120;
/// `conn.keepalive_s` 上限（秒），0 为关闭
pub const KEEPALIVE_MAX_S: u32 = 600;
/// `conn.keepalive_silent_cycles` 下限
pub const KEEPALIVE_SILENT_CYCLES_MIN: u32 = 1;
/// `conn.keepalive_silent_cycles` 上限
pub const KEEPALIVE_SILENT_CYCLES_MAX: u32 = 10;
/// `conn.auth_prompt_timeout_s` 下限（秒）
pub const AUTH_PROMPT_TIMEOUT_MIN_S: u32 = 30;
/// `conn.auth_prompt_timeout_s` 上限（秒）
pub const AUTH_PROMPT_TIMEOUT_MAX_S: u32 = 600;
/// `term.scrollback` 下限（行）
pub const SCROLLBACK_MIN_LINES: u32 = 1_000;
/// `term.scrollback` 上限（行）
pub const SCROLLBACK_MAX_LINES: u32 = 1_000_000;

pub use effective::{resolve_connection, EffectiveConnection, GlobalSessionDefaults};
pub use keymap::{KeymapLoadOutcome, KeymapStore, MAX_COMBOS_PER_ACTION};
pub use model::{
    AuthConfig, AuthKind, BindingScope, ConfigSnapshot, ConnChangeKind, ConnChanged, Connection,
    ConnectionOverrides, ConnectionView, ConnectionsFile, CredentialKind, HostKeyPolicy,
    Keybinding, KeybindingsFile, QuickCommand, SnippetsFile, TunnelKind, TunnelRule,
    CURRENT_SCHEMA_VERSION,
};
pub use snippet::{
    danger_tags, is_dangerous, SnippetLoadOutcome, SnippetStore, SNIPPET_BACKUP_NAME,
    SNIPPET_FILE_NAME,
};
pub use store::{ConfigProblem, ConfigStore, LoadOutcome, BACKUP_NAME, FILE_NAME};
