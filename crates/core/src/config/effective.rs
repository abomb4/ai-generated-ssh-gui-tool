//! 连接有效值解析（CMP-007 / CMP-008 的前置步骤）。
//!
//! Ref: TASK-0006 / FR-057、FR-018、DD-0001 6.2「配置键表」、6.3「连接级覆盖项」、3.4
//!
//! 按「连接值 → 全局值 → 内置默认」求值：`ConnectionOverrides` 里的 `None` 继承全局，
//! 全局值未接入前（S9 之前）由 [`GlobalSessionDefaults::default`] 给出内置默认值。
//! 越界值夹到边界并记 warn，不阻断连接；编码首版只支持 UTF-8，其它值回退默认。

use std::time::Duration;

use super::model::{Connection, ConnectionOverrides, HostKeyPolicy};
use super::{
    AUTH_PROMPT_TIMEOUT_MAX_S, AUTH_PROMPT_TIMEOUT_MIN_S, CONNECT_TIMEOUT_MAX_S,
    CONNECT_TIMEOUT_MIN_S, KEEPALIVE_MAX_S, KEEPALIVE_SILENT_CYCLES_MAX,
    KEEPALIVE_SILENT_CYCLES_MIN, SCROLLBACK_MAX_LINES, SCROLLBACK_MIN_LINES,
};

/// `conn.timeout_s` 缺省值。
pub const DEFAULT_CONNECT_TIMEOUT_S: u32 = 10;

/// `conn.keepalive_s` 缺省值；0 表示关闭。
pub const DEFAULT_KEEPALIVE_S: u32 = 60;

/// `conn.keepalive_silent_cycles` 缺省值。
pub const DEFAULT_KEEPALIVE_SILENT_CYCLES: u32 = 3;

/// `conn.auth_prompt_timeout_s` 缺省值。
pub const DEFAULT_AUTH_PROMPT_TIMEOUT_S: u32 = 120;

/// `term.scrollback` 缺省值。
pub const DEFAULT_SCROLLBACK_LINES: u32 = 100_000;

/// 首版回滚行数的生效上限。
pub const SCROLLBACK_CAP_LINES: u32 = 300_000;

/// `term.encoding` 缺省值，也是首版唯一支持的编码。
pub const DEFAULT_ENCODING: &str = "UTF-8";

/// `term.term_type` 缺省值。
pub const DEFAULT_TERM_TYPE: &str = "xterm-256color";

/// `tun.listen_addr` 缺省值。
pub const DEFAULT_LISTEN_ADDR: &str = "127.0.0.1";

/// 首版支持的编码集合；其余值一律回退 [`DEFAULT_ENCODING`]。
const SUPPORTED_ENCODINGS: &[&str] = &[DEFAULT_ENCODING];

/// 全局配置里与会话相关的键；S9 接入 `config.json` 前只用内置默认值。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GlobalSessionDefaults {
    /// `conn.timeout_s`
    pub connect_timeout_s: u32,
    /// `conn.keepalive_s`
    pub keepalive_s: u32,
    /// `conn.keepalive_silent_cycles`
    pub keepalive_silent_cycles: u32,
    /// `conn.auth_prompt_timeout_s`
    pub auth_prompt_timeout_s: u32,
    /// `conn.hostkey_policy`
    pub hostkey_policy: HostKeyPolicy,
    /// `conn.login_command`
    pub login_command: String,
    /// `term.encoding`
    pub encoding: String,
    /// `term.term_type`
    pub term_type: String,
    /// `term.scrollback`
    pub scrollback_lines: u32,
    /// `tun.listen_addr`
    pub listen_addr: String,
}

