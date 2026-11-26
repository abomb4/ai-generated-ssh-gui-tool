// 分屏标签条：切换、关闭、复制、重命名、拖拽排序与右键菜单。
// Ref: TASK-0007 / FR-012、FR-013、FR-015；TASK-0018 / FR-034、FR-038
//
// 标签右键与分屏右键都走动作注册表生成的菜单模型；关闭非空分屏先弹确认。
// 横向装不下时滚轮横移。

import { useRef } from 'react';
import type { DragEvent, JSX, MouseEvent, WheelEvent } from 'react';

import { buildSplitContextModel, buildTabContextModel, contextMenuEntries } from '../../actions/context';
import { t } from '../../locales';
import { tabLabel } from '../../stores/sessions';
import type { SessionTab } from '../../stores/sessions';
import { useLayoutStore } from '../../stores/layout';
import { useUiStore } from '../../stores/ui';
import { shouldConfirmGroupClose } from '../close-guard';
import { useMenuStore } from '../menu/menu';
import { openConfirm } from '../ui/confirm-window';
import { insertionIndex, TAB_DRAG_TYPE } from './drop';

/** 可重连的相位：异常断开或失败后保留标签，由菜单重建。 */
const RECONNECTABLE_PHASES = new Set(['closed', 'failed']);

/** 行模式滚轮的一行折算像素，用于把纵向滚动转成横向移动。 */
const WHEEL_LINE_HEIGHT = 16;

/** `WheelEvent.deltaMode` 的行模式取值，此时 deltaY 的单位是行而不是像素。 */
const WHEEL_DELTA_MODE_LINE = 1;

interface TabStripProps {
  readonly groupId: string;
  readonly tabs: readonly SessionTab[];
  readonly activeKey: string | null;
  readonly activity: ReadonlySet<string>;
  /** 关闭叉是否显示，读 `ui.show_tab_close` */
  readonly showClose: boolean;
  /** 是否还有其它分屏，决定分屏关闭按钮可用性 */
  readonly canCloseGroup: boolean;
}

/** 标签能否重连。 */
function canReconnect(tab: SessionTab): boolean {
  return RECONNECTABLE_PHASES.has(tab.phase) || tab.suspect;
}

