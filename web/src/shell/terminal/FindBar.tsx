// 终端查找条：输入、计数、区分大小写与逐个跳转。
// Ref: TASK-0016 / FR-043、DD-0001 4.3.3「其它交互」
//
// 只负责呈现与按键约定；高亮与跳转由 `TerminalView` 调用 SearchAddon 完成。

import { useEffect, useRef } from 'react';
import type { JSX, KeyboardEvent as ReactKeyboardEvent } from 'react';

import { t } from '../../locales';
import { formatFindCount } from './search';

interface FindBarProps {
  readonly query: string;
  readonly caseSensitive: boolean;
  readonly index: number;
  readonly count: number;
  /** 每次自增都把焦点交回输入框并全选，用于重复按快捷键 */
  readonly focusTick: number;
  readonly onQueryChange: (query: string) => void;
  readonly onToggleCase: () => void;
  readonly onPrevious: () => void;
  readonly onNext: () => void;
  readonly onClose: () => void;
}

export function FindBar({
  query,
  caseSensitive,
  index,
  count,
  focusTick,
  onQueryChange,
  onToggleCase,
  onPrevious,
  onNext,
  onClose,
}: FindBarProps): JSX.Element {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const input = inputRef.current;
    if (input === null) {
      return;
    }
    input.focus();
    input.select();
  }, [focusTick]);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (event.shiftKey) {
        onPrevious();
        return;
      }
      onNext();
    }
  };

  const caseClass = caseSensitive ? 'findbar-case on' : 'findbar-case';
  const empty = count === 0;

  return (
    <div className="findbar" role="search">
      <input
        ref={inputRef}
        className="findbar-input"
        value={query}
        spellCheck={false}
        placeholder={t('term.find.placeholder')}
        aria-label={t('term.find.placeholder')}
        onChange={(event) => onQueryChange(event.target.value)}
        onKeyDown={handleKeyDown}
      />
      <span className="findbar-count">{formatFindCount(index, count)}</span>
      <button
        type="button"
        className={caseClass}
        title={t('term.find.case')}
        aria-pressed={caseSensitive}
        onClick={onToggleCase}
      >
        Aa
      </button>
      <button
        type="button"
        className="icon-btn"
        title={t('term.find.prev')}
        aria-label={t('term.find.prev')}
        disabled={empty}
        onClick={onPrevious}
      >
        ↑
      </button>
      <button
        type="button"
        className="icon-btn"
        title={t('term.find.next')}
        aria-label={t('term.find.next')}
        disabled={empty}
        onClick={onNext}
      >
        ↓
      </button>
      <button
        type="button"
        className="icon-btn"
        title={t('term.find.close')}
        aria-label={t('term.find.close')}
        onClick={onClose}
      >
        ✕
      </button>
    </div>
  );
}
