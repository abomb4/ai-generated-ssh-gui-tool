// 命令发送栏：范围二选一、Enter 发送、Shift+Enter 换行，批量发送结果聚合成一条记录。
// Ref: TASK-0027 / FR-023、FR-024、DD-0001 4.3.5「工具栏」「快捷命令的发送语义」、API-019、TP-057
//
// 范围与文本只按运行期记忆，不落盘。只有 `ready` 会话写入；非 `ready` 会话不写，
// 只进失败明细，因此「发送」不会因为某个会话掉线而半途中断其余会话。

import { useState } from 'react';
import type { JSX, KeyboardEvent } from 'react';

import { sessionSendText } from '../ipc/gateway';
import { describeError } from '../ipc/errors';
import { t } from '../locales';
import { useLayoutStore } from '../stores/layout';
import { useSendLogStore } from '../stores/sendlog';
import type { SendScope } from '../stores/sendlog';
import { tabLabel, useSessionsStore } from '../stores/sessions';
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

/**
 * 渲染命令发送栏。
 *
 * @returns 工具栏中的发送行；范围与输入只在本组件内按运行期记忆
 */
export function SendBar(): JSX.Element {
  const [scope, setScope] = useState<SendScope>('current');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const tabs = useSessionsStore((state) => state.tabs);
  const root = useLayoutStore((state) => state.root);
  const focusGroupId = useLayoutStore((state) => state.focusGroupId);

  const focusKey = focusTabKey(root, focusGroupId);
  const plan = planSend(tabs, scope, focusKey);
  const blocked = plan.kind === 'blocked' ? blockedText(plan) : null;
  const canSend = plan.kind === 'send' && text.trim() !== '' && !busy;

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
    setText('');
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

  return (
    <div className="toolbar-row sendbar" data-focus-area="toolbar">
      <ScopeSwitch scope={scope} onChange={setScope} />
      <textarea
        className="sendbar-input"
        rows={1}
        value={text}
        placeholder={t('send.placeholder')}
        aria-label={t('send.placeholder')}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
      />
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
}

/** 发送范围的选择器；两个互斥按钮，当前项高亮。 */
function ScopeSwitch({ scope, onChange }: ScopeSwitchProps): JSX.Element {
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
          onClick={() => onChange(option.value)}
        >
          {t(option.key)}
        </button>
      ))}
    </div>
  );
}
