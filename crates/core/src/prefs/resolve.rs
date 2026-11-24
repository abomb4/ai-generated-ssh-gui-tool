//! 由配置值求偏好有效值：默认值补齐、类型校验、范围夹取。
//!
//! Ref: TASK-0004 / DD-0001 4.1.7「偏好与主题服务」、6.2「配置键表」
//!
//! 越界与类型不符一律回退默认值并写 warn 日志，不阻断启动（FR-058 的「解析失败回退默认值」）。

use std::collections::BTreeMap;

use crate::prefs::{keys, EffectivePrefs, PrefValue, PrefsSnapshot, ThemeMode};

/// 界面缩放下界（DD-0001 6.2 的 `ui.zoom` 取值范围）
pub const ZOOM_MIN: u16 = 80;
/// 界面缩放上界
pub const ZOOM_MAX: u16 = 150;

/// `ui.zoom` 缺省值
const DEFAULT_ZOOM: u16 = 100;
/// `ui.show_tab_close` 缺省值
const DEFAULT_SHOW_TAB_CLOSE: bool = true;
/// `ui.theme` 缺省值：跟随系统
const DEFAULT_THEME_MODE: ThemeMode = ThemeMode::Auto;
/// `ui.language` 缺省值
const DEFAULT_LANGUAGE: &str = "zh-CN";

/// 求偏好快照。
///
/// `stored` 是配置文件里的原始值（可能缺键、可能越界），`system_dark` 是宿主读到的系统主题。
/// 返回的 `values` 原样保留输入（含未知键），`effective` 是所有已知键求值后的结果。
pub fn resolve_snapshot(stored: &BTreeMap<String, PrefValue>, system_dark: bool) -> PrefsSnapshot {
    let theme_mode = resolve_theme_mode(stored);
    let effective = EffectivePrefs {
        theme_mode,
        dark: theme_mode.resolve_dark(system_dark),
        zoom_percent: resolve_zoom(stored),
        show_tab_close: resolve_show_tab_close(stored),
        language: resolve_language(stored),
    };

    PrefsSnapshot {
        values: stored.clone(),
        effective,
    }
}

fn resolve_theme_mode(stored: &BTreeMap<String, PrefValue>) -> ThemeMode {
    match stored.get(keys::UI_THEME) {
        None => DEFAULT_THEME_MODE,
        Some(PrefValue::Text(text)) => ThemeMode::parse(text).unwrap_or_else(|| {
            tracing::warn!(
                config_key = keys::UI_THEME,
                value = text.as_str(),
                "主题模式无法识别，回退 auto"
            );
            DEFAULT_THEME_MODE
        }),
        Some(_) => {
            warn_type_mismatch(keys::UI_THEME, "字符串");
            DEFAULT_THEME_MODE
        }
    }
}

fn resolve_zoom(stored: &BTreeMap<String, PrefValue>) -> u16 {
    match stored.get(keys::UI_ZOOM) {
        None => DEFAULT_ZOOM,
        Some(PrefValue::Int(raw)) => clamp_zoom(*raw),
        Some(_) => {
            warn_type_mismatch(keys::UI_ZOOM, "整数");
            DEFAULT_ZOOM
        }
    }
}

fn resolve_show_tab_close(stored: &BTreeMap<String, PrefValue>) -> bool {
    match stored.get(keys::UI_SHOW_TAB_CLOSE) {
        None => DEFAULT_SHOW_TAB_CLOSE,
        Some(PrefValue::Bool(value)) => *value,
        Some(_) => {
            warn_type_mismatch(keys::UI_SHOW_TAB_CLOSE, "布尔");
            DEFAULT_SHOW_TAB_CLOSE
        }
    }
}

fn resolve_language(stored: &BTreeMap<String, PrefValue>) -> String {
    match stored.get(keys::UI_LANGUAGE) {
        None => DEFAULT_LANGUAGE.to_owned(),
        Some(PrefValue::Text(text)) if text == DEFAULT_LANGUAGE => DEFAULT_LANGUAGE.to_owned(),
        Some(PrefValue::Text(text)) => {
            tracing::warn!(
                config_key = keys::UI_LANGUAGE,
                value = text.as_str(),
                "首版只提供 zh-CN，回退默认语言"
            );
            DEFAULT_LANGUAGE.to_owned()
        }
        Some(_) => {
            warn_type_mismatch(keys::UI_LANGUAGE, "字符串");
            DEFAULT_LANGUAGE.to_owned()
        }
    }
}

