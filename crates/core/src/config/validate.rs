//! 连接库校验（CMP-011）。
//!
//! Ref: DD-0001 4.1.5 关键流程第 3 条、7.3 TP-001/TP-005/TP-006
//!
//! 校验拒绝整份写入，错误带字段路径：`AppError.hint_ref` 为 `conn.<字段>` 或
//! `group.<字段>`，前端据此高亮对应输入框；全部问题按行写进 `detail`，只进日志。

use std::collections::HashSet;

use crate::error::{AppError, ErrorCode};

use super::effective::DEFAULT_ENCODING;
use super::model::{Connection, ConnectionsFile, Group, TunnelKind};
use super::{
    AUTH_PROMPT_TIMEOUT_MAX_S, AUTH_PROMPT_TIMEOUT_MIN_S, CONNECT_TIMEOUT_MAX_S,
    CONNECT_TIMEOUT_MIN_S, KEEPALIVE_MAX_S, KEEPALIVE_SILENT_CYCLES_MAX,
    KEEPALIVE_SILENT_CYCLES_MIN, SCROLLBACK_MAX_LINES, SCROLLBACK_MIN_LINES,
};

/// 收集字段级错误，最后一次性转成 `AppError`。
#[derive(Default)]
pub(crate) struct Fields {
    items: Vec<(String, String)>,
}

impl Fields {
    /// 记录一个字段错误。`field` 是不带前缀的路径，如 `port`、`tunnels[0].bind_port`。
    pub fn push(&mut self, field: impl Into<String>, message: impl Into<String>) {
        self.items.push((field.into(), message.into()));
    }

    fn into_result(self, code: ErrorCode, prefix: &str) -> Result<(), AppError> {
        let Some((first_field, first_message)) = self.items.first() else {
            return Ok(());
        };
        let fields: Vec<&str> = self.items.iter().map(|(field, _)| field.as_str()).collect();
        let detail: Vec<String> = self
            .items
            .iter()
            .map(|(field, message)| format!("{prefix}.{field}: {message}"))
            .collect();
        Err(AppError::new(code)
            .with_hint(format!("请检查：{}", fields.join("、")))
            .with_hint_ref(format!("{prefix}.{first_field}"))
            .with_detail(detail.join("; "))
            .with_message(first_message.clone()))
    }
}

/// 连接条目校验。`data` 提供同组重名与分组存在性判定。
pub fn connection(data: &ConnectionsFile, conn: &Connection) -> Result<(), AppError> {
    let mut fields = Fields::default();
    check_connection(data, conn, &mut fields);
    fields.into_result(ErrorCode::CfgEntryInvalid, "conn")
}

fn check_connection(data: &ConnectionsFile, conn: &Connection, fields: &mut Fields) {
    if conn.name.trim().is_empty() {
        fields.push("name", "名称不能为空");
    }
    if let Some(other) = duplicate_name(data, conn) {
        fields.push("name", format!("同一分组内已有同名连接「{}」", other));
    }
    if conn.host.trim().is_empty() {
        fields.push("host", "主机不能为空");
    } else if conn.host.trim().chars().count() > 253 {
        fields.push("host", "主机名长度超过 253 个字符");
    }
    check_port(conn.port, "port", fields);
    if conn.user.trim().is_empty() {
        fields.push("user", "用户名不能为空");
    }
    if let Some(group_id) = &conn.group_id {
        if !data.groups.iter().any(|group| &group.id == group_id) {
            fields.push("group_id", "所选分组不存在");
        }
    }
    if let Some(color) = &conn.color {
        if !is_hex_color(color) {
            fields.push("color", "颜色必须是 #rgb 或 #rrggbb 形式");
        }
    }
    if conn.auth.kind == super::model::AuthKind::Password && conn.auth.remember {
        // 记住密码时引用可以稍后由凭据服务补齐，这里只拒绝显式空串
        if conn.auth.password_ref.as_deref() == Some("") {
            fields.push("auth.password_ref", "密码引用不能是空字符串");
        }
    }
    check_overrides(conn, fields);
    check_tunnels(conn, fields);
}

