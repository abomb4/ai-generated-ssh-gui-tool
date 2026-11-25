//! 三级算法清单与 russh 偏好列表转换（CMP-008）。
//!
//! Ref: TASK-0006 / FR-010、NFR-010、DD-0001 4.1.2「建立」第 1 条、4.3.6「设置页算法组」、ARCH-0001 5.4
//!
//! 算法分「推荐 / 兼容 / 已废弃」三级：默认只启用前两级，勾选已废弃项需用户确认。
//! 协商完成后按本次实际使用的算法求 `algo_risk`，供会话快照持续提示风险。
//! russh 的算法名类型只在本模块内出现，对上只进出字符串。

use std::borrow::Cow;
use std::collections::HashSet;

use russh::keys::key::ALL_KEY_TYPES;
use russh::{cipher, kex, mac, Preferred};

use crate::error::{AppError, ErrorCode};

/// 默认密钥交换清单，顺序即尝试顺序。
pub const DEFAULT_KEX: &[&str] = &[
    "curve25519-sha256",
    "ecdh-sha2-nistp256",
    "ecdh-sha2-nistp384",
    "ecdh-sha2-nistp521",
    "diffie-hellman-group16-sha512",
    "diffie-hellman-group14-sha256",
];

/// 默认主机密钥清单，顺序即尝试顺序。
pub const DEFAULT_HOST_KEY: &[&str] = &[
    "ssh-ed25519",
    "ecdsa-sha2-nistp256",
    "rsa-sha2-256",
    "rsa-sha2-512",
];

/// 默认加密清单，顺序即尝试顺序。
pub const DEFAULT_CIPHERS: &[&str] = &[
    "chacha20-poly1305@openssh.com",
    "aes256-gcm@openssh.com",
    "aes128-gcm@openssh.com",
    "aes256-ctr",
];

/// 默认消息认证码清单，顺序即尝试顺序。
pub const DEFAULT_MACS: &[&str] = &[
    "hmac-sha2-256-etm@openssh.com",
    "hmac-sha2-512-etm@openssh.com",
    "hmac-sha2-256",
];

/// 推荐级密钥交换。
const RECOMMENDED_KEX: &[&str] = &[
    "curve25519-sha256",
    "ecdh-sha2-nistp256",
    "ecdh-sha2-nistp384",
    "ecdh-sha2-nistp521",
    "diffie-hellman-group16-sha512",
    "diffie-hellman-group14-sha256",
];

/// 兼容级密钥交换。
const COMPATIBLE_KEX: &[&str] = &[
    "curve25519-sha256@libssh.org",
    "mlkem768x25519-sha256",
    "diffie-hellman-group-exchange-sha256",
    "diffie-hellman-group15-sha512",
    "diffie-hellman-group17-sha512",
];

/// 已废弃密钥交换。
const DEPRECATED_KEX: &[&str] = &[
    "diffie-hellman-group1-sha1",
    "diffie-hellman-group14-sha1",
    "diffie-hellman-group-exchange-sha1",
];

/// 推荐级主机密钥。
const RECOMMENDED_HOST_KEY: &[&str] = &[
    "ssh-ed25519",
    "ecdsa-sha2-nistp256",
    "rsa-sha2-256",
    "rsa-sha2-512",
];

/// 兼容级主机密钥。
const COMPATIBLE_HOST_KEY: &[&str] = &["ecdsa-sha2-nistp384", "ecdsa-sha2-nistp521"];

/// 已废弃主机密钥。
const DEPRECATED_HOST_KEY: &[&str] = &["ssh-rsa", "ssh-dss"];

/// 推荐级加密。
const RECOMMENDED_CIPHERS: &[&str] = &[
    "chacha20-poly1305@openssh.com",
    "aes256-gcm@openssh.com",
    "aes128-gcm@openssh.com",
    "aes256-ctr",
];

/// 兼容级加密。
const COMPATIBLE_CIPHERS: &[&str] = &["aes128-ctr", "aes192-ctr"];

