// 快捷命令栏内容：一排紧凑按钮，点击把内容原样写入当前聚焦会话。
// Ref: TASK-0027 / FR-026、DD-0001 4.3.5「快捷命令的发送语义」、API-019、TP-060
// Ref: TASK-0028 / FR-026（行容器、标题与拖拽归 ToolbarHost）
//
// 与命令发送栏刻意不共用分支：这里不追加换行，要执行由命令内容自带换行；
// 会话不在 `ready` 时按钮禁用并说明原因，不发送任何字节。

import { useEffect } from 'react';
import type { JSX } from 'react';

import { sessionSendText } from '../ipc/gateway';
import { describeError } from '../ipc/errors';
import { t } from '../locales';
import { useLayoutStore } from '../stores/layout';
import { useSendLogStore } from '../stores/sendlog';
import { tabLabel, useSessionsStore } from '../stores/sessions';
import { useSnippetsStore } from '../stores/snippets';
import { useToastStore } from '../stores/toasts';
import type { QuickCommand } from '../types/generated/QuickCommand';
import { focusTabKey } from './panels/views/models';
import { aggregateSend, notReadyReason, planSend } from './send';
import type { SendPlan } from './send';

/** 按钮禁用原因：优先解释发送范围，其次解释命令内容。 */
function disabledReason(plan: SendPlan): string | null {
  if (plan.kind === 'blocked') {
    if (plan.phase === null) {
      return t(plan.blockedKey);
    }
    return notReadyReason(plan.phase, t);
  }
  return null;
}

/**
 * 把一条快捷命令原文写入当前聚焦会话，并追加一条发送记录。
 *
 * @param command 快捷命令
 * @param sessionId 目标会话标识
 * @param sessionLabel 会话展示名
 * @param suspect 会话是否处于可疑静默态
 * @returns 发送完成时兑现的 Promise
 */
async function sendCommand(
  command: QuickCommand,
  sessionId: string,
  sessionLabel: string,
  suspect: boolean,
): Promise<void> {
  try {
    await sessionSendText(sessionId, command.content, false);
    const input = aggregateSend('current', command.content, [
      { session: sessionLabel, ok: true, reason: '', suspect },
    ]);
    useSendLogStore.getState().append(input);
  } catch (error: unknown) {
    const reason = describeError(error, t);
    useToastStore.getState().push(reason);
    const input = aggregateSend('current', command.content, [
      { session: sessionLabel, ok: false, reason, suspect },
    ]);
    useSendLogStore.getState().append(input);
  }
}

/**
 * 渲染快捷命令栏。
 *
 * @returns 工具栏中的快捷命令行；无命令时显示空态提示
 */
export function QuickBar(): JSX.Element {
  const commands = useSnippetsStore((state) => state.commands);
  const loading = useSnippetsStore((state) => state.loading);
  const error = useSnippetsStore((state) => state.error);
  const load = useSnippetsStore((state) => state.load);
  const tabs = useSessionsStore((state) => state.tabs);
  const root = useLayoutStore((state) => state.root);
  const focusGroupId = useLayoutStore((state) => state.focusGroupId);

  useEffect(() => {
    if (commands.length === 0) {
      void load();
    }
  }, [commands.length, load]);

  const focusKey = focusTabKey(root, focusGroupId);
  const plan = planSend(tabs, 'current', focusKey);
  const reason = disabledReason(plan);
  const target = plan.kind === 'send' ? plan.targets[0] : undefined;
  const targetSessionId = target?.sessionId ?? null;
  const disabled = reason !== null || targetSessionId === null;

  const run = (command: QuickCommand): void => {
    if (target === undefined || targetSessionId === null) {
      return;
    }
    void sendCommand(command, targetSessionId, tabLabel(target), target.suspect);
  };

  if (commands.length === 0 && error !== null) {
    return (
      <div className="quickbar">
        <span className="quickbar-empty" title={error}>
          {t('quick.error').replace('{reason}', error)}
        </span>
        <button type="button" className="quick-btn" onClick={() => void load()}>
          {t('quick.retry')}
        </button>
      </div>
    );
  }

  return (
    <div className="quickbar">
      {commands.length === 0 ? (
        <span className="quickbar-empty">{loading ? t('quick.loading') : t('quick.empty')}</span>
      ) : (
        <div className="quickbar-list">
          {commands.map((command) => (
            <button
              key={command.id}
              type="button"
              className="quick-btn"
              disabled={disabled || command.content === ''}
              title={reason ?? command.content}
              onClick={() => run(command)}
            >
              {command.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
