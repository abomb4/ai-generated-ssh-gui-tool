//! 统一错误对象 `AppError` 与错误码注册表。
//!
//! Ref: TASK-0004 / DD-0001 6.1「错误码表」、ARCH-0001 8.4「错误码」
//!
//! 表是唯一来源：代码里出现的每个码都必须在此声明，新增码先进设计文档再进本表。
//! `meaning` 只作界面兜底文案——前端按 `code` 查 `locales/zh-CN.json`，缺失时才显示它。

use serde::Serialize;
use ts_rs::TS;

/// 错误类别，取错误码的前缀段。前端按类别选择提示组件（`ipc/errors.ts`）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum ErrorCategory {
    /// 配置读写与迁移
    Cfg,
    /// 凭据与钥匙串
    Cred,
    /// TCP、握手与算法协商
    Net,
    /// 认证与质询
    Auth,
    /// 主机密钥与 known_hosts
    Host,
    /// 端口转发
    Tun,
    /// SFTP 与本地文件
    File,
    /// 命令与通道
    Ipc,
    /// 平台能力与依赖缺失
    Plat,
    /// 内部不变量被破坏
    Intl,
}

macro_rules! define_error_codes {
    ($( $variant:ident = $code:literal, $category:ident, $retryable:literal, $meaning:literal; )+) => {
        /// 错误码。`ALL` 的顺序与设计文档的错误码表一致。
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
        pub enum ErrorCode {
            $( $variant, )+
        }

        impl ErrorCode {
            /// 全部错误码，按设计文档表格顺序排列。
            pub const ALL: &'static [ErrorCode] = &[ $( ErrorCode::$variant, )+ ];

            /// 对外字符串形式，形如 `E-CFG-001`。
            pub const fn as_str(self) -> &'static str {
                match self {
                    $( ErrorCode::$variant => $code, )+
                }
            }

            /// 由错误码前缀推导的类别。
            pub const fn category(self) -> ErrorCategory {
                match self {
                    $( ErrorCode::$variant => ErrorCategory::$category, )+
                }
            }

            /// 是否可恢复；`false` 表示界面不应提供重试入口。
            pub const fn is_retryable(self) -> bool {
                match self {
                    $( ErrorCode::$variant => $retryable, )+
                }
            }

            /// 界面兜底文案；正常路径由前端文案表提供。
            pub const fn meaning(self) -> &'static str {
                match self {
                    $( ErrorCode::$variant => $meaning, )+
                }
            }
        }

        impl std::fmt::Display for ErrorCode {
            fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                formatter.write_str(self.as_str())
            }
        }
    };
}