/// 已废弃加密。
const DEPRECATED_CIPHERS: &[&str] = &[
    "aes128-cbc",
    "aes192-cbc",
    "aes256-cbc",
    "3des-cbc",
    "none",
    "clear",
];

/// 推荐级消息认证码。
const RECOMMENDED_MACS: &[&str] = &[
    "hmac-sha2-256-etm@openssh.com",
    "hmac-sha2-512-etm@openssh.com",
    "hmac-sha2-256",
];

/// 兼容级消息认证码。
const COMPATIBLE_MACS: &[&str] = &["hmac-sha2-512", "hmac-sha1-etm@openssh.com"];

/// 已废弃消息认证码。
const DEPRECATED_MACS: &[&str] = &["hmac-sha1", "hmac-md5", "none"];

/// 算法所属的四组之一。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum AlgorithmGroup {
    /// 密钥交换
    Kex,
    /// 主机密钥
    HostKey,
    /// 对称加密
    Cipher,
    /// 消息认证码
    Mac,
}

impl AlgorithmGroup {
    /// 组的英文标识，用于日志与配置键后缀。
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Kex => "kex",
            Self::HostKey => "host_key",
            Self::Cipher => "cipher",
            Self::Mac => "mac",
        }
    }
}

/// 算法三级标注。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AlgorithmTier {
    /// 推荐：默认勾选
    Recommended,
    /// 兼容：默认勾选，但必要时才用
    Compatible,
    /// 已废弃：默认不勾选，勾选需确认
    Deprecated,
}

impl AlgorithmTier {
    /// 三级的中文名，供界面展示。
    pub const fn label(self) -> &'static str {
        match self {
            Self::Recommended => "推荐",
            Self::Compatible => "兼容",
            Self::Deprecated => "已废弃",
        }
    }

    /// 是否默认勾选：推荐与兼容默认勾选，已废弃不勾选。
    pub const fn enabled_by_default(self) -> bool {
        !matches!(self, Self::Deprecated)
    }
}

/// 取某一级的算法名清单，只供本模块内部查表。
fn tier_names(group: AlgorithmGroup, tier: AlgorithmTier) -> &'static [&'static str] {
    match (group, tier) {
        (AlgorithmGroup::Kex, AlgorithmTier::Recommended) => RECOMMENDED_KEX,
        (AlgorithmGroup::Kex, AlgorithmTier::Compatible) => COMPATIBLE_KEX,
        (AlgorithmGroup::Kex, AlgorithmTier::Deprecated) => DEPRECATED_KEX,
        (AlgorithmGroup::HostKey, AlgorithmTier::Recommended) => RECOMMENDED_HOST_KEY,
        (AlgorithmGroup::HostKey, AlgorithmTier::Compatible) => COMPATIBLE_HOST_KEY,
        (AlgorithmGroup::HostKey, AlgorithmTier::Deprecated) => DEPRECATED_HOST_KEY,
        (AlgorithmGroup::Cipher, AlgorithmTier::Recommended) => RECOMMENDED_CIPHERS,
        (AlgorithmGroup::Cipher, AlgorithmTier::Compatible) => COMPATIBLE_CIPHERS,
        (AlgorithmGroup::Cipher, AlgorithmTier::Deprecated) => DEPRECATED_CIPHERS,
        (AlgorithmGroup::Mac, AlgorithmTier::Recommended) => RECOMMENDED_MACS,
        (AlgorithmGroup::Mac, AlgorithmTier::Compatible) => COMPATIBLE_MACS,
        (AlgorithmGroup::Mac, AlgorithmTier::Deprecated) => DEPRECATED_MACS,
    }
}

/// 查询单个算法的三级标注。
///
/// `group` 是算法所在组，`name` 是协议里的算法名；名字不在任何一级清单内时返回
/// `None`，配置校验应据此拒绝该值，而不是静默丢弃。
pub fn tier_of(group: AlgorithmGroup, name: &str) -> Option<AlgorithmTier> {
    let order = [
        AlgorithmTier::Deprecated,
        AlgorithmTier::Compatible,
        AlgorithmTier::Recommended,
    ];
    order
        .into_iter()
        .find(|tier| tier_names(group, *tier).contains(&name))
}