export function TabStrip({
  groupId,
  tabs,
  activeKey,
  activity,
  showClose,
  canCloseGroup,
}: TabStripProps): JSX.Element {
  const activateTab = useLayoutStore((state) => state.activateTab);
  const closeTab = useLayoutStore((state) => state.closeTab);
  const closeGroup = useLayoutStore((state) => state.closeGroup);
  const renameTab = useLayoutStore((state) => state.renameTab);
  const dropTab = useLayoutStore((state) => state.dropTab);
  const openTab = useLayoutStore((state) => state.openTab);
  const editingKey = useUiStore((state) => state.renamingTabKey);
  const endRenameTab = useUiStore((state) => state.endRenameTab);
  const openMenu = useMenuStore((state) => state.openMenu);

  const stripRef = useRef<HTMLDivElement | null>(null);

  const tabMidpoints = (): number[] => {
    const strip = stripRef.current;
    if (strip === null) {
      return [];
    }
    const mids: number[] = [];
    for (const child of Array.from(strip.children)) {
      if (!child.hasAttribute('data-tab-key')) {
        continue;
      }
      const rect = child.getBoundingClientRect();
      mids.push(rect.left + rect.width / 2);
    }
    return mids;
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    const tabKey = event.dataTransfer.getData(TAB_DRAG_TYPE);
    if (tabKey === '') {
      return;
    }
    const index = insertionIndex(tabMidpoints(), event.clientX);
    dropTab(tabKey, groupId, 'center', index);
  };

  // 标签溢出时把纵向滚轮转成横向移动；横向滚轮交给浏览器原生处理
  const handleWheel = (event: WheelEvent<HTMLDivElement>): void => {
    const strip = stripRef.current;
    if (strip === null || strip.scrollWidth <= strip.clientWidth) {
      return;
    }
    if (event.deltaY === 0) {
      return;
    }
    const step =
      event.deltaMode === WHEEL_DELTA_MODE_LINE ? event.deltaY * WHEEL_LINE_HEIGHT : event.deltaY;
    strip.scrollLeft += step;
  };

  const duplicateTab = (tab: SessionTab): void => {
    openTab(tab.connId, tab.title);
  };

  const requestCloseGroup = (): void => {
    if (!shouldConfirmGroupClose(tabs.length)) {
      closeGroup(groupId);
      return;
    }
    void requestGroupCloseConfirm();
  };

  const requestGroupCloseConfirm = async (): Promise<void> => {
    const confirmed = await openConfirm({
      title: t('split.close.title'),
      message: t('split.close.confirm'),
      confirmText: t('common.close'),
      cancelText: t('common.cancel'),
    });
    if (confirmed) {
      closeGroup(groupId);
    }
  };

  const showTabMenu = (event: MouseEvent, tab: SessionTab): void => {
    event.preventDefault();
    event.stopPropagation();
    activateTab(groupId, tab.key);
    const model = buildTabContextModel({
      hasActiveTab: true,
      reconnectable: canReconnect(tab),
      otherTabs: tabs.length > 1,
      canCloseGroup: canCloseGroup,
    });
    openMenu(event.clientX, event.clientY, contextMenuEntries(model), {
      tabKey: tab.key,
      groupId: groupId,
    });
  };

  const showSplitMenu = (event: MouseEvent): void => {
    event.preventDefault();
    event.stopPropagation();
    const model = buildSplitContextModel({
      hasActiveTab: activeKey !== null,
      canCloseGroup: canCloseGroup,
    });
    openMenu(event.clientX, event.clientY, contextMenuEntries(model), { groupId: groupId });
  };

  const submitRename = (tabKey: string, value: string): void => {
    const title = value.trim();
    if (title !== '') {
      renameTab(tabKey, title);
    }
    endRenameTab();
  };

  return (
    <>
      <div
        className="tabstrip"
        role="tablist"
        ref={stripRef}
        onWheel={handleWheel}
        onDragOver={(event) => {
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
        }}
        onDrop={handleDrop}
        onContextMenu={showSplitMenu}
      >
        {tabs.map((tab) => {
          const active = tab.key === activeKey;
          const dotClass = tab.suspect ? 'tab-dot suspect' : `tab-dot phase-${tab.phase}`;
          return (
            <div
              key={tab.key}
              role="tab"
              data-tab-key={tab.key}
              aria-selected={active}
              draggable={editingKey !== tab.key}
              className={active ? 'tab-item active' : 'tab-item'}
              onClick={() => {
                activateTab(groupId, tab.key);
              }}
              onDoubleClick={() => {
                // 重命名输入框里的双击用于选词，不触发复制
                if (editingKey === null) {
                  duplicateTab(tab);
                }
              }}
              onMouseDown={(event) => {
                if (event.button === 1) {
                  event.preventDefault();
                }
              }}
              onAuxClick={(event) => {
                if (event.button === 1) {
                  closeTab(tab.key);
                }
              }}
              onContextMenu={(event) => {
                showTabMenu(event, tab);
              }}
              onDragStart={(event) => {
                event.dataTransfer.setData(TAB_DRAG_TYPE, tab.key);
                event.dataTransfer.effectAllowed = 'move';
              }}
            >
              <span className={dotClass} title={tab.suspect ? t('session.suspect') : undefined}>
                {activity.has(tab.key) ? <span className="tab-activity" /> : null}
              </span>
              {tab.algoRisk.length > 0 ? (
                <span
                  className="tab-risk"
                  title={`${t('session.tab.risk')} ${tab.algoRisk.join(', ')}`}
                />
              ) : null}
              {editingKey === tab.key ? (
                <input
                  className="tab-rename"
                  defaultValue={tab.title}
                  autoFocus
                  spellCheck={false}
                  onDoubleClick={(event) => {
                    event.stopPropagation();
                  }}
                  onBlur={(event) => {
                    submitRename(tab.key, event.target.value);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      submitRename(tab.key, event.currentTarget.value);
                    }
                    if (event.key === 'Escape') {
                      endRenameTab();
                    }
                  }}
                />
              ) : (
                <span className="tab-title">{tabLabel(tab)}</span>
              )}
              {showClose && editingKey !== tab.key ? (
                <button
                  type="button"
                  className="tab-close"
                  title={t('session.tab.close')}
                  onClick={(event) => {
                    event.stopPropagation();
                    closeTab(tab.key);
                  }}
                >
                  ×
                </button>
              ) : null}
            </div>
          );
        })}
        <div className="tabstrip-tail">
          <button
            type="button"
            className="slot-close"
            title={t('split.close')}
            disabled={!canCloseGroup}
            onClick={requestCloseGroup}
          >
            ×
          </button>
        </div>
      </div>
    </>
  );
}
