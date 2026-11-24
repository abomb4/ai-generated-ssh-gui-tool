//! 连接库（CMP-011）：模型、校验、分组树、迁移与仓储。
//!
//! Ref: DD-0001 4.1.5「配置仓储」、3.1「领域模型」
//!
//! 对外只暴露仓储与模型；校验与迁移是仓储的内部步骤，测试可直接调用。

pub mod group;
pub mod migrate;
pub mod model;
pub mod store;
pub mod validate;

pub use model::{
    AuthConfig, AuthKind, ConfigSnapshot, ConnChangeKind, ConnChanged, Connection,
    ConnectionOverrides, ConnectionView, ConnectionsFile, CredentialKind, HostKeyPolicy,
    TunnelKind, TunnelRule, CURRENT_SCHEMA_VERSION,
};
pub use store::{ConfigProblem, ConfigStore, LoadOutcome, BACKUP_NAME, FILE_NAME};