/// 本次连接协商后实际使用的算法。
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct NegotiatedAlgorithms {
    /// 密钥交换算法
    pub kex: String,
    /// 主机密钥算法
    pub host_key: String,
    /// 对称加密算法
    pub cipher: String,
    /// 消息认证码算法，取客户端到服务端方向
    pub mac: String,
}

impl NegotiatedAlgorithms {
    /// 从 russh 的协商结果取出四组实际算法名。
    pub(crate) fn from_names(names: &russh::Names) -> Self {
        Self {
            kex: names.kex.as_ref().to_owned(),
            host_key: names.key.as_str().to_owned(),
            cipher: names.cipher.as_ref().to_owned(),
            mac: names.client_mac.as_ref().to_owned(),
        }
    }

    /// 本次连接用到的已废弃算法名，按「密钥交换、主机密钥、加密、消息认证」排序。
    ///
    /// 返回空数组表示四组都在推荐或兼容级，界面不显示风险标记。
    pub fn risk(&self) -> Vec<String> {
        let used = [
            (AlgorithmGroup::Kex, self.kex.as_str()),
            (AlgorithmGroup::HostKey, self.host_key.as_str()),
            (AlgorithmGroup::Cipher, self.cipher.as_str()),
            (AlgorithmGroup::Mac, self.mac.as_str()),
        ];
        let mut out = Vec::new();
        for (group, name) in used {
            if tier_of(group, name) == Some(AlgorithmTier::Deprecated) {
                out.push(name.to_owned());
            }
        }
        out
    }
}

/// 四组算法名的有序选择结果。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AlgorithmSelection {
    /// 密钥交换
    pub kex: Vec<String>,
    /// 主机密钥
    pub host_key: Vec<String>,
    /// 对称加密
    pub ciphers: Vec<String>,
    /// 消息认证码
    pub macs: Vec<String>,
}

impl Default for AlgorithmSelection {
    fn default() -> Self {
        Self::from_defaults()
    }
}

impl AlgorithmSelection {
    /// 架构默认清单，顺序与 `ARCH-0001` 5.4 的四条默认值一致。
    pub fn from_defaults() -> Self {
        Self {
            kex: to_owned_list(DEFAULT_KEX),
            host_key: to_owned_list(DEFAULT_HOST_KEY),
            ciphers: to_owned_list(DEFAULT_CIPHERS),
            macs: to_owned_list(DEFAULT_MACS),
        }
    }

    /// 去掉未知算法名与重复项，保留用户给定顺序。
    ///
    /// 未知算法名由配置校验在写入前拒绝；这里再兜一层，避免手工改文件的值
    /// 让整个握手失败。
    pub fn sanitized(&self) -> Self {
        Self {
            kex: keep_known(AlgorithmGroup::Kex, &self.kex),
            host_key: keep_known(AlgorithmGroup::HostKey, &self.host_key),
            ciphers: keep_known(AlgorithmGroup::Cipher, &self.ciphers),
            macs: keep_known(AlgorithmGroup::Mac, &self.macs),
        }
    }

    /// 转成 russh 的偏好列表。
    ///
    /// 任一组在去掉未知项后为空时返回 `E-NET-301`：没有可选算法时不该发起握手。
    pub fn preferred(&self) -> Result<Preferred, AppError> {
        let selection = self.sanitized();
        let kex_names: Vec<kex::Name> = selection
            .kex
            .iter()
            .filter_map(|name| map_kex(name))
            .collect();
        let keys: Vec<russh::keys::Algorithm> = selection
            .host_key
            .iter()
            .filter_map(|name| map_host_key(name))
            .collect();
        let ciphers: Vec<cipher::Name> = selection
            .ciphers
            .iter()
            .filter_map(|name| map_cipher(name))
            .collect();
        let macs: Vec<mac::Name> = selection
            .macs
            .iter()
            .filter_map(|name| map_mac(name))
            .collect();

        ensure_not_empty(AlgorithmGroup::Kex, kex_names.is_empty())?;
        ensure_not_empty(AlgorithmGroup::HostKey, keys.is_empty())?;
        ensure_not_empty(AlgorithmGroup::Cipher, ciphers.is_empty())?;
        ensure_not_empty(AlgorithmGroup::Mac, macs.is_empty())?;

        Ok(Preferred {
            kex: Cow::Owned(kex_names),
            key: Cow::Owned(keys),
            host_key_certificates: Cow::Owned(Vec::new()),
            cipher: Cow::Owned(ciphers),
            mac: Cow::Owned(macs),
            compression: Preferred::default().compression,
        })
    }