impl Default for GlobalSessionDefaults {
    fn default() -> Self {
        Self {
            connect_timeout_s: DEFAULT_CONNECT_TIMEOUT_S,
            keepalive_s: DEFAULT_KEEPALIVE_S,
            keepalive_silent_cycles: DEFAULT_KEEPALIVE_SILENT_CYCLES,
            auth_prompt_timeout_s: DEFAULT_AUTH_PROMPT_TIMEOUT_S,
            hostkey_policy: HostKeyPolicy::Ask,
            login_command: String::new(),
            encoding: DEFAULT_ENCODING.to_owned(),
            term_type: DEFAULT_TERM_TYPE.to_owned(),
            scrollback_lines: DEFAULT_SCROLLBACK_LINES,
            listen_addr: DEFAULT_LISTEN_ADDR.to_owned(),
        }
    }
}

/// 一条连接建会话时用到的全部有效值。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EffectiveConnection {
    /// 建连超时
    pub connect_timeout: Duration,
    /// 保活间隔；`None` 表示关闭保活
    pub keepalive: Option<Duration>,
    /// 静默判定周期
    pub keepalive_silent_cycles: u32,
    /// 质询等待上限
    pub auth_prompt_timeout: Duration,
    /// 未知主机策略
    pub hostkey_policy: HostKeyPolicy,
    /// 登录后命令；空串表示不执行
    pub login_command: Option<String>,
    /// 私钥路径；`None` 表示按默认位置发现
    pub key_path: Option<String>,
    /// 编码，首版恒为 UTF-8
    pub encoding: String,
    /// `TERM` 类型
    pub term_type: String,
    /// 回滚行数，已按首版上限夹取
    pub scrollback_lines: u32,
    /// 转发监听地址
    pub listen_addr: String,
}

/// 求一条连接的有效值。
///
/// `globals` 提供全局键取值；连接级覆盖项优先。所有数值都按配置键表夹到合法区间，
/// 越界时记一条 warn 而不报错——会话仍按边界值建立。
pub fn resolve_connection(
    connection: &Connection,
    globals: &GlobalSessionDefaults,
) -> EffectiveConnection {
    let overrides = &connection.overrides;
    let label = connection.id.as_str();

    let timeout_s = clamp_u32(
        overrides
            .connect_timeout_s
            .unwrap_or(globals.connect_timeout_s),
        CONNECT_TIMEOUT_MIN_S,
        CONNECT_TIMEOUT_MAX_S,
        "conn.timeout_s",
        label,
    );
    let keepalive_s = clamp_u32(
        overrides.keepalive_s.unwrap_or(globals.keepalive_s),
        0,
        KEEPALIVE_MAX_S,
        "conn.keepalive_s",
        label,
    );
    let silent_cycles = clamp_u32(
        overrides
            .keepalive_silent_cycles
            .unwrap_or(globals.keepalive_silent_cycles),
        KEEPALIVE_SILENT_CYCLES_MIN,
        KEEPALIVE_SILENT_CYCLES_MAX,
        "conn.keepalive_silent_cycles",
        label,
    );
    let prompt_timeout_s = clamp_u32(
        overrides
            .auth_prompt_timeout_s
            .unwrap_or(globals.auth_prompt_timeout_s),
        AUTH_PROMPT_TIMEOUT_MIN_S,
        AUTH_PROMPT_TIMEOUT_MAX_S,
        "conn.auth_prompt_timeout_s",
        label,
    );
    let scrollback = clamp_u32(
        overrides
            .scrollback_lines
            .unwrap_or(globals.scrollback_lines),
        SCROLLBACK_MIN_LINES,
        SCROLLBACK_MAX_LINES,
        "term.scrollback",
        label,
    )
    .min(SCROLLBACK_CAP_LINES);

    let encoding = pick_encoding(
        overrides.encoding.as_deref().unwrap_or(&globals.encoding),
        label,
    );
    let term_type = pick_text(
        overrides.term_type.as_deref().unwrap_or(&globals.term_type),
        DEFAULT_TERM_TYPE,
    );
    let login_command = pick_text(
        overrides
            .login_command
            .as_deref()
            .unwrap_or(&globals.login_command),
        "",
    );
    let listen_addr = pick_text(
        overrides
            .listen_addr
            .as_deref()
            .unwrap_or(&globals.listen_addr),
        DEFAULT_LISTEN_ADDR,
    );
    let key_path = resolve_key_path(overrides, connection);

    EffectiveConnection {
        connect_timeout: Duration::from_secs(u64::from(timeout_s)),
        keepalive: if keepalive_s == 0 {
            None
        } else {
            Some(Duration::from_secs(u64::from(keepalive_s)))
        },
        keepalive_silent_cycles: silent_cycles,
        auth_prompt_timeout: Duration::from_secs(u64::from(prompt_timeout_s)),
        hostkey_policy: overrides.hostkey_policy.unwrap_or(globals.hostkey_policy),
        login_command: if login_command.is_empty() {
            None
        } else {
            Some(login_command)
        },
        key_path,
        encoding,
        term_type,
        scrollback_lines: scrollback,
        listen_addr,
    }
}

