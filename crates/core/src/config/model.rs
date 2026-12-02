//! 连接库与快捷命令数据模型（CMP-011）。
//!
//! Ref: DD-0001 3.1「领域模型」、3.4「标识与不变量」、6.3「连接级覆盖项」
//! Ref: TASK-0024 / FR-025（`QuickCommand`、`SnippetsFile` 模型与 ts-rs 导出）
//!
//! 模型是唯一真相：`connections.json`、`cfg_read` 的返回值与生成的 TS 类型都来自这里。
//! 字段名与配置键一致，序列化后的键名不得改写。

use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// `connections.json` 的当前结构版本。字段增删必须升版本并在 `migrate` 里补迁移。
pub const CURRENT_SCHEMA_VERSION: u32 = 1;

/// 连接库文件载荷。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct ConnectionsFile {
    /// 结构版本；缺失按 0 处理
    pub schema_version: u32,
    /// 分组，父子关系由 `parent_id` 表达
    pub groups: Vec<Group>,
    /// 连接条目
    pub connections: Vec<Connection>,
}

/// `cfg_read` 的出参：配置快照。S2 只含连接域，其余域随对应切片追加。
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct ConfigSnapshot {
    /// 结构版本
    pub schema_version: u32,
    /// 分组
    pub groups: Vec<Group>,
    /// 连接
    pub connections: Vec<Connection>,
}

impl From<&ConnectionsFile> for ConfigSnapshot {
    fn from(file: &ConnectionsFile) -> Self {
        Self {
            schema_version: file.schema_version,
            groups: file.groups.clone(),
            connections: file.connections.clone(),
        }
    }
}

/// 分组。层级不限，同一父级下名称不重复。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Group {
    /// UUIDv4
    pub id: String,
    /// 分组名，非空
    pub name: String,
    /// 父分组；`None` 为根级
    pub parent_id: Option<String>,
    /// 同级排序，从 0 起连续
    #[ts(type = "number")]
    pub order: i64,
    /// 树中是否折叠；只影响显示
    #[serde(default)]
    pub collapsed: bool,
}

/// 认证方式。配置里只存引用，不存密文。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export)]
pub enum AuthKind {
    /// 密码
    Password,
    /// 公钥
    PublicKey,
}

/// 连接的认证配置。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct AuthConfig {
    /// 认证方式
    pub kind: AuthKind,
    /// 密码在凭据服务里的引用；`remember=false` 时为空
    #[serde(default)]
    pub password_ref: Option<String>,
    /// 私钥路径；空表示按默认位置发现
    #[serde(default)]
    pub key_path: Option<String>,
    /// 私钥口令的凭据引用
    #[serde(default)]
    pub passphrase_ref: Option<String>,
    /// 是否记住密码
    #[serde(default)]
    pub remember: bool,
}

impl Default for AuthConfig {
    fn default() -> Self {
        Self {
            kind: AuthKind::Password,
            password_ref: None,
            key_path: None,
            passphrase_ref: None,
            remember: false,
        }
    }
}

/// 隧道类型。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export)]
pub enum TunnelKind {
    /// 本地转发
    Local,
    /// 远程转发
    Remote,
    /// 动态转发（SOCKS5）
    Dynamic,
}

/// 一条转发规则。同一连接内 `kind + bind_addr + bind_port` 唯一。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct TunnelRule {
    /// UUIDv4
    pub id: String,
    /// 类型
    pub kind: TunnelKind,
    /// 监听地址，缺省 `127.0.0.1`
    pub bind_addr: String,
    /// 监听端口，1 至 65535
    pub bind_port: u32,
    /// 目标主机；动态转发可为空
    #[serde(default)]
    pub target_host: Option<String>,
    /// 目标端口；动态转发可为空
    #[serde(default)]
    pub target_port: Option<u32>,
    /// 是否启用
    #[serde(default = "default_enabled")]
    pub enabled: bool,
}

const fn default_enabled() -> bool {
    true
}

/// 主机密钥策略。不提供「自动接受」档位。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export)]
pub enum HostKeyPolicy {
    /// 未知主机询问
    Ask,
    /// 未知即拒
    Strict,
}