    /// 四组配置值的校验错误，返回第一处不合法的项。
    ///
    /// 只校验「非空」与「都在三级清单内」，顺序与重复交给 `sanitized`。
    pub fn validate(&self) -> Result<(), AppError> {
        let groups = [
            (AlgorithmGroup::Kex, &self.kex),
            (AlgorithmGroup::HostKey, &self.host_key),
            (AlgorithmGroup::Cipher, &self.ciphers),
            (AlgorithmGroup::Mac, &self.macs),
        ];
        for (group, names) in groups {
            if names.is_empty() {
                return Err(invalid(group, "清单不能为空"));
            }
            for name in names {
                if tier_of(group, name).is_none() {
                    return Err(invalid(group, name));
                }
            }
        }
        Ok(())
    }
}

fn to_owned_list(source: &[&str]) -> Vec<String> {
    source.iter().map(|item| (*item).to_owned()).collect()
}

fn keep_known(group: AlgorithmGroup, names: &[String]) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut out = Vec::with_capacity(names.len());
    for name in names {
        if tier_of(group, name).is_none() {
            tracing::warn!(
                group = group.as_str(),
                algorithm = name.as_str(),
                "算法名不在三级清单内，已忽略"
            );
            continue;
        }
        if seen.insert(name.as_str()) {
            out.push(name.clone());
        }
    }
    out
}

fn ensure_not_empty(group: AlgorithmGroup, is_empty: bool) -> Result<(), AppError> {
    if is_empty {
        return Err(AppError::new(ErrorCode::NetNoCommonAlgorithm)
            .with_detail(format!("{} 组没有可用算法", group.as_str())));
    }
    Ok(())
}

fn invalid(group: AlgorithmGroup, name: &str) -> AppError {
    AppError::new(ErrorCode::CfgEntryInvalid)
        .with_detail(format!("{} 组的算法名不合法：{name}", group.as_str()))
}

fn map_kex(name: &str) -> Option<kex::Name> {
    let found = kex::ALL_KEX_ALGORITHMS
        .iter()
        .find(|candidate| candidate.as_ref() == name);
    found.map(|candidate| **candidate)
}

fn map_cipher(name: &str) -> Option<cipher::Name> {
    let found = cipher::ALL_CIPHERS
        .iter()
        .find(|candidate| candidate.as_ref() == name);
    found.map(|candidate| **candidate)
}

fn map_mac(name: &str) -> Option<mac::Name> {
    let found = mac::ALL_MAC_ALGORITHMS
        .iter()
        .find(|candidate| candidate.as_ref() == name);
    found.map(|candidate| **candidate)
}

