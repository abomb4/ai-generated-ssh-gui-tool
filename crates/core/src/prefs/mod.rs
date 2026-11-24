//! 偏好快照与有效值。
//!
//! Ref: TASK-0004 / DD-0001 6.2「配置键表」、5.1 API-042 `pref_snapshot`、FR-058
//!
//! 设置项即配置项：条目 ID 就是配置键，`values` 的键与 `config.json` 同名键一一对应。
//! 本模块只负责「配置值 → 有效值」的求值，读写与持久化在配置仓储（S2 接入）。

pub mod resolve;
pub mod theme;

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use ts_rs::TS;

pub use resolve::resolve_snapshot;
pub use theme::ThemeMode;

/// 首版需要的配置键。键名即设置项 ID（FR-058），不得改写。
pub mod keys {
    /// 界面主题：`light`、`dark`、`auto`
    pub const UI_THEME: &str = "ui.theme";
    /// 界面缩放：80 至 150
    pub const UI_ZOOM: &str = "ui.zoom";
    /// 是否显示标签关闭叉
    pub const UI_SHOW_TAB_CLOSE: &str = "ui.show_tab_close";
    /// 界面语言：首版仅 `zh-CN`
    pub const UI_LANGUAGE: &str = "ui.language";
}

/// 配置值。未知键与未知类型一律保留原值，不因版本差异丢弃（ARCH-0001 8.3）。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(untagged)]
#[ts(export)]
pub enum PrefValue {
    /// 布尔项
    Bool(bool),
    /// 整数项。JSON 里是普通数字，因此 TS 侧按 `number` 生成而不是 `bigint`。
    #[ts(type = "number")]
    Int(i64),
    /// 浮点项
    Float(f64),
    /// 文本项
    Text(String),
    /// 有序清单项
    TextList(Vec<String>),
}

/// 由配置值求得的有效值。界面只读这一份，不自行解析或夹取。
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct EffectivePrefs {
    /// 主题模式（可能是 `auto`）
    pub theme_mode: ThemeMode,
    /// 解析后的实际主题：`true` 为暗色
    pub dark: bool,
    /// 界面缩放百分比，已夹到 80 至 150
    pub zoom_percent: u16,
    /// 是否显示标签关闭叉
    pub show_tab_close: bool,
    /// 界面语言，首版恒为 `zh-CN`
    pub language: String,
}

/// `pref_snapshot` 的出参：原始配置值与求值结果。
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct PrefsSnapshot {
    /// 全部配置值，键即配置键；未设置的键不出现
    pub values: BTreeMap<String, PrefValue>,
    /// 由 `values` 求得的有效值，含内置默认值
    pub effective: EffectivePrefs,
}
