// 快捷键一览与编辑：录制组合键、上限与冲突就地提示、失效项删除与全部重置。
// Ref: TASK-0022 / FR-032、DD-0001 4.3.6「快捷键编辑器」、7.3 TP-053
//
// 行数据由注册表与用户绑定合并得到；编辑先落在本地草稿，保存时逐条走 `key_save`。
// 录制期间全局按键路由暂停，否则按下的组合会先去执行动作而不是被记录。

import { useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';

import { comboFromEvent, currentPlatform } from '../../actions/key';
import { formatCombo } from '../../actions/menu';
import { ACTION_DESCRIPTORS, MAX_COMBOS_PER_ACTION } from '../../actions/registry';
import { describeError } from '../../ipc/errors';
import { t } from '../../locales';
import { useKeymapStore } from '../../stores/keymap';
import { useToastStore } from '../../stores/toasts';
import { useUiStore } from '../../stores/ui';
import { openConfirm } from '../ui/confirm-window';
import { Dialog } from '../ui/Dialog';
import {
  addCombo,
  bareCtrlCombos,
  buildBindingRows,
  changedBindings,
  combosInDraft,
  draftFromRows,
  removeCombo,
} from './model';
import type { BindingRow, ComboOutcome, CombosDraft } from './model';

/** 增删失败时给用户看的说明。 */
function describeIssue(outcome: ComboOutcome, rows: readonly BindingRow[]): string {
  if (outcome.ok) {
    return '';
  }
  const combo = formatCombo(outcome.combo);
  if (outcome.issue === 'limit') {
    return t('keys.issue.limit');
  }
  if (outcome.issue === 'duplicate') {
    return `${combo} ${t('keys.issue.duplicate')}`;
  }
  const owner = rows.find((row) => row.actionId === outcome.ownerActionId);
  const ownerLabel = owner === undefined ? (outcome.ownerActionId ?? '') : t(owner.titleKey ?? owner.actionId);
  return `${combo} ${t('keys.issue.conflict')} ${ownerLabel}`;
}

/** 一行动作的标题：注册表动作取文案键，失效项直接显示动作标识。 */
function rowTitle(row: BindingRow): string {
  if (row.titleKey === null) {
    return row.actionId;
  }
  return t(row.titleKey);
}

export function KeysDialog(): JSX.Element | null {
  const open = useUiStore((state) => state.keysDialogOpen);
  const closeDialog = useUiStore((state) => state.closeKeysDialog);
  const setKeysRecording = useUiStore((state) => state.setKeysRecording);
  const bindings = useKeymapStore((state) => state.bindings);
  const save = useKeymapStore((state) => state.save);
  const reset = useKeymapStore((state) => state.reset);
  const pushToast = useToastStore((state) => state.push);

  const platform = currentPlatform();
  const rows = useMemo(
    () => buildBindingRows(ACTION_DESCRIPTORS, platform, bindings),
    [platform, bindings],
  );
  const [draft, setDraft] = useState<CombosDraft>(() => new Map());
  const [recording, setRecording] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  // 绑定从后端回来后重置草稿；编辑期间 `rows` 不变，不会冲掉未保存的改动
  useEffect(() => {
    if (!open) {
      return;
    }
    setDraft(draftFromRows(rows));
  }, [open, rows]);

  // 录制态：捕获阶段吃掉按键，交给归一函数；Esc 取消，无法归一继续等待
  useEffect(() => {
    if (recording === null) {
      return;
    }
    setKeysRecording(true);
    const handleKeyDown = (event: KeyboardEvent): void => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') {
        setRecording(null);
        return;
      }
      const combo = comboFromEvent(event);
      if (combo === null) {
        return;
      }
      const outcome = addCombo(rows, draft, recording, combo);
      if (!outcome.ok) {
        setMessage(describeIssue(outcome, rows));
        return;
      }
      const next = new Map(draft);
      next.set(recording, outcome.combos);
      setDraft(next);
      setMessage('');
      setRecording(null);
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      setKeysRecording(false);
    };
  }, [recording, rows, draft, setKeysRecording]);

  const changes = useMemo(() => changedBindings(rows, draft), [rows, draft]);

  if (!open) {
    return null;
  }

  const handleSave = (): void => {
    if (changes.length === 0) {
      closeDialog();
      return;
    }
    const bare = changes.flatMap((change) => bareCtrlCombos(change.combos));
    void (async () => {
      if (bare.length > 0) {
        const combos = bare.map((combo) => formatCombo(combo)).join('、');
        const confirmed = await openConfirm({
          title: t('keys.confirm.bareCtrl.title'),
          message: `${t('keys.confirm.bareCtrl.message')}\n${combos}`,
          confirmText: t('common.confirm'),
          cancelText: t('common.cancel'),
        });
        if (!confirmed) {
          return;
        }
      }
      setBusy(true);
      try {
        for (const change of changes) {
          await save(change.action_id, change.combos, change.scope);
        }
        pushToast(t('toast.saved'));
        closeDialog();
      } catch (cause: unknown) {
        pushToast(describeError(cause, t));
      } finally {
        setBusy(false);
      }
    })();
  };

  const handleReset = (): void => {
    void (async () => {
      const confirmed = await openConfirm({
        title: t('keys.resetConfirm.title'),
        message: t('keys.resetConfirm.message'),
        confirmText: t('common.confirm'),
        cancelText: t('common.cancel'),
      });
      if (!confirmed) {
        return;
      }
      setBusy(true);
      try {
        await reset([]);
        pushToast(t('toast.saved'));
        closeDialog();
      } catch (cause: unknown) {
        pushToast(describeError(cause, t));
      } finally {
        setBusy(false);
      }
    })();
  };

  const handleDeleteStale = (actionId: string): void => {
    void (async () => {
      setBusy(true);
      try {
        await reset([actionId]);
      } catch (cause: unknown) {
        pushToast(describeError(cause, t));
      } finally {
        setBusy(false);
      }
    })();
  };

  return (
    <Dialog
      title={t('keys.title')}
      size="md"
      onClose={closeDialog}
      footer={
        <>
          <button
            type="button"
            className="btn btn-ghost keys-reset"
            disabled={busy}
            onClick={handleReset}
          >
            {t('keys.reset')}
          </button>
          <button type="button" className="btn" disabled={busy} onClick={closeDialog}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || changes.length === 0}
            onClick={handleSave}
          >
            {t('common.save')}
          </button>
        </>
      }
    >
      <p className="keys-hint">{t('keys.hint')}</p>
      {message === '' ? null : <div className="keys-message">{message}</div>}
      <div className="keys-list" role="list" aria-label={t('keys.list')}>
        {rows.map((row) => {
          const combos = combosInDraft(draft, row);
          return (
            <div
              className={row.stale ? 'keys-row keys-row-stale' : 'keys-row'}
              role="listitem"
              key={row.actionId}
            >
              <div className="keys-name">
                <span className="keys-title">{rowTitle(row)}</span>
                <span className="keys-scope">{t(`keys.scope.${row.scope}`)}</span>
                {row.stale ? <span className="keys-stale">{t('keys.stale')}</span> : null}
              </div>
              <div className="keys-combos">
                {combos.map((combo) => (
                  <span className="keys-chip" key={combo}>
                    {formatCombo(combo)}
                    {row.stale ? null : (
                      <button
                        type="button"
                        className="keys-chip-remove"
                        aria-label={`${t('keys.remove')} ${formatCombo(combo)}`}
                        disabled={busy}
                        onClick={() => {
                          setDraft(removeCombo(draft, row.actionId, combo));
                        }}
                      >
                        ×
                      </button>
                    )}
                  </span>
                ))}
                {recording === row.actionId ? (
                  <span className="keys-recording">{t('keys.recording')}</span>
                ) : null}
                {row.stale ? (
                  <button
                    type="button"
                    className="btn btn-ghost keys-stale-delete"
                    disabled={busy}
                    onClick={() => {
                      handleDeleteStale(row.actionId);
                    }}
                  >
                    {t('keys.staleDelete')}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="keys-add"
                    aria-label={t('keys.add')}
                    title={t('keys.add')}
                    disabled={busy || combos.length >= MAX_COMBOS_PER_ACTION}
                    onClick={() => {
                      setMessage('');
                      setRecording(row.actionId);
                    }}
                  >
                    ＋
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </Dialog>
  );
}
