// 连接编辑器：基本、隧道、高级三个页签，固定外框，内容区自己滚动。
// Ref: TASK-0005 / DD-0001 4.3.6「编辑器与对话框」、5.1 API-008/API-009
//
// 保存前不做本地校验，字段级错误一律以后端 `hint_ref` 为准，避免两套规则分叉。

import { useEffect, useState } from 'react';
import type { ChangeEvent, JSX } from 'react';

import { describeError, isAppError } from '../../ipc/errors';
import { connGet, connSave } from '../../ipc/gateway';
import { t } from '../../locales';
import type { AuthConfig } from '../../types/generated/AuthConfig';
import type { Connection } from '../../types/generated/Connection';
import type { ConnectionOverrides } from '../../types/generated/ConnectionOverrides';
import type { Group } from '../../types/generated/Group';
import type { HostKeyPolicy } from '../../types/generated/HostKeyPolicy';
import type { TunnelKind } from '../../types/generated/TunnelKind';
import type { TunnelRule } from '../../types/generated/TunnelRule';

/** 打开编辑器的目标。 */
export type EditorTarget =
  | { readonly kind: 'new'; readonly groupId: string | null }
  | { readonly kind: 'edit'; readonly id: string };

interface ConnectionEditorProps {
  readonly target: EditorTarget;
  readonly groups: readonly Group[];
  readonly onClose: () => void;
  readonly onSaved: (message: string) => void;
}

type Tab = 'basic' | 'tunnel' | 'advanced';

let localSequence = 0;

function localId(prefix: string): string {
  localSequence += 1;
  return `${prefix}-${localSequence}-${Date.now().toString(36)}`;
}

function emptyConnection(groupId: string | null): Connection {
  return {
    id: '',
    name: '',
    host: '',
    port: 22,
    user: '',
    auth: {
      kind: 'password',
      password_ref: null,
      key_path: null,
      passphrase_ref: null,
      remember: true,
    },
    group_id: groupId,
    color: null,
    note: null,
    tunnels: [],
    overrides: {},
    order: 0,
    created_at: 0,
    updated_at: 0,
    last_used_at: null,
  };
}

function emptyTunnel(): TunnelRule {
  return {
    id: localId('tunnel'),
    kind: 'local',
    bind_addr: '127.0.0.1',
    bind_port: 8080,
    target_host: '',
    target_port: 22,
    enabled: true,
  };
}

interface FieldProps {
  readonly label: string;
  readonly required?: boolean;
  readonly error?: string | null;
  readonly hint?: string;
  readonly children: JSX.Element;
}

function Field({ label, required, error, hint, children }: FieldProps): JSX.Element {
  return (
    <div className={error ? 'field invalid' : 'field'}>
      <label>
        {label}
        {required ? <span className="req">*</span> : null}
      </label>
      {children}
      {hint ? <p className="field-hint">{hint}</p> : null}
      {error ? <p className="field-error">{error}</p> : null}
    </div>
  );
}

function numberFrom(event: ChangeEvent<HTMLInputElement>): number {
  return event.target.value === '' ? 0 : Number(event.target.value);
}

function optionalNumberFrom(event: ChangeEvent<HTMLInputElement>): number | undefined {
  if (event.target.value === '') {
    return undefined;
  }
  return Number(event.target.value);
}