/// 连接级覆盖项：只有这 12 项可按连接覆盖，`None` 表示继承全局。
///
/// 序列化时省略 `None`，不写默认值；读取时按「连接值 → 全局值 → 内置默认」求有效值。
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct ConnectionOverrides {
    /// 连接超时（秒），3 至 120；对应 `conn.timeout_s`
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub connect_timeout_s: Option<u32>,
    /// 空闲保活间隔（秒），0 至 600，0 为关闭；对应 `conn.keepalive_s`
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub keepalive_s: Option<u32>,
    /// 静默判定周期，1 至 10；对应 `conn.keepalive_silent_cycles`
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub keepalive_silent_cycles: Option<u32>,
    /// 登录后执行；对应 `conn.login_command`
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub login_command: Option<String>,
    /// 私钥文件；无全局键，仅连接级
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub key_path: Option<String>,
    /// 质询等待上限（秒），30 至 600；对应 `conn.auth_prompt_timeout_s`
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub auth_prompt_timeout_s: Option<u32>,
    /// 主机密钥策略；对应 `conn.hostkey_policy`
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub hostkey_policy: Option<HostKeyPolicy>,
    /// 密码保存；对应 `conn.save_password_default`
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub save_password: Option<bool>,
    /// 编码；对应 `term.encoding`
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub encoding: Option<String>,
    /// `TERM` 类型；对应 `term.term_type`
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub term_type: Option<String>,
    /// 回滚行数，1000 至 1000000；对应 `term.scrollback`
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub scrollback_lines: Option<u32>,
    /// 转发监听地址；对应 `tun.listen_addr`
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub listen_addr: Option<String>,
}

/// 连接条目。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Connection {
    /// UUIDv4；新建时由核心层生成
    pub id: String,
    /// 显示名，非空；同一分组内不重名
    pub name: String,
    /// 主机名或地址，非空
    pub host: String,
    /// 端口，1 至 65535；用 `u32` 承载以便字段级校验拒绝 65536
    pub port: u32,
    /// 登录用户名
    pub user: String,
    /// 认证配置
    pub auth: AuthConfig,
    /// 所属分组；`None` 为根级
    #[serde(default)]
    pub group_id: Option<String>,
    /// 标签颜色，形如 `#4c9aff`
    #[serde(default)]
    pub color: Option<String>,
    /// 备注
    #[serde(default)]
    pub note: Option<String>,
    /// 转发规则
    #[serde(default)]
    pub tunnels: Vec<TunnelRule>,
    /// 连接级覆盖项
    #[serde(default)]
    pub overrides: ConnectionOverrides,
    /// 同一分组内的排序，从 0 起连续（DD 3.4 集合顺序）
    #[serde(default)]
    #[ts(type = "number")]
    pub order: i64,
    /// 创建时间，UTC 毫秒；由核心层写入，客户端传值会被覆盖
    #[serde(default)]
    #[ts(type = "number")]
    pub created_at: i64,
    /// 最近修改时间，UTC 毫秒；由核心层写入，客户端传值会被覆盖
    #[serde(default)]
    #[ts(type = "number")]
    pub updated_at: i64,
    /// 最近使用时间，UTC 毫秒；从未使用为 `None`
    #[serde(default)]
    #[ts(type = "number | null")]
    pub last_used_at: Option<i64>,
}

/// 连接清单行。列表只回传界面需要的字段，编辑回填走 `conn_get`。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
pub struct ConnectionView {
    /// 连接标识
    pub id: String,
    /// 显示名
    pub name: String,
    /// 主机
    pub host: String,
    /// 端口
    pub port: u32,
    /// 用户名
    pub user: String,
    /// 所属分组
    pub group_id: Option<String>,
    /// 颜色
    pub color: Option<String>,
    /// 认证方式，列表用于显示图标语义
    pub auth_kind: AuthKind,
    /// 已启用隧道条数
    pub tunnel_count: u32,
    /// 同一分组内的排序，列表按此再按名称排序
    #[ts(type = "number")]
    pub order: i64,
    /// 最近修改时间
    #[ts(type = "number")]
    pub updated_at: i64,
    /// 最近使用时间
    #[ts(type = "number | null")]
    pub last_used_at: Option<i64>,
}

