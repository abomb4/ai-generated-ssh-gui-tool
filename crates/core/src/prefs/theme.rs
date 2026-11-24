//! 界面主题模式与系统主题的合成。
//!
//! Ref: TASK-0004 / DD-0001 4.3.7「样式与令牌」取用规则 3、FR-039

use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// 界面主题模式。`auto` 表示跟随系统，由宿主订阅系统主题事件后重新求值。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum ThemeMode {
    /// 亮色
    Light,
    /// 暗色
    Dark,
    /// 跟随系统
    Auto,
}

impl ThemeMode {
    /// 解析配置文本；无法识别时回退 `auto`，由调用方决定是否记日志。
    pub fn parse(text: &str) -> Option<Self> {
        match text {
            "light" => Some(Self::Light),
            "dark" => Some(Self::Dark),
            "auto" => Some(Self::Auto),
            _ => None,
        }
    }

    /// 与系统主题合成，得到实际是否使用暗色。
    ///
    /// `system_dark` 只影响 `auto`；显式模式优先于系统设置。
    pub const fn resolve_dark(self, system_dark: bool) -> bool {
        match self {
            Self::Light => false,
            Self::Dark => true,
            Self::Auto => system_dark,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn should_follow_system_when_mode_is_auto() {
        assert!(ThemeMode::Auto.resolve_dark(true));
        assert!(!ThemeMode::Auto.resolve_dark(false));
    }

    #[test]
    fn should_ignore_system_when_mode_is_explicit() {
        assert!(!ThemeMode::Light.resolve_dark(true));
        assert!(ThemeMode::Dark.resolve_dark(false));
    }

    #[test]
    fn should_round_trip_when_mode_is_serialized() {
        for (mode, text) in [
            (ThemeMode::Light, "light"),
            (ThemeMode::Dark, "dark"),
            (ThemeMode::Auto, "auto"),
        ] {
            assert_eq!(ThemeMode::parse(text), Some(mode));
            let json = serde_json::to_string(&mode).expect("模式必须可序列化");
            assert_eq!(json, format!("\"{text}\""));
        }
        assert_eq!(ThemeMode::parse("system"), None, "未知文本不得被当作模式");
    }
}