fn check_overrides(conn: &Connection, fields: &mut Fields) {
    let overrides = &conn.overrides;
    if let Some(value) = overrides.connect_timeout_s {
        if !(CONNECT_TIMEOUT_MIN_S..=CONNECT_TIMEOUT_MAX_S).contains(&value) {
            fields.push("overrides.connect_timeout_s", "连接超时取 3 至 120 秒");
        }
    }
    if let Some(value) = overrides.keepalive_s {
        if value > KEEPALIVE_MAX_S {
            fields.push("overrides.keepalive_s", "保活间隔取 0 至 600 秒");
        }
    }
    if let Some(value) = overrides.keepalive_silent_cycles {
        if !(KEEPALIVE_SILENT_CYCLES_MIN..=KEEPALIVE_SILENT_CYCLES_MAX).contains(&value) {
            fields.push(
                "overrides.keepalive_silent_cycles",
                "静默判定周期取 1 至 10 个周期",
            );
        }
    }
    if let Some(value) = overrides.auth_prompt_timeout_s {
        if !(AUTH_PROMPT_TIMEOUT_MIN_S..=AUTH_PROMPT_TIMEOUT_MAX_S).contains(&value) {
            fields.push(
                "overrides.auth_prompt_timeout_s",
                "质询等待上限取 30 至 600 秒",
            );
        }
    }
    if let Some(value) = overrides.scrollback_lines {
        if !(SCROLLBACK_MIN_LINES..=SCROLLBACK_MAX_LINES).contains(&value) {
            fields.push("overrides.scrollback_lines", "回滚行数取 1000 至 1000000");
        }
    }
    if let Some(value) = &overrides.encoding {
        if value != DEFAULT_ENCODING {
            fields.push("overrides.encoding", "首版只支持 UTF-8 编码");
        }
    }
    if let Some(value) = &overrides.term_type {
        if value.trim().is_empty() {
            fields.push("overrides.term_type", "TERM 类型不能为空");
        }
    }
    if let Some(value) = &overrides.listen_addr {
        if value.trim().is_empty() {
            fields.push("overrides.listen_addr", "监听地址不能为空");
        }
    }
    if let Some(value) = &overrides.login_command {
        if value.chars().count() > 4096 {
            fields.push("overrides.login_command", "登录后命令超过 4096 个字符");
        }
    }
}

fn check_tunnels(conn: &Connection, fields: &mut Fields) {
    let mut seen: HashSet<(TunnelKind, String, u32)> = HashSet::new();
    for (index, rule) in conn.tunnels.iter().enumerate() {
        let bind_prefix = format!("tunnels[{index}].bind_port");
        check_port(rule.bind_port, &bind_prefix, fields);
        if rule.bind_addr.trim().is_empty() {
            fields.push(format!("tunnels[{index}].bind_addr"), "监听地址不能为空");
        }
        if !seen.insert((rule.kind, rule.bind_addr.clone(), rule.bind_port)) {
            fields.push(
                bind_prefix,
                format!("与前面规则重复：监听 {}:{}", rule.bind_addr, rule.bind_port),
            );
        }
        if matches!(rule.kind, TunnelKind::Local | TunnelKind::Remote) {
            match rule.target_host.as_deref() {
                Some(host) if !host.trim().is_empty() => {}
                _ => fields.push(format!("tunnels[{index}].target_host"), "目标主机不能为空"),
            }
            match rule.target_port {
                Some(port) => check_port(port, &format!("tunnels[{index}].target_port"), fields),
                None => fields.push(format!("tunnels[{index}].target_port"), "目标端口不能为空"),
            }
        }
    }
}

/// 端口范围 1 至 65535。
fn check_port(port: u32, field: &str, fields: &mut Fields) {
    if port == 0 || port > 65_535 {
        fields.push(field, format!("端口 {port} 越界，取 1 至 65535"));
    }
}

fn duplicate_name<'a>(data: &'a ConnectionsFile, conn: &Connection) -> Option<&'a str> {
    let name = conn.name.trim().to_lowercase();
    data.connections
        .iter()
        .filter(|other| other.id != conn.id)
        .filter(|other| other.group_id == conn.group_id)
        .find(|other| other.name.trim().to_lowercase() == name)
        .map(|other| other.name.as_str())
}

fn is_hex_color(value: &str) -> bool {
    let Some(hex) = value.strip_prefix('#') else {
        return false;
    };
    matches!(hex.len(), 3 | 6) && hex.chars().all(|ch| ch.is_ascii_hexdigit())
}

