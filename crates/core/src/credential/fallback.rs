//! 凭据降级后端：进程内记忆（CMP-012）。
//!
//! Ref: DD-0001 4.1.6 第 4 条
//!
//! 钥匙串不可用时使用：密码只保存在内存，退出即忘，禁止写任何文件（NV 相关约束）。
//! 系统钥匙串后端接入后，本实现保留为启动失败与测试用的兜底。

use std::collections::HashMap;
use std::sync::Mutex;

use super::vault::Vault;
use crate::config::model::CredentialKind;
use crate::error::AppError;

type Key = (String, CredentialKind);

/// 进程内凭据表。
#[derive(Default)]
pub struct MemoryVault {
    entries: Mutex<HashMap<Key, String>>,
}

impl MemoryVault {
    fn lock(&self) -> std::sync::MutexGuard<'_, HashMap<Key, String>> {
        self.entries
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

impl Vault for MemoryVault {
    fn is_available(&self) -> bool {
        false
    }

    fn store(
        &self,
        connection_id: &str,
        kind: CredentialKind,
        secret: &str,
    ) -> Result<(), AppError> {
        self.lock()
            .insert((connection_id.to_owned(), kind), secret.to_owned());
        Ok(())
    }

    fn exists(&self, connection_id: &str, kind: CredentialKind) -> Result<bool, AppError> {
        Ok(self.lock().contains_key(&(connection_id.to_owned(), kind)))
    }

    fn get(&self, connection_id: &str, kind: CredentialKind) -> Result<Option<String>, AppError> {
        Ok(self.lock().get(&(connection_id.to_owned(), kind)).cloned())
    }

    fn delete(&self, connection_id: &str, kind: CredentialKind) -> Result<(), AppError> {
        self.lock().remove(&(connection_id.to_owned(), kind));
        Ok(())
    }
}

impl std::fmt::Debug for MemoryVault {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("MemoryVault")
            .field("entries", &self.lock().len())
            .finish()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn should_keep_secret_in_memory_only() {
        let vault = MemoryVault::default();
        vault
            .store("c1", CredentialKind::Password, "secret")
            .expect("保存");
        assert!(vault.exists("c1", CredentialKind::Password).expect("查询"));
        assert_eq!(
            vault.get("c1", CredentialKind::Password).expect("读取"),
            Some("secret".to_owned())
        );
        vault.delete("c1", CredentialKind::Password).expect("删除");
        assert!(!vault.exists("c1", CredentialKind::Password).expect("查询"));
    }

    #[test]
    fn should_separate_kinds() {
        let vault = MemoryVault::default();
        vault
            .store("c1", CredentialKind::Password, "p")
            .expect("保存密码");
        assert!(!vault
            .exists("c1", CredentialKind::Passphrase)
            .expect("查询"));
    }
}
