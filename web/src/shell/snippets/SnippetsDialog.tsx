// 快捷命令管理：分组列表、新建与编辑、删除、组内上移下移与跨组移动。
// Ref: TASK-0024 / FR-025、FR-027、DD-0001 4.3.6「快捷命令编辑器」
//
// 列表与顺序以 `snippets.json` 为准：每次写命令成功后整体刷新，界面不本地改序。
// 危险模式由核心层在保存时重算；本组件只在提交前用同一张表做二次确认。

import { useEffect, useState } from 'react';
import type { JSX } from 'react';

import { describeError } from '../../ipc/errors';
import { t } from '../../locales';
import { commandsInGroup, groupNames, groupOf, useSnippetsStore } from '../../stores/snippets';
import { useToastStore } from '../../stores/toasts';
import type { QuickCommand } from '../../types/generated/QuickCommand';
import { useUiStore } from '../../stores/ui';
import { openConfirm } from '../ui/confirm-window';
import { Dialog } from '../ui/Dialog';
import { dangerTags } from './danger';

/** 编辑中的草稿；分组用空串表示未分组，提交时转回 `null`。 */
interface Draft {
  readonly id: string;
  readonly name: string;
  readonly content: string;
  readonly group: string;
}

const EMPTY_DRAFT: Draft = { id: '', name: '', content: '', group: '' };

/** 内容文本域的初始行数；高度仍可由样式覆盖。 */
const CONTENT_ROWS = 8;

/**
 * 由命令生成草稿。
 *
 * @param command 选中的命令；`null` 表示新建
 * @returns 编辑器草稿
 */
function draftFrom(command: QuickCommand | null): Draft {
  if (command === null) {
    return EMPTY_DRAFT;
  }
  return {
    id: command.id,
    name: command.name,
    content: command.content,
    group: groupOf(command),
  };
}

/**
 * 把草稿折算成待保存命令；`danger` 由后端重算，这里只占位。
 *
 * @param draft 编辑器草稿
 * @param order 当前组内顺序；新建时由后端决定
 * @returns 待保存的快捷命令
 */
function commandFrom(draft: Draft, order: number): QuickCommand {
  const group = draft.group.trim();
  return {
    id: draft.id,
    name: draft.name,
    content: draft.content,
    group: group === '' ? null : group,
    order,
    danger: false,
  };
}

/**
 * 快捷命令管理对话框；关闭时不渲染。
 *
 * @returns 对话框节点；未打开时为 `null`
 */
