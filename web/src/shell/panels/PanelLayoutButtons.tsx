// 菜单栏右侧的三面板显隐按钮：左侧、底部、右侧各一枚，对应原型菜单栏的布局按钮。
// Ref: TASK-0023 / FR-035、DD-0001 4.3.5「面板」、4.3.8「原型映射」
//
// 按钮只调用注册表里的 `view.layout-*`，不直接操作面板切片，保证菜单、快捷键、
// 命令面板与按钮共用同一条动作路径；按下态读面板可见性。

import type { JSX } from 'react';

import { invokeAction } from '../../actions/invoke';
import { t } from '../../locales';
import { usePanelStore } from '../../stores/panels';
import type { PanelId } from '../../stores/panels';

interface LayoutButton {
  readonly panel: PanelId;
  readonly icon: string;
  readonly actionId: string;
  readonly labelKey: string;
}

/** 按钮顺序与原型一致：左、底、右。 */
const LAYOUT_BUTTONS: readonly LayoutButton[] = [
  {
    panel: 'left',
    icon: '▤',
    actionId: 'view.layout-left',
    labelKey: 'action.view.layout-left',
  },
  {
    panel: 'bottom',
    icon: '▬',
    actionId: 'view.layout-bottom',
    labelKey: 'action.view.layout-bottom',
  },
  {
    panel: 'right',
    icon: '▥',
    actionId: 'view.layout-right',
    labelKey: 'action.view.layout-right',
  },
];

/** 按面板标识取可见性，避免在组件里重复写三个布尔值。 */
function isPanelVisible(
  panel: PanelId,
  left: boolean,
  bottom: boolean,
  right: boolean,
): boolean {
  switch (panel) {
    case 'left':
      return left;
    case 'bottom':
      return bottom;
    case 'right':
      return right;
    default:
      return false;
  }
}

export function PanelLayoutButtons(): JSX.Element {
  const leftVisible = usePanelStore((state) => state.left.visible);
  const bottomVisible = usePanelStore((state) => state.bottom.visible);
  const rightVisible = usePanelStore((state) => state.right.visible);

  return (
    <div className="menubar-actions">
      {LAYOUT_BUTTONS.map((button) => {
        const visible = isPanelVisible(button.panel, leftVisible, bottomVisible, rightVisible);
        const label = t(button.labelKey);
        return (
          <button
            key={button.panel}
            type="button"
            className={visible ? 'icon-btn active' : 'icon-btn'}
            title={label}
            aria-label={label}
            aria-pressed={visible}
            onClick={() => {
              invokeAction(button.actionId);
            }}
          >
            {button.icon}
          </button>
        );
      })}
    </div>
  );
}