impl ConnectionView {
    /// 由连接条目投影出清单行。
    pub fn from_connection(conn: &Connection) -> Self {
        Self {
            id: conn.id.clone(),
            name: conn.name.clone(),
            host: conn.host.clone(),
            port: conn.port,
            user: conn.user.clone(),
            group_id: conn.group_id.clone(),
            color: conn.color.clone(),
            auth_kind: conn.auth.kind,
            tunnel_count: conn
                .tunnels
                .iter()
                .filter(|rule| rule.enabled)
                .count()
                .try_into()
                .unwrap_or(u32::MAX),
            order: conn.order,
            updated_at: conn.updated_at,
            last_used_at: conn.last_used_at,
        }
    }
}

/// `conn:changed` 的变更类型（API-073）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "kebab-case")]
#[ts(export)]
pub enum ConnChangeKind {
    /// 新建连接
    Created,
    /// 修改连接
    Updated,
    /// 删除连接
    Deleted,
    /// 移动连接
    Moved,
    /// 新建分组
    GroupCreated,
    /// 重命名分组
    GroupRenamed,
    /// 删除分组
    GroupDeleted,
    /// 移动分组
    GroupMoved,
}

/// `conn:changed` 的载荷：变更类型与受影响标识。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
pub struct ConnChanged {
    /// 变更类型
    pub change: ConnChangeKind,
    /// 受影响的连接或分组标识
    pub ids: Vec<String>,
}

/// 凭据类型（CMP-012）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export)]
pub enum CredentialKind {
    /// 登录密码
    Password,
    /// 私钥口令
    Passphrase,
}

/// 快捷键作用域；同一作用域内的组合键才互相冲突。
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export)]
pub enum BindingScope {
    /// 全局
    #[default]
    Global,
    /// 窗口
    Window,
    /// 终端聚焦
    Terminal,
    /// 面板聚焦
    Panel,
}

/// 单个动作的用户快捷键绑定。
///
/// `combos` 为空表示「显式不绑定」：运行期不再回落到出厂绑定。
/// 手工编辑时 `action_id` 与 `scope` 可省：前者缺失的条目在加载时丢弃，
/// 后者按 `global` 补齐，缺一个字段不再让整份文件失效。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Keybinding {
    /// 动作标识，形如 `session.close-tab`；缺失时该条在加载时被丢弃
    #[serde(default)]
    pub action_id: String,
    /// 组合键的规范形式，最多 4 个
    #[serde(default)]
    pub combos: Vec<String>,
    /// 动作作用域，冲突检测按它分组；缺失按 `global` 处理
    #[serde(default)]
    pub scope: BindingScope,
}

/// `keybindings.json` 的文件载荷。
///
/// 手工编辑只写动作 ID 与组合键即可：缺 `schema_version` 按 0 处理，
/// 加载后归一为当前版本，下次写入时落盘。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct KeybindingsFile {
    /// 结构版本；缺失按 0 处理
    #[serde(default)]
    pub schema_version: u32,
    /// 用户绑定，按动作各一条
    #[serde(default)]
    pub bindings: Vec<Keybinding>,
}

/// 快捷命令；`danger` 在保存时按危险模式表计算，不读用户输入。
///
/// `content` 按原样保留换行与制表符，读写都不做换行归一；
/// `group` 为空表示未分组，同一分组内名称不重复。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct QuickCommand {
    /// UUIDv4；新建时由核心层生成
    #[serde(default)]
    pub id: String,
    /// 显示名，非空；同一分组内不重名
    #[serde(default)]
    pub name: String,
    /// 命令全文，可多行
    #[serde(default)]
    pub content: String,
    /// 分组名；`None` 为未分组
    #[serde(default)]
    pub group: Option<String>,
    /// 同一分组内的排序，从 0 起连续
    #[serde(default)]
    #[ts(type = "number")]
    pub order: i64,
    /// 是否命中危险模式；保存时重算，不由用户输入
    #[serde(default)]
    pub danger: bool,
}

/// `snippets.json` 的文件载荷。
///
/// 手工编辑只写命令条目即可：缺 `schema_version` 按 0 处理，
/// 加载后重新计算危险标记并归一排序，下次写入时落盘。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct SnippetsFile {
    /// 结构版本；缺失按 0 处理
    #[serde(default)]
    pub schema_version: u32,
    /// 快捷命令
    #[serde(default)]
    pub commands: Vec<QuickCommand>,
}
