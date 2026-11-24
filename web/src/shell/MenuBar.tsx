// 菜单栏空壳：六个一级菜单的标题由文案表提供。
// Ref: TASK-0004 / DD-0001 4.2.2「菜单」、4.3.1
//
// 下拉条目、键位提示与勾选态由 S6 的动作注册表生成，本切片不渲染条目。

import type { JSX } from 'react';

import { t } from '../locales';

const MENU_KEYS = [
  'menu.file',
  'menu.edit',
  'menu.view',
  'menu.session',
  'menu.window',
  'menu.help',
] as const;

export function MenuBar(): JSX.Element {
  return (
    <nav className="menubar" aria-label={t('app.name')}>
      {MENU_KEYS.map((key) => (
        <span className="menubar-item" key={key}>
          {t(key)}
        </span>
      ))}
    </nav>
  );
}
