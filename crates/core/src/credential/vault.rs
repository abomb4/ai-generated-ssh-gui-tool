//! 凭据后端接口（CMP-012）。
//!
//! Ref: DD-0001 4.1.6 第 1 至 3 条
//!
//! 接入系统钥匙串时实现本接口即可；条目键为「服务名 + 连接标识 + 凭据类型」，
//! 由实现负责拼接，调用方只传连接标识与类型。

use crate::config::model::CredentialKind;
use crate::error::AppError;

/// 凭据后端。
pub trait Vault: Send + Sync {
    /// 是否是可跨进程保留的系统钥匙串。内存降级后端返回假。
    fn is_available(&self) -> bool;

    /// 写入或覆盖密文。
    fn store(
        &self,
        connection_id: &str,
        kind: CredentialKind,
        secret: &str,
    ) -> Result<(), AppError>;

    /// 查询存在性，不读密文。
    fn exists(&self, connection_id: &str, kind: CredentialKind) -> Result<bool, AppError>;

    /// 读取密文。
    fn get(&self, connection_id: &str, kind: CredentialKind) -> Result<Option<String>, AppError>;

    /// 删除；条目不存在视为成功。
    fn delete(&self, connection_id: &str, kind: CredentialKind) -> Result<(), AppError>;
}