fn clamp_zoom(raw: i64) -> u16 {
    let clamped = raw.clamp(i64::from(ZOOM_MIN), i64::from(ZOOM_MAX));
    if clamped != raw {
        tracing::warn!(
            config_key = keys::UI_ZOOM,
            value = raw,
            clamped,
            "界面缩放超出范围，已夹到边界"
        );
    }
    u16::try_from(clamped).unwrap_or(ZOOM_MAX)
}

fn warn_type_mismatch(key: &str, expected: &str) {
    tracing::warn!(config_key = key, expected, "配置值类型不符，回退默认值");
}

#[cfg(test)]
mod tests {
    use super::*;

    fn store(entries: &[(&str, PrefValue)]) -> BTreeMap<String, PrefValue> {
        entries
            .iter()
            .map(|(key, value)| ((*key).to_owned(), value.clone()))
            .collect()
    }

    #[test]
    fn should_use_defaults_when_store_is_empty() {
        let snapshot = resolve_snapshot(&BTreeMap::new(), true);

        assert_eq!(snapshot.effective.theme_mode, ThemeMode::Auto);
        assert!(snapshot.effective.dark, "auto 跟随系统暗色");
        assert_eq!(snapshot.effective.zoom_percent, DEFAULT_ZOOM);
        assert!(snapshot.effective.show_tab_close);
        assert_eq!(snapshot.effective.language, DEFAULT_LANGUAGE);
        assert!(snapshot.values.is_empty());
    }

    #[test]
    fn should_clamp_zoom_when_value_out_of_range() {
        let too_large = store(&[(keys::UI_ZOOM, PrefValue::Int(200))]);
        let too_small = store(&[(keys::UI_ZOOM, PrefValue::Int(10))]);

        assert_eq!(
            resolve_snapshot(&too_large, false).effective.zoom_percent,
            ZOOM_MAX
        );
        assert_eq!(
            resolve_snapshot(&too_small, false).effective.zoom_percent,
            ZOOM_MIN
        );
    }

    #[test]
    fn should_keep_unknown_keys_when_resolving() {
        let stored = store(&[
            (
                "sec.ciphers",
                PrefValue::TextList(vec!["aes256-gcm".to_owned()]),
            ),
            (keys::UI_ZOOM, PrefValue::Int(120)),
        ]);
        let snapshot = resolve_snapshot(&stored, false);

        assert_eq!(snapshot.values, stored, "未知键必须原样保留");
        assert_eq!(snapshot.effective.zoom_percent, 120);
    }

    #[test]
    fn should_fall_back_to_default_when_value_type_mismatch() {
        let stored = store(&[
            (keys::UI_THEME, PrefValue::Int(1)),
            (keys::UI_ZOOM, PrefValue::Text("120".to_owned())),
            (keys::UI_SHOW_TAB_CLOSE, PrefValue::Text("false".to_owned())),
        ]);
        let effective = resolve_snapshot(&stored, false).effective;

        assert_eq!(effective.theme_mode, ThemeMode::Auto);
        assert_eq!(effective.zoom_percent, DEFAULT_ZOOM);
        assert!(effective.show_tab_close);
    }

    #[test]
    fn should_reject_unsupported_language() {
        let stored = store(&[(keys::UI_LANGUAGE, PrefValue::Text("en-US".to_owned()))]);
        assert_eq!(
            resolve_snapshot(&stored, false).effective.language,
            DEFAULT_LANGUAGE
        );
    }

    #[test]
    fn should_follow_explicit_theme_when_system_differs() {
        let stored = store(&[(keys::UI_THEME, PrefValue::Text("light".to_owned()))]);
        let effective = resolve_snapshot(&stored, true).effective;

        assert_eq!(effective.theme_mode, ThemeMode::Light);
        assert!(!effective.dark);
    }
}