/// 分组校验：名称非空、同级不重名、父级存在、不成环。
pub fn group(data: &ConnectionsFile, group: &Group) -> Result<(), AppError> {
    let mut fields = Fields::default();
    if group.name.trim().is_empty() {
        fields.push("name", "分组名不能为空");
    } else if group.name.chars().count() > 60 {
        fields.push("name", "分组名超过 60 个字符");
    }
    if let Some(parent_id) = &group.parent_id {
        if !data.groups.iter().any(|other| &other.id == parent_id) {
            fields.push("parent_id", "父分组不存在");
        }
    }
    let name = group.name.trim().to_lowercase();
    let duplicate = data
        .groups
        .iter()
        .filter(|other| other.id != group.id)
        .filter(|other| other.parent_id == group.parent_id)
        .find(|other| other.name.trim().to_lowercase() == name);
    if let Some(other) = duplicate {
        fields.push("name", format!("同级已有同名分组「{}」", other.name));
    }
    if let Some(parent_id) = &group.parent_id {
        if reaches(data, parent_id, &group.id) {
            fields.push("parent_id", "不能把分组移动到自己的子孙下");
        }
    }
    fields.into_result(ErrorCode::CfgGroupInvalid, "group")
}

/// 从 `start` 沿父链上溯，是否会遇到 `target`。
fn reaches(data: &ConnectionsFile, start: &str, target: &str) -> bool {
    let mut current = Some(start.to_owned());
    let mut guard = 0usize;
    while let Some(id) = current {
        if id == target {
            return true;
        }
        guard += 1;
        if guard > data.groups.len() + 1 {
            // 存量文件已含环：视为不可移动，避免死循环
            return true;
        }
        current = data
            .groups
            .iter()
            .find(|group| group.id == id)
            .and_then(|group| group.parent_id.clone());
    }
    false
}