define_error_codes! {
    CfgMigrationFailed      = "E-CFG-001",  Cfg,  false, "配置迁移失败";
    CfgFileCorrupted        = "E-CFG-002",  Cfg,  true,  "配置文件损坏";
    CfgWriteFailed          = "E-CFG-003",  Cfg,  true,  "配置写入失败";
    CfgEntryInvalid         = "E-CFG-004",  Cfg,  true,  "配置条目无效";
    CfgGroupInvalid         = "E-CFG-005",  Cfg,  true,  "分组结构非法";

    CredVaultUnavailable    = "E-CRED-001", Cred, true,  "钥匙串不可用";
    CredEntryMissing        = "E-CRED-002", Cred, true,  "凭据条目不存在";
    CredDeleteFailed        = "E-CRED-003", Cred, true,  "凭据删除失败";
    CredWriteFailed         = "E-CRED-004", Cred, true,  "凭据写入失败";

    NetRefused              = "E-NET-001",  Net,  true,  "连接被拒绝";
    NetTimeout              = "E-NET-002",  Net,  true,  "连接超时";
    NetResolveFailed        = "E-NET-003",  Net,  true,  "名称解析失败";
    NetHandshakeFailed      = "E-NET-101",  Net,  true,  "握手或 PTY 失败";
    NetNoCommonAlgorithm    = "E-NET-301",  Net,  true,  "无可接受的算法";
    NetDisconnected         = "E-NET-302",  Net,  true,  "连接已断开";

    AuthFailed              = "E-AUTH-001", Auth, true,  "认证失败";
    AuthKeyUnavailable      = "E-AUTH-002", Auth, true,  "私钥不可用";
    AuthPassphraseWrong     = "E-AUTH-003", Auth, true,  "私钥口令错误";
    AuthMethodUnsupported   = "E-AUTH-004", Auth, true,  "认证方式不支持";
    AuthTimeout             = "E-AUTH-201", Auth, true,  "认证超时";
    AuthCancelled           = "E-AUTH-202", Auth, true,  "认证已取消";

    HostKeyUnknown          = "E-HOST-001", Host, true,  "需确认主机指纹";
    HostKeyChanged          = "E-HOST-002", Host, false, "主机密钥已变更";
    HostKeyRevoked          = "E-HOST-003", Host, false, "主机已被吊销";
    HostKeyWriteFailed      = "E-HOST-004", Host, true,  "主机记录写入失败";
    HostKeyDeleteFailed     = "E-HOST-005", Host, true,  "主机记录删除失败";

    TunPortOccupied         = "E-TUN-001",  Tun,  true,  "本地端口被占用";
    TunBindRejected         = "E-TUN-002",  Tun,  true,  "本地绑定被拒";
    TunRemoteRejected       = "E-TUN-003",  Tun,  true,  "远端转发被拒";
    TunSocksNegotiation     = "E-TUN-004",  Tun,  true,  "动态转发协商失败";

    FilePermissionDenied    = "E-FILE-001", File, true,  "远端无权限";
    FileNoSpace             = "E-FILE-002", File, true,  "磁盘空间不足";
    FilePathMissing         = "E-FILE-003", File, true,  "路径不存在";
    FileTargetIsDirectory   = "E-FILE-004", File, true,  "目标是目录";
    FileIoFailed            = "E-FILE-005", File, true,  "文件 IO 错误";
    FileSubsystemUnavailable = "E-FILE-006", File, false, "SFTP 子系统不可用";

    IpcInvalidArgument      = "E-IPC-001",  Ipc,  true,  "命令参数校验失败";
    IpcConsumerStalled      = "E-IPC-002",  Ipc,  true,  "前端消费停滞";
    IpcCommandTimeout       = "E-IPC-003",  Ipc,  true,  "命令超时";
    IpcChannelClosed        = "E-IPC-004",  Ipc,  true,  "通道已关闭";

    PlatWebviewMissing      = "E-PLAT-001", Plat, false, "缺少 WebView2 运行时";
    PlatDataDirNotWritable  = "E-PLAT-002", Plat, true,  "数据目录不可写";
    PlatColdStoreNotWritable = "E-PLAT-201", Plat, true, "冷区文件不可写";
    PlatColdStoreKeyFailed  = "E-PLAT-202", Plat, true,  "冷区密钥初始化失败";
    PlatFontEnumerationFailed = "E-PLAT-203", Plat, true, "字体枚举失败";
    PlatClipboardUnavailable = "E-PLAT-204", Plat, true, "剪贴板不可用";
    PlatBufferAllocationFailed = "E-PLAT-205", Plat, true, "会话缓冲区分配失败";

    IntlInvariantBroken     = "E-INTL-001", Intl, true,  "内部不变量被破坏";
    IntlSessionTaskAborted  = "E-INTL-002", Intl, true,  "会话任务异常终止";
}

/// 对外错误对象。字段与 `ARCH-0001` 8.3 的类型契约一致：
/// 界面只读前六项，`detail` 只进日志。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
pub struct AppError {
    /// 错误码，形如 `E-CFG-002`；必定在错误码表内。
    pub code: String,
    /// 由错误码前缀推导的类别。
    pub category: ErrorCategory,
    /// 兜底文案；前端优先用 `error.<code>.message`。
    pub message: String,
    /// 建议动作；无建议时为 `null`。
    pub hint: Option<Box<str>>,
    /// 建议动作指向的设置项或文档锚点；无指向时为 `null`。
    pub hint_ref: Option<Box<str>>,
    /// 界面是否应提供重试入口。
    pub retryable: bool,
    /// 仅日志可读的内部细节；界面不展示。
    pub detail: Option<Box<str>>,
}

