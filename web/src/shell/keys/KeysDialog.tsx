// 快捷键一览与编辑：录制组合键、上限与冲突就地提示、失效项删除与全部重置。
// Ref: TASK-0022 / FR-032、DD-0001 4.3.6「快捷键编辑器」、7.3 TP-053
//
// 行数据由注册表与用户绑定合并得到；编辑先落在本地草稿，保存时逐条走 `key_save`。
// 录制期间全局按键路由暂停，否则按下的组合会先去执行动作而不是被记录。
// 草稿只在打开时播种，保存失败后仍保留未提交项，避免已修好的改动被冲掉。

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
  describeComboIssue,
  draftFromRows,
  removeCombo,
  rowTitle,
} from './model';
import type { CombosDraft } from './model';

/** 行内提示：哪一行、什么原因。 */
interface RowIssue {
  readonly actionId: string;
  readonly message: string;
}

/** 把「已保存 / 未保存」计数填进文案模板。 */
function withSaveCounts(template: string, saved: number, failed: number): string {
  return template.replace('{saved}', String(saved)).replace('{failed}', String(failed));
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
  const [issue, setIssue] = useState<RowIssue | null>(null);
  const [busy, setBusy] = useState(false);

  // 只在打开时播种草稿：保存失败重拉绑定不会冲掉未提交的改动
  useEffect(() => {
    if (!open) {
      return;
    }
    const current = buildBindingRows(
      ACTION_DESCRIPTORS,
      platform,
      useKeymapStore.getState().bindings,
    );
    setDraft(draftFromRows(current));
    setRecording(null);
    setIssue(null);
  }, [open, platform]);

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
        setIssue({ actionId: recording, message: describeComboIssue(outcome, rows, t) });
        return;
      }
      const next = new Map(draft);
      next.set(recording, outcome.combos);
      setDraft(next);
      setIssue(null);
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

  /** 用后端最新绑定重建草稿；失效项删除后调用。 */
  const reseedDraft = (): void => {
    const current = buildBindingRows(
      ACTION_DESCRIPTORS,
      platform,
      useKeymapStore.getState().bindings,
    );
    setDraft(draftFromRows(current));
    setIssue(null);
  };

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
      let saved = 0;
      let failure: unknown = null;
      for (const change of changes) {
        try {
          await save(change.action_id, change.combos, change.scope);
          saved += 1;
        } catch (cause: unknown) {
          failure = cause;
          break;
        }
      }
      setBusy(false);
      if (failure === null) {
        pushToast(t('toast.saved'));
        closeDialog();
        return;
      }
      const failed = changes.length - saved;
      const partial = withSaveCounts(t('keys.savePartial'), saved, failed);
      pushToast(`${partial} ${describeError(failure, t)}`);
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
        reseedDraft();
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
      <div className="keys-list" role="list" aria-label={t('keys.list')}>
        {rows.map((row) => {
          const combos = combosInDraft(draft, row);
          const rowClasses = ['keys-row'];
          if (row.stale) {
            rowClasses.push('keys-row-stale');
          }
          if (issue !== null && issue.actionId === row.actionId) {
            rowClasses.push('keys-row-error');
          }
          return (
            <div className={rowClasses.join(' ')} role="listitem" key={row.actionId}>
              <div className="keys-main">
                <div className="keys-name">
                  <span className="keys-title">{rowTitle(row, t)}</span>
                  <span className="keys-scope">{t(`keys.scope.${row.scope}`)}</span>
                  {row.overridden && !row.stale ? (
                    <span className="keys-custom">{t('keys.custom')}</span>
                  ) : null}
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
                            setIssue(null);
                          }}
                        >
                          ×
                        </button>
                      )}
                    </span>
                  ))}
                  {row.stale ? null : (
                    <span className="keys-limit">
                      {combos.length}/{MAX_COMBOS_PER_ACTION}
                    </span>
                  )}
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
                      disabled={busy}
                      onClick={() => {
                        setIssue(null);
                        setRecording(row.actionId);
                      }}
                    >
                      ＋
                    </button>
                  )}
                </div>
              </div>
              {issue !== null && issue.actionId === row.actionId ? (
                <p className="keys-row-issue" role="alert">
                  {issue.message}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
    </Dialog>
  );
}
