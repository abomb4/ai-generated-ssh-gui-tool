// 命令发送栏内容：范围二选一、Enter 发送、Shift+Enter 换行，末尾可展开编辑。
// Ref: TASK-0027 / FR-023、FR-024、API-019、TP-057
// Ref: TASK-0028 / FR-026、DD-0001 4.3.5「工具栏」
//
// 标题、右键菜单、拖拽与停靠由 `ToolbarHost` 承担，本组件只渲染输入区。
// 展开是浮层：不改变终端尺寸；焦点离开本组件或按 Esc 即收回，文本不丢。

import { useState } from 'react';
import type { FocusEvent, JSX, KeyboardEvent } from 'react';

import { textMenuEntries } from '../actions/text-menu';
import { sessionSendText } from '../ipc/gateway';
import { describeError } from '../ipc/errors';
import { t } from '../locales';
import { useLayoutStore } from '../stores/layout';
import { useSendLogStore } from '../stores/sendlog';
import type { SendScope } from '../stores/sendlog';
import { tabLabel, useSessionsStore } from '../stores/sessions';
import type { ToolbarDock } from '../stores/panels';
import { useMenuStore } from './menu/menu';
import { focusTabKey } from './panels/views/models';
import { aggregateSend, notReadyReason, planSend } from './send';
import type { SendAttempt, SendPlan } from './send';

/** 整批拦下时的禁用说明。 */
function blockedText(plan: Extract<SendPlan, { kind: 'blocked' }>): string {
  if (plan.phase === null) {
    return t(plan.blockedKey);
  }
  return notReadyReason(plan.phase, t);
}

interface SendBarProps {
  /** 当前停靠边；决定展开浮层的方向 */
  readonly dock: ToolbarDock;
}

/**
 * 渲染命令发送栏的输入区。
 *
 * @param props 停靠边，用于决定展开方向
 * @returns 发送栏内容节点
 */
export function SendBar({ dock }: SendBarProps): JSX.Element {
  const [scope, setScope] = useState<SendScope>('current');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const tabs = useSessionsStore((state) => state.tabs);
  const root = useLayoutStore((state) => state.root);
  const focusGroupId = useLayoutStore((state) => state.focusGroupId);
  const openMenu = useMenuStore((state) => state.openMenu);

  const focusKey = focusTabKey(root, focusGroupId);
  const plan = planSend(tabs, scope, focusKey);
  const blocked = plan.kind === 'blocked' ? blockedText(plan) : null;
  const canSend = plan.kind === 'send' && text.trim() !== '' && !busy;
  const expandUp = dock === 'bottom';

  const send = async (): Promise<void> => {
    if (plan.kind !== 'send' || text.trim() === '' || busy) {
      return;
    }
    const command = text;
    const activeScope: SendScope = scope;
    setBusy(true);
    const attempts: SendAttempt[] = [];
    for (const tab of plan.targets) {
      const sessionId = tab.sessionId;
      if (sessionId === null) {
        continue;
      }
      try {
        await sessionSendText(sessionId, command, true);
        attempts.push({ session: tabLabel(tab), ok: true, reason: '', suspect: tab.suspect });
      } catch (error: unknown) {
        const reason = describeError(error, t);
        attempts.push({ session: tabLabel(tab), ok: false, reason, suspect: tab.suspect });
      }
    }
    for (const skipped of plan.skipped) {
      const label = tabLabel(skipped.tab);
      const reason = notReadyReason(skipped.phase, t);
      attempts.push({ session: label, ok: false, reason, suspect: skipped.tab.suspect });
    }
    useSendLogStore.getState().append(aggregateSend(activeScope, command, attempts));
    setBusy(false);
    // 只清空已提交的那份文本；忙碌期间若出现新内容则保留，避免误删
    setText((current) => (current === command ? '' : current));
    setExpanded(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key !== 'Enter' || event.shiftKey) {
      return;
    }
    if (event.nativeEvent.isComposing) {
      return;
    }
    event.preventDefault();
    void send();
  };

  const onBlur = (event: FocusEvent<HTMLDivElement>): void => {
    const next = event.relatedTarget;
    if (next instanceof Node) {
      if (event.currentTarget.contains(next)) {
        return;
      }
      // 右键菜单是浮层，点选菜单项时的短暂失焦不应收起展开区
      if (next instanceof Element && next.closest('[role="menu"]') !== null) {
        return;
      }
    }
    setExpanded(false);
  };

  const onEscape = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'Escape' || !expanded) {
      return;
    }
    event.preventDefault();
    setExpanded(false);
  };

  return (
    <div className="sendbar" onBlur={onBlur} onKeyDown={onEscape}>
      <ScopeSwitch scope={scope} onChange={setScope} disabled={busy} />
      <div className="sendbar-field">
        <textarea
          className={expanded ? 'sendbar-input sendbar-input--expanded' : 'sendbar-input'}
          rows={1}
          value={text}
          readOnly={busy}
          placeholder={t('send.placeholder')}
          aria-label={t('send.placeholder')}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
          onContextMenu={(event) => {
            event.preventDefault();
            event.stopPropagation();
            const field = event.currentTarget;
            field.focus();
            const hasSelection = field.selectionStart !== field.selectionEnd;
            openMenu(event.clientX, event.clientY, textMenuEntries(hasSelection), {
              textField: field,
            });
          }}
        />
      </div>
      <button
        type="button"
        className="icon-btn sendbar-expand"
        aria-expanded={expanded}
        title={t(expanded ? 'send.collapse' : 'send.expand')}
        onClick={() => setExpanded((value) => !value)}
      >
        {expandUp === expanded ? '⌄' : '⌃'}
      </button>
      <button
        type="button"
        className="sendbar-go"
        disabled={!canSend}
        title={blocked ?? t('send.action')}
        onClick={() => void send()}
      >
        {busy ? t('send.busy') : t('send.action')}
      </button>
    </div>
  );
}

interface ScopeSwitchProps {
  /** 当前范围 */
  readonly scope: SendScope;
  /** 切换范围 */
  readonly onChange: (scope: SendScope) => void;
  /** 发送期间禁用，避免记录范围与界面不一致 */
  readonly disabled: boolean;
}

/** 发送范围的选择器；两个互斥按钮，当前项高亮。 */
function ScopeSwitch({ scope, onChange, disabled }: ScopeSwitchProps): JSX.Element {
  const options: ReadonlyArray<{ readonly value: SendScope; readonly key: string }> = [
    { value: 'current', key: 'sendlog.scope.current' },
    { value: 'all', key: 'sendlog.scope.all' },
  ];
  return (
    <div className="sendbar-scope" role="group" aria-label={t('send.scope')}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={option.value === scope ? 'scope-btn active' : 'scope-btn'}
          aria-pressed={option.value === scope}
          disabled={disabled}
          onClick={() => onChange(option.value)}
        >
          {t(option.key)}
        </button>
      ))}
    </div>
  );
}