/// 规范化可安全修正的输入：去首尾空白、补默认监听地址、`remember=false` 清引用。
pub fn normalize(conn: &mut Connection) {
    conn.name = conn.name.trim().to_owned();
    conn.host = conn.host.trim().to_owned();
    conn.user = conn.user.trim().to_owned();
    if let Some(color) = &conn.color {
        conn.color = Some(color.trim().to_owned());
    }
    if let Some(note) = &conn.note {
        conn.note = Some(note.trim_end().to_owned());
    }
    if !conn.auth.remember {
        conn.auth.password_ref = None;
        conn.auth.passphrase_ref = None;
    }
    for rule in &mut conn.tunnels {
        if rule.bind_addr.trim().is_empty() {
            rule.bind_addr = "127.0.0.1".to_owned();
        } else {
            rule.bind_addr = rule.bind_addr.trim().to_owned();
        }
        if let Some(host) = &rule.target_host {
            rule.target_host = Some(host.trim().to_owned());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::model::{AuthConfig, ConnectionOverrides};

    fn base_conn(name: &str, port: u32) -> Connection {
        Connection {
            id: "c1".to_owned(),
            name: name.to_owned(),
            host: "example.com".to_owned(),
            port,
            user: "root".to_owned(),
            auth: AuthConfig::default(),
            group_id: None,
            color: None,
            note: None,
            tunnels: Vec::new(),
            overrides: ConnectionOverrides::default(),
            order: 0,
            created_at: 0,
            updated_at: 0,
            last_used_at: None,
        }
    }

    fn empty_file(conns: Vec<Connection>) -> ConnectionsFile {
        ConnectionsFile {
            schema_version: super::super::model::CURRENT_SCHEMA_VERSION,
            groups: Vec::new(),
            connections: conns,
        }
    }

    #[test]
    fn should_accept_boundary_ports() {
        for port in [1, 22, 65_535] {
            let conn = base_conn("a", port);
            assert!(
                connection(&empty_file(vec![conn.clone()]), &conn).is_ok(),
                "端口 {port} 应通过"
            );
        }
    }

    #[test]
    fn should_reject_port_zero_and_overflow() {
        for port in [0, 65_536] {
            let conn = base_conn("a", port);
            let error = connection(&empty_file(vec![conn.clone()]), &conn).expect_err("应拒绝");
            assert_eq!(error.code, "E-CFG-004");
            assert_eq!(error.hint_ref.as_deref(), Some("conn.port"));
        }
    }

    #[test]
    fn should_reject_duplicate_name_in_same_group() {
        let first = base_conn("web", 22);
        let mut second = base_conn(" Web ", 22);
        second.id = "c2".to_owned();
        let data = empty_file(vec![first.clone()]);
        let error = connection(&data, &second).expect_err("应拒绝重名");
        assert!(error.message.contains("web"), "错误应指出冲突连接");
    }

    #[test]
    fn should_allow_same_name_in_different_groups() {
        let mut first = base_conn("web", 22);
        first.group_id = Some("g1".to_owned());
        let mut second = base_conn("web", 22);
        second.id = "c2".to_owned();
        second.group_id = Some("g2".to_owned());
        let mut data = empty_file(vec![first]);
        data.groups.push(Group {
            id: "g1".to_owned(),
            name: "一".to_owned(),
            parent_id: None,
            order: 0,
            collapsed: false,
        });
        data.groups.push(Group {
            id: "g2".to_owned(),
            name: "二".to_owned(),
            parent_id: None,
            order: 1,
            collapsed: false,
        });
        assert!(connection(&data, &second).is_ok());
    }

    #[test]
    fn should_reject_duplicate_tunnel_triple() {
        let mut conn = base_conn("a", 22);
        conn.tunnels = vec![
            crate::config::model::TunnelRule {
                id: "t1".to_owned(),
                kind: TunnelKind::Local,
                bind_addr: "127.0.0.1".to_owned(),
                bind_port: 8080,
                target_host: Some("db".to_owned()),
                target_port: Some(5432),
                enabled: true,
            },
            crate::config::model::TunnelRule {
                id: "t2".to_owned(),
                kind: TunnelKind::Local,
                bind_addr: "127.0.0.1".to_owned(),
                bind_port: 8080,
                target_host: Some("db".to_owned()),
                target_port: Some(5432),
                enabled: true,
            },
        ];
        let error = connection(&empty_file(vec![conn.clone()]), &conn).expect_err("应拒绝");
        assert_eq!(error.hint_ref.as_deref(), Some("conn.tunnels[1].bind_port"));
    }

    #[test]
    fn should_reject_group_cycle() {
        let data = ConnectionsFile {
            schema_version: 1,
            groups: vec![
                Group {
                    id: "a".to_owned(),
                    name: "A".to_owned(),
                    parent_id: None,
                    order: 0,
                    collapsed: false,
                },
                Group {
                    id: "b".to_owned(),
                    name: "B".to_owned(),
                    parent_id: Some("a".to_owned()),
                    order: 0,
                    collapsed: false,
                },
            ],
            connections: Vec::new(),
        };
        let mut moving = data.groups[0].clone();
        moving.parent_id = Some("b".to_owned());
        let error = group(&data, &moving).expect_err("应拒绝成环");
        assert_eq!(error.code, "E-CFG-005");
    }

    #[test]
    fn should_reject_non_utf8_encoding() {
        let mut conn = base_conn("a", 22);
        conn.overrides.encoding = Some("GBK".to_owned());
        let error = connection(&empty_file(vec![conn.clone()]), &conn).expect_err("应拒绝 GBK");
        assert_eq!(error.hint_ref.as_deref(), Some("conn.overrides.encoding"));
    }

    #[test]
    fn should_accept_utf8_encoding() {
        let mut conn = base_conn("a", 22);
        conn.overrides.encoding = Some(DEFAULT_ENCODING.to_owned());
        assert!(connection(&empty_file(vec![conn.clone()]), &conn).is_ok());
    }

    #[test]
    fn should_normalize_input() {
        let mut conn = base_conn("  web  ", 22);
        conn.auth.remember = false;
        conn.auth.password_ref = Some("old".to_owned());
        conn.tunnels.push(crate::config::model::TunnelRule {
            id: "t".to_owned(),
            kind: TunnelKind::Local,
            bind_addr: "  ".to_owned(),
            bind_port: 8080,
            target_host: Some(" db ".to_owned()),
            target_port: Some(5432),
            enabled: true,
        });
        normalize(&mut conn);
        assert_eq!(conn.name, "web");
        assert_eq!(conn.auth.password_ref, None);
        assert_eq!(conn.tunnels[0].bind_addr, "127.0.0.1");
        assert_eq!(conn.tunnels[0].target_host.as_deref(), Some("db"));
    }
}
