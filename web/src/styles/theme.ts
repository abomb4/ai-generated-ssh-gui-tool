// 令牌应用：把有效值写到根节点，组件不感知主题与缩放。
// Ref: TASK-0004 / DD-0001 4.3.7 取用规则 3、4

import type { EffectivePrefs } from '../types/generated/EffectivePrefs';

const THEME_ATTRIBUTE = 'data-theme';
const DARK = 'dark';
const LIGHT = 'light';
const ZOOM_VAR = '--ui-zoom';
const ZOOM_BASE = 100;

/** 套用主题、界面缩放与语言。只在启动与偏好变化时调用。 */
export function applyEffectivePrefs(prefs: EffectivePrefs): void {
  const root = document.documentElement;
  root.setAttribute(THEME_ATTRIBUTE, prefs.dark ? DARK : LIGHT);
  root.style.setProperty(ZOOM_VAR, String(prefs.zoom_percent / ZOOM_BASE));
  root.lang = prefs.language;
}
