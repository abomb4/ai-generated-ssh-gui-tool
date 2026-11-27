// 命令面板浮层：动作与连接两类条目同源检索，键盘直达。
// Ref: TASK-0021 / FR-028、FR-029、DD-0001 4.3.4「命令面板」、TP-035、TP-058
//
// 条目构建与排序在 `model.ts` / `search.ts`，按键意图在 `keys.ts`，本文件只负责
// 呈现与键鼠交互；执行统一走动作分发或连接清单的 `openTab`，不另写业务分支。

import { useEffect, useMemo, useRef, useState } from 'react';
import type { JSX, KeyboardEvent as ReactKeyboardEvent } from 'react';

import { invokeAction, isActionWired } from '../../actions/invoke';
import { currentPlatform } from '../../actions/key';
import { formatCombo } from '../../actions/menu';
import { ACTION_DESCRIPTORS } from '../../actions/registry';
import { t } from '../../locales';
import { useConnectionsStore } from '../../stores/connections';
import { useLayoutStore } from '../../stores/layout';
import { useUiStore } from '../../stores/ui';
import { focusedController } from '../terminal/controllers';
import { paletteKeyIntent } from './keys';
import { paletteActions, buildPaletteItems } from './model';
import type { PaletteItem } from './model';
import { findEnabledIndex, rankItems } from './search';

/** 单次最多渲染的条目数；连接库按 1000 条压测，超出的部分靠继续输入收窄。 */
const MAX_VISIBLE_ROWS = 50;

/** 无命中时最多展示的最近使用条数。 */
const RECENT_FALLBACK_ROWS = 5;

/** 列表项 DOM 标识前缀。 */
const OPTION_ID_PREFIX = 'palette-option-';

/** 对话框标记；面板关闭后若有对话框打开，不把焦点抢回终端。 */
const DIALOG_SELECTOR = '[role="dialog"]';

/** 焦点回交的延时；等本轮状态提交完再判断是否还需要回交。 */
const FOCUS_RESTORE_DELAY_MS = 0;

/** 执行一条条目：动作走分发，连接在当前焦点分屏开标签。 */
function runItem(item: PaletteItem): void {
  if (item.disabled) {
    return;
  }
  if (item.actionId !== null) {
    invokeAction(item.actionId);
    return;
  }
  if (item.connectionId === null) {
    return;
  }
  useLayoutStore.getState().openTab(item.connectionId, item.label);
}

/**
 * 面板关闭后把焦点交回焦点分屏的终端。
 *
 * 输入框随面板卸载后焦点落到 `body`，`term.*` 与键入都要再点一次终端才生效；
 * 面板内的 `app.command-palette` 会把面板重新打开，此时不回交。
 */
function restoreTerminalFocus(): void {
  window.setTimeout(() => {
    if (useUiStore.getState().paletteOpen) {
      return;
    }
    if (document.querySelector(DIALOG_SELECTOR) !== null) {
      return;
    }
    const focused = focusedController();
    if (focused !== null) {
      focused.controller.focusInput();
    }
  }, FOCUS_RESTORE_DELAY_MS);
}