fn map_host_key(name: &str) -> Option<russh::keys::Algorithm> {
    let found = ALL_KEY_TYPES
        .iter()
        .find(|candidate| candidate.as_str() == name);
    found.cloned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn should_rate_known_algorithms_by_tier() {
        assert_eq!(
            tier_of(AlgorithmGroup::Kex, "curve25519-sha256"),
            Some(AlgorithmTier::Recommended)
        );
        assert_eq!(
            tier_of(AlgorithmGroup::Kex, "curve25519-sha256@libssh.org"),
            Some(AlgorithmTier::Compatible)
        );
        assert_eq!(
            tier_of(AlgorithmGroup::Kex, "diffie-hellman-group1-sha1"),
            Some(AlgorithmTier::Deprecated)
        );
        assert_eq!(
            tier_of(AlgorithmGroup::HostKey, "ssh-rsa"),
            Some(AlgorithmTier::Deprecated)
        );
        assert_eq!(
            tier_of(AlgorithmGroup::Cipher, "aes256-cbc"),
            Some(AlgorithmTier::Deprecated)
        );
        assert_eq!(
            tier_of(AlgorithmGroup::Mac, "hmac-sha1"),
            Some(AlgorithmTier::Deprecated)
        );
    }

    #[test]
    fn should_return_none_when_algorithm_is_unknown() {
        assert_eq!(tier_of(AlgorithmGroup::Kex, "no-such-kex"), None);
        assert_eq!(tier_of(AlgorithmGroup::Cipher, "rot13"), None);
    }

    #[test]
    fn should_only_enable_recommended_and_compatible_by_default() {
        assert!(AlgorithmTier::Recommended.enabled_by_default());
        assert!(AlgorithmTier::Compatible.enabled_by_default());
        assert!(!AlgorithmTier::Deprecated.enabled_by_default());
    }

    #[test]
    fn should_build_non_empty_preferences_from_defaults() {
        let preferred = AlgorithmSelection::default()
            .preferred()
            .expect("默认清单可用");
        assert_eq!(preferred.kex.len(), DEFAULT_KEX.len());
        assert_eq!(preferred.key.len(), DEFAULT_HOST_KEY.len());
        assert_eq!(preferred.cipher.len(), DEFAULT_CIPHERS.len());
        assert_eq!(preferred.mac.len(), DEFAULT_MACS.len());
        assert!(preferred.host_key_certificates.is_empty());
    }

    #[test]
    fn should_drop_unknown_and_duplicate_names() {
        let selection = AlgorithmSelection {
            kex: vec![
                "curve25519-sha256".to_owned(),
                "curve25519-sha256".to_owned(),
                "no-such-kex".to_owned(),
            ],
            host_key: vec!["ssh-ed25519".to_owned()],
            ciphers: vec!["aes256-ctr".to_owned()],
            macs: vec!["hmac-sha2-256".to_owned()],
        };
        let sanitized = selection.sanitized();
        assert_eq!(sanitized.kex, vec!["curve25519-sha256".to_owned()]);
        assert_eq!(sanitized.host_key, vec!["ssh-ed25519".to_owned()]);
    }

    #[test]
    fn should_report_no_common_algorithm_when_group_is_empty_after_sanitizing() {
        let selection = AlgorithmSelection {
            kex: vec!["no-such-kex".to_owned()],
            ..AlgorithmSelection::default()
        };
        let error = selection.preferred().expect_err("空清单必须报错");
        assert_eq!(error.code, ErrorCode::NetNoCommonAlgorithm.as_str());
    }

    #[test]
    fn should_reject_unknown_algorithm_when_validating() {
        let selection = AlgorithmSelection {
            macs: vec!["hmac-md9000".to_owned()],
            ..AlgorithmSelection::default()
        };
        let error = selection.validate().expect_err("未知算法必须拒绝");
        assert_eq!(error.code, ErrorCode::CfgEntryInvalid.as_str());
    }

    #[test]
    fn should_report_deprecated_algorithms_used_by_negotiation() {
        let negotiated = NegotiatedAlgorithms {
            kex: "diffie-hellman-group14-sha1".to_owned(),
            host_key: "ssh-ed25519".to_owned(),
            cipher: "aes256-cbc".to_owned(),
            mac: "hmac-sha2-256".to_owned(),
        };
        assert_eq!(
            negotiated.risk(),
            vec![
                "diffie-hellman-group14-sha1".to_owned(),
                "aes256-cbc".to_owned()
            ]
        );
    }

    #[test]
    fn should_report_no_risk_when_only_recommended_algorithms_are_used() {
        let negotiated = NegotiatedAlgorithms {
            kex: "curve25519-sha256".to_owned(),
            host_key: "ssh-ed25519".to_owned(),
            cipher: "chacha20-poly1305@openssh.com".to_owned(),
            mac: "hmac-sha2-256-etm@openssh.com".to_owned(),
        };
        assert!(negotiated.risk().is_empty());
    }
}