export function SnippetsDialog(): JSX.Element | null {
  const open = useUiStore((state) => state.snippetsOpen);
  const closeDialog = useUiStore((state) => state.closeSnippets);
  const commands = useSnippetsStore((state) => state.commands);
  const loading = useSnippetsStore((state) => state.loading);
  const load = useSnippetsStore((state) => state.load);
  const save = useSnippetsStore((state) => state.save);
  const remove = useSnippetsStore((state) => state.remove);
  const reorder = useSnippetsStore((state) => state.reorder);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [nameError, setNameError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // 新建态与选中态互斥：新建期间即使列表非空也不回落首条（RV-0011 R-001）
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!open) {
      setCreating(false);
      return;
    }
    void load();
  }, [open, load]);

  // 刷新后沿用当前选择；新建态保持空表单；被删除或首次打开时回落到第一条
  useEffect(() => {
    if (!open || creating) {
      return;
    }
    const current = commands.find((command) => command.id === selectedId) ?? null;
    if (current !== null) {
      setDraft(draftFrom(current));
      return;
    }
    const first = commands[0] ?? null;
    setSelectedId(first?.id ?? null);
    setDraft(draftFrom(first));
  }, [open, commands, selectedId, creating]);

  if (!open) {
    return null;
  }

  const selected = commands.find((command) => command.id === selectedId) ?? null;
  const groups = groupNames(commands);
  const siblings = selected === null ? [] : commandsInGroup(commands, groupOf(selected));
  const position = selected === null ? -1 : siblings.findIndex((item) => item.id === selected.id);

  const startNew = (): void => {
    setCreating(true);
    setSelectedId(null);
    setDraft(EMPTY_DRAFT);
    setNameError(null);
  };

  const selectCommand = (command: QuickCommand): void => {
    setCreating(false);
    setSelectedId(command.id);
    setDraft(draftFrom(command));
    setNameError(null);
  };

  const reportFailure = (cause: unknown): void => {
    useToastStore.getState().push(describeError(cause, t));
  };

  const submit = async (): Promise<void> => {
    const name = draft.name.trim();
    if (name === '') {
      setNameError(t('snippets.nameRequired'));
      return;
    }
    try {
      const tags = dangerTags(draft.content);
      if (tags.length > 0) {
        const confirmed = await openConfirm({
          title: t('snippets.danger.title'),
          message: t('snippets.danger.confirm').replace('{tags}', tags.join('、')),
          confirmText: t('common.save'),
          cancelText: t('common.cancel'),
        });
        if (!confirmed) {
          return;
        }
      }
      setBusy(true);
      const isNew = creating;
      const order = isNew ? 0 : (selected?.order ?? 0);
      const payload = commandFrom({ ...draft, name }, order);
      const id = await save(isNew ? { ...payload, id: '' } : payload, isNew);
      if (id !== null) {
        setCreating(false);
        setSelectedId(id);
        setNameError(null);
      }
    } catch (cause: unknown) {
      reportFailure(cause);
    } finally {
      setBusy(false);
    }
  };

  const requestDelete = async (): Promise<void> => {
    if (selected === null) {
      return;
    }
    try {
      const confirmed = await openConfirm({
        title: t('snippets.delete.title'),
        message: t('snippets.delete.confirm').replace('{name}', selected.name),
        confirmText: t('common.delete'),
        cancelText: t('common.cancel'),
      });
      if (!confirmed) {
        return;
      }
      const done = await remove(selected.id);
      if (done) {
        setCreating(false);
        setSelectedId(null);
      }
    } catch (cause: unknown) {
      reportFailure(cause);
    }
  };

  const move = async (offset: number): Promise<void> => {
    if (selected === null || position < 0) {
      return;
    }
    const target = position + offset;
    if (target < 0 || target >= siblings.length) {
      return;
    }
    await reorder(selected.id, selected.group ?? null, target);
  };

  const footer = (
    <>
      <button type="button" className="btn" onClick={startNew}>
        {t('snippets.new')}
      </button>
      <span className="modal-spacer" />
      <button
        type="button"
        className="btn"
        disabled={selected === null || busy}
        onClick={() => {
          void requestDelete();
        }}
      >
        {t('common.delete')}
      </button>
      <button
        type="button"
        className="btn btn-primary"
        disabled={busy}
        onClick={() => {
          void submit();
        }}
      >
        {t('common.save')}
      </button>
    </>
  );

  return (
    <Dialog title={t('snippets.title')} size="md" onClose={closeDialog} footer={footer}>
      <div className="snippets">
        <div className="snippets-list">
          {commands.length === 0 && !loading ? (
            <p className="snippets-empty">{t('snippets.empty')}</p>
          ) : null}
          {groups.map((group) => (
            <div key={group === '' ? '__none__' : group} className="snippets-group">
              <p className="snippets-group-name">
                {group === '' ? t('snippets.noGroup') : group}
              </p>
              {commandsInGroup(commands, group).map((command) => (
                <div key={command.id} className="snippets-row">
                  <button
                    type="button"
                    className={command.id === selectedId ? 'snippets-item active' : 'snippets-item'}
                    onClick={() => {
                      selectCommand(command);
                    }}
                  >
                    {command.danger ? <span className="snippets-danger">⚠</span> : null}
                    <span className="snippets-name">{command.name}</span>
                  </button>
                  {command.id === selectedId ? (
                    <span className="snippets-move">
                      <button
                        type="button"
                        className="icon-btn"
                        title={t('snippets.moveUp')}
                        disabled={busy || position <= 0}
                        onClick={() => {
                          void move(-1);
                        }}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        title={t('snippets.moveDown')}
                        disabled={busy || position < 0 || position >= siblings.length - 1}
                        onClick={() => {
                          void move(1);
                        }}
                      >
                        ↓
                      </button>
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="snippets-form">
          <div className={nameError === null ? 'field' : 'field invalid'}>
            <label>
              {t('snippets.name')}
              <span className="req">*</span>
            </label>
            <input
              value={draft.name}
              spellCheck={false}
              onChange={(event) => {
                setDraft({ ...draft, name: event.target.value });
              }}
            />
            {nameError === null ? null : <p className="field-error">{nameError}</p>}
          </div>
          <div className="field">
            <label>{t('snippets.group')}</label>
            <input
              value={draft.group}
              list="snippets-groups"
              spellCheck={false}
              placeholder={t('snippets.groupHint')}
              onChange={(event) => {
                setDraft({ ...draft, group: event.target.value });
              }}
            />
            <datalist id="snippets-groups">
              {groups.filter((group) => group !== '').map((group) => (
                <option key={group} value={group} />
              ))}
            </datalist>
          </div>
          <div className="field snippets-content">
            <label>{t('snippets.content')}</label>
            <textarea
              value={draft.content}
              rows={CONTENT_ROWS}
              spellCheck={false}
              onChange={(event) => {
                setDraft({ ...draft, content: event.target.value });
              }}
            />
            <p className="field-hint">{t('snippets.contentHint')}</p>
          </div>
          {dangerTags(draft.content).length > 0 ? (
            <p className="field-warn">
              {t('snippets.dangerHint').replace('{tags}', dangerTags(draft.content).join('、'))}
            </p>
          ) : null}
        </div>
      </div>
    </Dialog>
  );
}