export function Palette(): JSX.Element | null {
  const open = useUiStore((state) => state.paletteOpen);
  const recent = useUiStore((state) => state.paletteRecent);
  const closePalette = useUiStore((state) => state.closePalette);
  const notePaletteUse = useUiStore((state) => state.notePaletteUse);
  const connections = useConnectionsStore((state) => state.all);

  const [query, setQuery] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const platform = currentPlatform();

  // 启用条件在每次打开时重算：选区、焦点与接线状态会变，常驻快照会失真
  const allItems = useMemo(() => {
    const actions = paletteActions(ACTION_DESCRIPTORS, platform);
    return buildPaletteItems({
      actions,
      connections,
      isWired: isActionWired,
      formatHint: (combo) => formatCombo(combo, platform),
      translate: t,
    });
  }, [connections, platform, open]);

  const matched = useMemo(() => rankItems(allItems, query, recent), [allItems, query, recent]);
  const noMatch = query.trim() !== '' && matched.length === 0;

  const recentItems = useMemo(() => {
    const byId = new Map(allItems.map((item) => [item.id, item]));
    const picked: PaletteItem[] = [];
    for (const id of recent) {
      const item = byId.get(id);
      if (item !== undefined) {
        picked.push(item);
      }
      if (picked.length >= RECENT_FALLBACK_ROWS) {
        break;
      }
    }
    return picked;
  }, [allItems, recent]);

  const visible = useMemo(() => {
    if (noMatch) {
      return recentItems;
    }
    return matched.slice(0, MAX_VISIBLE_ROWS);
  }, [noMatch, recentItems, matched]);

  const activeIndex = useMemo(() => {
    const found = visible.findIndex((entry) => entry.id === activeId);
    if (found >= 0 && visible[found]?.disabled === false) {
      return found;
    }
    return findEnabledIndex(visible, -1, 1);
  }, [visible, activeId]);

  useEffect(() => {
    if (!open) {
      return;
    }
    setQuery('');
    setActiveId(null);
    const input = inputRef.current;
    if (input !== null) {
      input.focus();
    }
  }, [open]);

  const activeEntry = visible[activeIndex];

  useEffect(() => {
    if (!open || activeEntry === undefined) {
      return;
    }
    const row = document.getElementById(`${OPTION_ID_PREFIX}${activeEntry.id}`);
    row?.scrollIntoView({ block: 'nearest' });
  }, [open, activeEntry]);

  if (!open) {
    return null;
  }

  const move = (step: 1 | -1): void => {
    const nextIndex = findEnabledIndex(visible, activeIndex, step);
    const next = visible[nextIndex];
    if (next !== undefined) {
      setActiveId(next.id);
    }
  };

  const choose = (item: PaletteItem | undefined): void => {
    if (item === undefined || item.disabled) {
      return;
    }
    notePaletteUse(item.id);
    closePalette();
    runItem(item);
    restoreTerminalFocus();
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const intent = paletteKeyIntent({
      key: event.key,
      isComposing: event.nativeEvent.isComposing,
      keyCode: event.nativeEvent.keyCode,
    });
    if (intent === 'ignore') {
      return;
    }
    event.preventDefault();
    if (intent === 'close') {
      closePalette();
      return;
    }
    if (intent === 'prev') {
      move(-1);
      return;
    }
    if (intent === 'next') {
      move(1);
      return;
    }
    choose(activeEntry);
  };

  return (
    <div
      className="palette-mask"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          closePalette();
        }
      }}
    >
      <div
        className="palette"
        role="dialog"
        aria-modal="true"
        aria-label={t('palette.title')}
        onKeyDown={handleKeyDown}
      >
        <input
          ref={inputRef}
          className="palette-input"
          value={query}
          spellCheck={false}
          autoComplete="off"
          placeholder={t('palette.placeholder')}
          aria-label={t('palette.placeholder')}
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={activeEntry === undefined ? undefined : `${OPTION_ID_PREFIX}${activeEntry.id}`}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveId(null);
          }}
        />
        <div className="palette-list" id="palette-list" role="listbox" aria-label={t('palette.list')}>
          {noMatch ? <div className="palette-empty">{t('palette.empty')}</div> : null}
          {noMatch && recentItems.length > 0 ? (
            <div className="palette-section">{t('palette.recent')}</div>
          ) : null}
          {visible.map((item, index) => {
            const classNames = ['palette-row'];
            if (index === activeIndex) {
              classNames.push('active');
            }
            if (item.disabled) {
              classNames.push('disabled');
            }
            return (
              <div
                key={item.id}
                id={`${OPTION_ID_PREFIX}${item.id}`}
                role="option"
                aria-selected={index === activeIndex}
                aria-disabled={item.disabled}
                className={classNames.join(' ')}
                onMouseMove={() => {
                  if (!item.disabled) {
                    setActiveId(item.id);
                  }
                }}
                onClick={() => {
                  choose(item);
                }}
              >
                <span className="palette-label">{item.label}</span>
                {item.detail === '' ? null : <span className="palette-detail">{item.detail}</span>}
                {item.reason === '' ? null : <span className="palette-reason">{item.reason}</span>}
                {item.hint === '' ? null : <span className="palette-hint">{item.hint}</span>}
              </div>
            );
          })}
        </div>
        <div className="palette-foot">
          <span>{t('palette.hint.move')}</span>
          <span>{t('palette.hint.run')}</span>
          <span>{t('palette.hint.close')}</span>
        </div>
      </div>
    </div>
  );
}