fn resolve_key_path(overrides: &ConnectionOverrides, connection: &Connection) -> Option<String> {
    let candidate = overrides
        .key_path
        .as_deref()
        .or(connection.auth.key_path.as_deref())?;
    let trimmed = candidate.trim();
    if trimmed.is_empty() {
        return None;
    }
    Some(trimmed.to_owned())
}

fn clamp_u32(value: u32, min: u32, max: u32, key: &str, connection: &str) -> u32 {
    let clamped = value.clamp(min, max);
    if clamped != value {
        tracing::warn!(
            config_key = key,
            connection,
            value,
            clamped,
            "配置值越界，已夹到边界"
        );
    }
    clamped
}

fn pick_encoding(value: &str, connection: &str) -> String {
    if SUPPORTED_ENCODINGS.contains(&value) {
        return value.to_owned();
    }
    tracing::warn!(
        config_key = "term.encoding",
        connection,
        value,
        fallback = DEFAULT_ENCODING,
        "首版只支持 UTF-8，已回退默认编码"
    );
    DEFAULT_ENCODING.to_owned()
}

fn pick_text(value: &str, fallback: &str) -> String {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return fallback.to_owned();
    }
    trimmed.to_owned()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::{AuthConfig, AuthKind};

    fn connection(overrides: ConnectionOverrides) -> Connection {
        Connection {
            id: "c1".to_owned(),
            name: "web".to_owned(),
            host: "example.com".to_owned(),
            port: 22,
            user: "root".to_owned(),
            auth: AuthConfig {
                kind: AuthKind::Password,
                password_ref: None,
                key_path: None,
                passphrase_ref: None,
                remember: false,
            },
            group_id: None,
            color: None,
            note: None,
            tunnels: Vec::new(),
            overrides,
            order: 0,
            created_at: 0,
            updated_at: 0,
            last_used_at: None,
        }
    }

    #[test]
    fn should_use_builtin_defaults_when_nothing_is_set() {
        let effective = resolve_connection(
            &connection(ConnectionOverrides::default()),
            &GlobalSessionDefaults::default(),
        );
        assert_eq!(effective.connect_timeout, Duration::from_secs(10));
        assert_eq!(effective.keepalive, Some(Duration::from_secs(60)));
        assert_eq!(effective.keepalive_silent_cycles, 3);
        assert_eq!(effective.auth_prompt_timeout, Duration::from_secs(120));
        assert_eq!(effective.hostkey_policy, HostKeyPolicy::Ask);
        assert_eq!(effective.encoding, "UTF-8");
        assert_eq!(effective.term_type, "xterm-256color");
        assert_eq!(effective.scrollback_lines, 100_000);
        assert_eq!(effective.listen_addr, "127.0.0.1");
        assert!(effective.login_command.is_none());
        assert!(effective.key_path.is_none());
    }

    #[test]
    fn should_prefer_connection_overrides_over_globals() {
        let overrides = ConnectionOverrides {
            connect_timeout_s: Some(30),
            keepalive_s: Some(0),
            keepalive_silent_cycles: Some(5),
            auth_prompt_timeout_s: Some(300),
            hostkey_policy: Some(HostKeyPolicy::Strict),
            login_command: Some("cd /srv".to_owned()),
            term_type: Some("screen-256color".to_owned()),
            scrollback_lines: Some(5_000),
            listen_addr: Some("0.0.0.0".to_owned()),
            ..ConnectionOverrides::default()
        };
        let effective =
            resolve_connection(&connection(overrides), &GlobalSessionDefaults::default());
        assert_eq!(effective.connect_timeout, Duration::from_secs(30));
        assert_eq!(effective.keepalive, None, "0 秒表示关闭保活");
        assert_eq!(effective.keepalive_silent_cycles, 5);
        assert_eq!(effective.auth_prompt_timeout, Duration::from_secs(300));
        assert_eq!(effective.hostkey_policy, HostKeyPolicy::Strict);
        assert_eq!(effective.login_command.as_deref(), Some("cd /srv"));
        assert_eq!(effective.term_type, "screen-256color");
        assert_eq!(effective.scrollback_lines, 5_000);
        assert_eq!(effective.listen_addr, "0.0.0.0");
    }

    #[test]
    fn should_clamp_out_of_range_values() {
        let overrides = ConnectionOverrides {
            connect_timeout_s: Some(999),
            keepalive_s: Some(9_999),
            keepalive_silent_cycles: Some(0),
            auth_prompt_timeout_s: Some(1),
            scrollback_lines: Some(9_000_000),
            ..ConnectionOverrides::default()
        };
        let effective =
            resolve_connection(&connection(overrides), &GlobalSessionDefaults::default());
        assert_eq!(effective.connect_timeout, Duration::from_secs(120));
        assert_eq!(effective.keepalive, Some(Duration::from_secs(600)));
        assert_eq!(effective.keepalive_silent_cycles, 1);
        assert_eq!(effective.auth_prompt_timeout, Duration::from_secs(30));
        assert_eq!(effective.scrollback_lines, SCROLLBACK_CAP_LINES);
    }

    #[test]
    fn should_fall_back_to_utf8_for_unsupported_encoding() {
        let overrides = ConnectionOverrides {
            encoding: Some("GBK".to_owned()),
            ..ConnectionOverrides::default()
        };
        let effective =
            resolve_connection(&connection(overrides), &GlobalSessionDefaults::default());
        assert_eq!(effective.encoding, DEFAULT_ENCODING);
    }

    #[test]
    fn should_prefer_override_key_path_over_auth_key_path() {
        let mut base = connection(ConnectionOverrides {
            key_path: Some("D:/keys/id_ed25519".to_owned()),
            ..ConnectionOverrides::default()
        });
        base.auth.key_path = Some("D:/other/id_rsa".to_owned());
        let effective = resolve_connection(&base, &GlobalSessionDefaults::default());
        assert_eq!(effective.key_path.as_deref(), Some("D:/keys/id_ed25519"));

        let mut only_auth = connection(ConnectionOverrides::default());
        only_auth.auth.key_path = Some("D:/other/id_rsa".to_owned());
        let effective = resolve_connection(&only_auth, &GlobalSessionDefaults::default());
        assert_eq!(effective.key_path.as_deref(), Some("D:/other/id_rsa"));
    }

    #[test]
    fn should_treat_blank_text_as_unset() {
        let overrides = ConnectionOverrides {
            login_command: Some("   ".to_owned()),
            term_type: Some(String::new()),
            listen_addr: Some("  ".to_owned()),
            key_path: Some("  ".to_owned()),
            ..ConnectionOverrides::default()
        };
        let effective =
            resolve_connection(&connection(overrides), &GlobalSessionDefaults::default());
        assert!(effective.login_command.is_none());
        assert_eq!(effective.term_type, DEFAULT_TERM_TYPE);
        assert_eq!(effective.listen_addr, DEFAULT_LISTEN_ADDR);
        assert!(effective.key_path.is_none());
    }
}