impl AppError {
    /// 按错误码构造，文案取错误码表里的兜底含义。
    pub fn new(code: ErrorCode) -> Self {
        Self {
            code: code.as_str().to_owned(),
            category: code.category(),
            message: code.meaning().to_owned(),
            hint: None,
            hint_ref: None,
            retryable: code.is_retryable(),
            detail: None,
        }
    }

    /// 用更具体的原因替换兜底文案；前端仍优先按 `code` 查文案表。
    #[must_use]
    pub fn with_message(mut self, message: impl Into<String>) -> Self {
        self.message = message.into();
        self
    }

    /// 附加建议动作。
    #[must_use]
    pub fn with_hint(mut self, hint: impl Into<String>) -> Self {
        self.hint = Some(hint.into().into_boxed_str());
        self
    }

    /// 附加建议动作的去处（设置项键名或文档锚点）。
    #[must_use]
    pub fn with_hint_ref(mut self, hint_ref: impl Into<String>) -> Self {
        self.hint_ref = Some(hint_ref.into().into_boxed_str());
        self
    }

    /// 附加只进日志的内部细节。
    #[must_use]
    pub fn with_detail(mut self, detail: impl Into<String>) -> Self {
        self.detail = Some(detail.into().into_boxed_str());
        self
    }
}

impl std::fmt::Display for AppError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(formatter, "{} {}", self.code, self.message)
    }
}

impl std::error::Error for AppError {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn should_expose_unique_codes_when_all_variants_are_listed() {
        let mut codes: Vec<&str> = ErrorCode::ALL.iter().map(|code| code.as_str()).collect();
        let total = codes.len();
        codes.sort_unstable();
        codes.dedup();
        assert_eq!(codes.len(), total, "错误码必须唯一");
    }

    #[test]
    fn should_format_code_as_e_category_sequence_when_displayed() {
        for code in ErrorCode::ALL {
            let text = code.to_string();
            let mut parts = text.split('-');
            assert_eq!(parts.next(), Some("E"), "{text} 缺少 E 前缀");
            let category = parts.next().unwrap_or_default().to_ascii_lowercase();
            let sequence = parts.next().unwrap_or_default();
            assert_eq!(parts.next(), None, "{text} 段数不对");
            assert_eq!(sequence.len(), 3, "{text} 序号必须是三位");
            assert!(
                sequence.chars().all(|c| c.is_ascii_digit()),
                "{text} 序号必须全数字"
            );
            assert_eq!(
                category,
                serde_json::to_value(code.category())
                    .expect("类别必须可序列化")
                    .as_str()
                    .expect("类别序列化为字符串")
                    .to_owned(),
                "{text} 的类别与字符串前缀不一致"
            );
        }
    }

    #[test]
    fn should_mark_fatal_codes_as_not_retryable() {
        let fatal = [
            ErrorCode::CfgMigrationFailed,
            ErrorCode::HostKeyChanged,
            ErrorCode::HostKeyRevoked,
            ErrorCode::FileSubsystemUnavailable,
            ErrorCode::PlatWebviewMissing,
        ];
        for code in fatal {
            assert!(!code.is_retryable(), "{} 不应可恢复", code.as_str());
        }
        assert_eq!(
            ErrorCode::ALL
                .iter()
                .filter(|code| !code.is_retryable())
                .count(),
            fatal.len(),
            "不可恢复的错误码集合与错误码表不一致"
        );
    }

    #[test]
    fn should_serialize_seven_fields_when_error_is_built() {
        let error = AppError::new(ErrorCode::CfgFileCorrupted)
            .with_hint("已回退默认值")
            .with_hint_ref("ui.theme");
        let value = serde_json::to_value(&error).expect("错误对象必须可序列化");

        assert_eq!(value["code"], "E-CFG-002");
        assert_eq!(value["category"], "cfg");
        assert_eq!(value["message"], "配置文件损坏");
        assert_eq!(value["hint"], "已回退默认值");
        assert_eq!(value["hint_ref"], "ui.theme");
        assert_eq!(value["retryable"], true);
        assert!(value["detail"].is_null(), "未填充的 detail 序列化为 null");
    }
}