export function ConnectionEditor({
  target,
  groups,
  onClose,
  onSaved,
}: ConnectionEditorProps): JSX.Element {
  const [draft, setDraft] = useState<Connection | null>(null);
  const [tab, setTab] = useState<Tab>('basic');
  const [error, setError] = useState<string | null>(null);
  const [field, setField] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isNew = target.kind === 'new';

  useEffect(() => {
    let cancelled = false;
    if (target.kind === 'new') {
      setDraft(emptyConnection(target.groupId));
      return;
    }
    connGet(target.id)
      .then((connection) => {
        if (!cancelled) {
          setDraft(connection);
        }
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(describeError(cause, t));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [target]);

  const update = <K extends keyof Connection>(key: K, value: Connection[K]): void => {
    setDraft((previous) => (previous === null ? previous : { ...previous, [key]: value }));
  };

  const updateAuth = (patch: Partial<AuthConfig>): void => {
    setDraft((previous) =>
      previous === null ? previous : { ...previous, auth: { ...previous.auth, ...patch } },
    );
  };

  const setOverride = <K extends keyof ConnectionOverrides>(
    key: K,
    value: ConnectionOverrides[K] | undefined,
  ): void => {
    setDraft((previous) => {
      if (previous === null) {
        return previous;
      }
      const overrides: Record<string, unknown> = { ...previous.overrides };
      if (value === undefined) {
        delete overrides[key];
      } else {
        overrides[key] = value;
      }
      return { ...previous, overrides: overrides as ConnectionOverrides };
    });
  };

  const patchTunnel = (index: number, patch: Partial<TunnelRule>): void => {
    setDraft((previous) => {
      if (previous === null) {
        return previous;
      }
      const tunnels = previous.tunnels.map((rule, position) =>
        position === index ? { ...rule, ...patch } : rule,
      );
      return { ...previous, tunnels };
    });
  };

  const submit = async (): Promise<void> => {
    if (draft === null || busy) {
      return;
    }
    setBusy(true);
    setError(null);
    setField(null);
    const payload: Connection = {
      ...draft,
      name: draft.name.trim(),
      host: draft.host.trim(),
      user: draft.user.trim(),
      note: draft.note !== null && draft.note.trim() !== '' ? draft.note : null,
      tunnels: draft.tunnels.map((rule) => ({
        ...rule,
        target_host:
          rule.target_host !== null && rule.target_host.trim() !== ''
            ? rule.target_host.trim()
            : null,
      })),
    };
    try {
      await connSave(payload, isNew);
      onSaved(isNew ? t('toast.created') : t('toast.saved'));
    } catch (cause: unknown) {
      setError(describeError(cause, t));
      if (isAppError(cause) && typeof cause.hint_ref === 'string') {
        const reference = cause.hint_ref.replace(/^conn\./, '');
        setField(reference);
        if (reference.startsWith('tunnels')) {
          setTab('tunnel');
        } else if (reference.startsWith('overrides')) {
          setTab('advanced');
        } else {
          setTab('basic');
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const invalid = (name: string): string | null => (field === name ? error : null);

  return (
    <div
      className="modal-mask"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="modal" role="dialog" aria-modal="true">
        <div className="modal-head">
          <span className="modal-title">
            {isNew ? t('editor.title.new') : t('editor.title.edit')}
          </span>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close')}>
            ✕
          </button>
        </div>

        <div className="tabs-line">
          <button
            type="button"
            className={tab === 'basic' ? 'on' : ''}
            onClick={() => {
              setTab('basic');
            }}
          >
            {t('editor.tab.basic')}
          </button>
          <button
            type="button"
            className={tab === 'tunnel' ? 'on' : ''}
            onClick={() => {
              setTab('tunnel');
            }}
          >
            {t('editor.tab.tunnel')}
          </button>
          <button
            type="button"
            className={tab === 'advanced' ? 'on' : ''}
            onClick={() => {
              setTab('advanced');
            }}
          >
            {t('editor.tab.advanced')}
          </button>
        </div>

        <div className="modal-body">
          {error !== null && field === null ? <p className="form-error">{error}</p> : null}
          {draft === null ? (
            <p className="empty-hint">{t('connections.loading')}</p>
          ) : tab === 'basic' ? (
            <>
              <Field label={t('editor.field.name')} required error={invalid('name')}>
                <input
                  value={draft.name}
                  autoFocus
                  onChange={(event) => {
                    update('name', event.target.value);
                  }}
                />
              </Field>
              <div className="grid2">
                <Field label={t('editor.field.host')} required error={invalid('host')}>
                  <input
                    value={draft.host}
                    spellCheck={false}
                    onChange={(event) => {
                      update('host', event.target.value);
                    }}
                  />
                </Field>
                <Field label={t('editor.field.port')} required error={invalid('port')}>
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={draft.port}
                    onChange={(event) => {
                      update('port', numberFrom(event));
                    }}
                  />
                </Field>
                <Field label={t('editor.field.user')} required error={invalid('user')}>
                  <input
                    value={draft.user}
                    spellCheck={false}
                    onChange={(event) => {
                      update('user', event.target.value);
                    }}
                  />
                </Field>
                <Field label={t('editor.field.group')} error={invalid('group_id')}>
                  <select
                    value={draft.group_id ?? ''}
                    onChange={(event) => {
                      update('group_id', event.target.value === '' ? null : event.target.value);
                    }}
                  >
                    <option value="">{t('editor.field.noGroup')}</option>
                    {groups.map((group) => (
                      <option key={group.id} value={group.id}>
                        {group.name}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              <Field label={t('editor.field.auth')}>
                <div className="seg">
                  <button
                    type="button"
                    className={draft.auth.kind === 'password' ? 'on' : ''}
                    onClick={() => {
                      updateAuth({ kind: 'password' });
                    }}
                  >
                    {t('editor.auth.password')}
                  </button>
                  <button
                    type="button"
                    className={draft.auth.kind === 'publickey' ? 'on' : ''}
                    onClick={() => {
                      updateAuth({ kind: 'publickey' });
                    }}
                  >
                    {t('editor.auth.publickey')}
                  </button>
                </div>
              </Field>

              {draft.auth.kind === 'password' ? (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={draft.auth.remember}
                    onChange={(event) => {
                      updateAuth({ remember: event.target.checked });
                    }}
                  />
                  <span>
                    {t('editor.auth.remember')}
                    <span className="field-hint">{t('editor.auth.rememberHint')}</span>
                  </span>
                </label>
              ) : (
                <Field label={t('editor.field.keyPath')} error={invalid('auth.key_path')}>
                  <input
                    value={draft.auth.key_path ?? ''}
                    spellCheck={false}
                    placeholder={t('editor.field.keyPathHint')}
                    onChange={(event) => {
                      updateAuth({
                        key_path: event.target.value === '' ? null : event.target.value,
                      });
                    }}
                  />
                </Field>
              )}

              <div className="grid2">
                <Field label={t('editor.field.color')} error={invalid('color')}>
                  <div className="color-row">
                    <input
                      value={draft.color ?? ''}
                      spellCheck={false}
                      placeholder={t('editor.field.colorHint')}
                      onChange={(event) => {
                        update('color', event.target.value === '' ? null : event.target.value);
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => {
                        update('color', null);
                      }}
                    >
                      {t('editor.color.none')}
                    </button>
                  </div>
                </Field>
                <div />
              </div>

              <Field label={t('editor.field.note')}>
                <textarea
                  rows={3}
                  value={draft.note ?? ''}
                  onChange={(event) => {
                    update('note', event.target.value === '' ? null : event.target.value);
                  }}
                />
              </Field>
            </>
          ) : tab === 'tunnel' ? (
            <>
              <div className="rules">
                <div className="rules-head">
                  <span>{t('editor.tunnel.kind')}</span>
                  <span>{t('editor.tunnel.bindAddr')}</span>
                  <span>{t('editor.tunnel.bindPort')}</span>
                  <span>{t('editor.tunnel.targetHost')}</span>
                  <span>{t('editor.tunnel.targetPort')}</span>
                  <span>{t('editor.tunnel.enabled')}</span>
                  <span />
                </div>
                {draft.tunnels.length === 0 ? (
                  <p className="empty-hint">{t('editor.tunnel.empty')}</p>
                ) : (
                  draft.tunnels.map((rule, index) => {
                    const dynamic = rule.kind === 'dynamic';
                    const rowError =
                      field !== null && field.startsWith(`tunnels[${index}]`) ? error : null;
                    return (
                      <div key={rule.id} className="rules-block">
                        <div className={rowError ? 'rules-row invalid' : 'rules-row'}>
                          <select
                            value={rule.kind}
                            onChange={(event) => {
                              patchTunnel(index, { kind: event.target.value as TunnelKind });
                            }}
                          >
                            <option value="local">{t('editor.tunnel.local')}</option>
                            <option value="remote">{t('editor.tunnel.remote')}</option>
                            <option value="dynamic">{t('editor.tunnel.dynamic')}</option>
                          </select>
                          <input
                            value={rule.bind_addr}
                            spellCheck={false}
                            onChange={(event) => {
                              patchTunnel(index, { bind_addr: event.target.value });
                            }}
                          />
                          <input
                            type="number"
                            min={1}
                            max={65535}
                            value={rule.bind_port}
                            onChange={(event) => {
                              patchTunnel(index, { bind_port: numberFrom(event) });
                            }}
                          />
                          <input
                            value={rule.target_host ?? ''}
                            disabled={dynamic}
                            spellCheck={false}
                            onChange={(event) => {
                              patchTunnel(index, { target_host: event.target.value });
                            }}
                          />
                          <input
                            type="number"
                            min={1}
                            max={65535}
                            disabled={dynamic}
                            value={rule.target_port ?? ''}
                            onChange={(event) => {
                              patchTunnel(index, {
                                target_port: optionalNumberFrom(event) ?? null,
                              });
                            }}
                          />
                          <input
                            type="checkbox"
                            checked={rule.enabled}
                            onChange={(event) => {
                              patchTunnel(index, { enabled: event.target.checked });
                            }}
                          />
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={t('common.delete')}
                            onClick={() => {
                              update(
                                'tunnels',
                                draft.tunnels.filter((_, position) => position !== index),
                              );
                            }}
                          >
                            ✕
                          </button>
                        </div>
                        {rowError !== null ? <p className="rules-error">{rowError}</p> : null}
                      </div>
                    );
                  })
                )}
              </div>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  update('tunnels', [...draft.tunnels, emptyTunnel()]);
                }}
              >
                {t('editor.tunnel.add')}
              </button>
            </>
          ) : (
            <div className="advanced">
              <p className="section-title">{t('editor.group.connection')}</p>
              <div className="grid2">
                <Field label={t('editor.override.connectTimeout')} error={invalid('overrides.connect_timeout_s')}>
                  <input
                    type="number"
                    min={3}
                    max={120}
                    value={draft.overrides.connect_timeout_s ?? ''}
                    placeholder={t('editor.override.inherit')}
                    onChange={(event) => {
                      setOverride('connect_timeout_s', optionalNumberFrom(event));
                    }}
                  />
                </Field>
                <Field label={t('editor.override.keepalive')} error={invalid('overrides.keepalive_s')}>
                  <input
                    type="number"
                    min={0}
                    max={600}
                    value={draft.overrides.keepalive_s ?? ''}
                    placeholder={t('editor.override.inherit')}
                    onChange={(event) => {
                      setOverride('keepalive_s', optionalNumberFrom(event));
                    }}
                  />
                </Field>
                <Field label={t('editor.override.silentCycles')} error={invalid('overrides.keepalive_silent_cycles')}>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={draft.overrides.keepalive_silent_cycles ?? ''}
                    placeholder={t('editor.override.inherit')}
                    onChange={(event) => {
                      setOverride('keepalive_silent_cycles', optionalNumberFrom(event));
                    }}
                  />
                </Field>
                <Field label={t('editor.override.loginCommand')}>
                  <input
                    value={draft.overrides.login_command ?? ''}
                    placeholder={t('editor.override.inherit')}
                    onChange={(event) => {
                      setOverride(
                        'login_command',
                        event.target.value === '' ? undefined : event.target.value,
                      );
                    }}
                  />
                </Field>
              </div>

              <p className="section-title">{t('editor.group.auth')}</p>
              <div className="grid2">
                <Field label={t('editor.override.keyPath')}>
                  <input
                    value={draft.overrides.key_path ?? ''}
                    spellCheck={false}
                    placeholder={t('editor.override.inherit')}
                    onChange={(event) => {
                      setOverride(
                        'key_path',
                        event.target.value === '' ? undefined : event.target.value,
                      );
                    }}
                  />
                </Field>
                <Field label={t('editor.override.promptTimeout')} error={invalid('overrides.auth_prompt_timeout_s')}>
                  <input
                    type="number"
                    min={30}
                    max={600}
                    value={draft.overrides.auth_prompt_timeout_s ?? ''}
                    placeholder={t('editor.override.inherit')}
                    onChange={(event) => {
                      setOverride('auth_prompt_timeout_s', optionalNumberFrom(event));
                    }}
                  />
                </Field>
                <Field label={t('editor.override.hostkey')}>
                  <select
                    value={draft.overrides.hostkey_policy ?? ''}
                    onChange={(event) => {
                      const value = event.target.value;
                      setOverride(
                        'hostkey_policy',
                        value === '' ? undefined : (value as HostKeyPolicy),
                      );
                    }}
                  >
                    <option value="">{t('editor.override.inherit')}</option>
                    <option value="ask">{t('editor.hostkey.ask')}</option>
                    <option value="strict">{t('editor.hostkey.strict')}</option>
                  </select>
                </Field>
                <Field label={t('editor.override.savePassword')}>
                  <select
                    value={
                      draft.overrides.save_password === undefined
                        ? ''
                        : draft.overrides.save_password
                          ? 'yes'
                          : 'no'
                    }
                    onChange={(event) => {
                      const value = event.target.value;
                      setOverride(
                        'save_password',
                        value === '' ? undefined : value === 'yes',
                      );
                    }}
                  >
                    <option value="">{t('editor.override.inherit')}</option>
                    <option value="yes">{t('common.yes')}</option>
                    <option value="no">{t('common.no')}</option>
                  </select>
                </Field>
              </div>

              <p className="section-title">{t('editor.group.terminal')}</p>
              <div className="grid2">
                <Field label={t('editor.override.encoding')}>
                  <select
                    value={draft.overrides.encoding ?? ''}
                    onChange={(event) => {
                      const value = event.target.value;
                      setOverride('encoding', value === '' ? undefined : value);
                    }}
                  >
                    <option value="">{t('editor.override.inherit')}</option>
                    <option value="UTF-8">UTF-8</option>
                    <option value="GBK">GBK</option>
                  </select>
                </Field>
                <Field label={t('editor.override.term')}>
                  <input
                    value={draft.overrides.term_type ?? ''}
                    placeholder={t('editor.override.inherit')}
                    onChange={(event) => {
                      setOverride(
                        'term_type',
                        event.target.value === '' ? undefined : event.target.value,
                      );
                    }}
                  />
                </Field>
                <Field label={t('editor.override.scrollback')} error={invalid('overrides.scrollback_lines')}>
                  <input
                    type="number"
                    min={1000}
                    max={1000000}
                    value={draft.overrides.scrollback_lines ?? ''}
                    placeholder={t('editor.override.inherit')}
                    onChange={(event) => {
                      setOverride('scrollback_lines', optionalNumberFrom(event));
                    }}
                  />
                </Field>
              </div>

              <p className="section-title">{t('editor.group.forward')}</p>
              <div className="grid2">
                <Field label={t('editor.override.listenAddr')}>
                  <input
                    value={draft.overrides.listen_addr ?? ''}
                    placeholder={t('editor.override.inherit')}
                    onChange={(event) => {
                      setOverride(
                        'listen_addr',
                        event.target.value === '' ? undefined : event.target.value,
                      );
                    }}
                  />
                </Field>
              </div>
            </div>
          )}
        </div>

        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || draft === null}
            onClick={() => {
              void submit();
            }}
          >
            {t('common.save')}
          </button>
        </div>
      </div>
    </div>
  );
}
