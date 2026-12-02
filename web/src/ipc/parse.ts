// 边界校验：把 IPC 返回的 unknown 收窄成内部类型。
// Ref: TASK-0004、TASK-0014 / FR-059、FR-060、API-116、ARCH-0001 8.3「类型契约」、.harness/standards/js-ts.md
// Ref: TASK-0024 / FR-025（快捷命令的逐字段边界校验）
//
// 类型只存在于编译期，跨进程回来的 JSON 必须先运行时校验再当内部类型使用。

import type { AppInfo } from '../types/generated/AppInfo';
import type { AuthConfig } from '../types/generated/AuthConfig';
import type { ConfigSnapshot } from '../types/generated/ConfigSnapshot';
import type { Connection } from '../types/generated/Connection';
import type { ConnectionOverrides } from '../types/generated/ConnectionOverrides';
import type { ConnectionView } from '../types/generated/ConnectionView';
import type { Group } from '../types/generated/Group';
import type { HostKeyPolicy } from '../types/generated/HostKeyPolicy';
import type { Keybinding } from '../types/generated/Keybinding';
import type { MemorySnapshot } from '../types/generated/MemorySnapshot';
import type { QuickCommand } from '../types/generated/QuickCommand';
import type { TunnelRule } from '../types/generated/TunnelRule';
import type { EffectivePrefs } from '../types/generated/EffectivePrefs';
import type { PrefValue } from '../types/generated/PrefValue';
import type { PrefsSnapshot } from '../types/generated/PrefsSnapshot';
import type { ThemeMode } from '../types/generated/ThemeMode';

const THEME_MODES: readonly string[] = ['light', 'dark', 'auto'];
const BUILD_FLAVORS: readonly string[] = ['installer', 'portable'];

function asRecord(value: unknown, where: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new TypeError(`${where} 必须是对象`);
  }
  return value as Record<string, unknown>;
}

function asString(value: unknown, where: string): string {
  if (typeof value !== 'string') {
    throw new TypeError(`${where} 必须是字符串`);
  }
  return value;
}

function asBoolean(value: unknown, where: string): boolean {
  if (typeof value !== 'boolean') {
    throw new TypeError(`${where} 必须是布尔值`);
  }
  return value;
}

function asNumber(value: unknown, where: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${where} 必须是有限数字`);
  }
  return value;
}

/** 校验 `app:mem` 载荷；字段缺失、状态非法或数字非有限时抛 `TypeError`。 */
export function parseAppMem(value: unknown): MemorySnapshot {
  const record = asRecord(value, 'app:mem');
  const status = asString(record.status, 'app:mem.status');
  if (status !== 'ok' && status !== 'failed' && status !== 'unsupported') {
    throw new TypeError(`app:mem.status 取值非法：${status}`);
  }
  return {
    status,
    platform_supported: asBoolean(record.platform_supported, 'app:mem.platform_supported'),
    self_bytes: asNumber(record.self_bytes, 'app:mem.self_bytes'),
    webview_bytes: asNumber(record.webview_bytes, 'app:mem.webview_bytes'),
    total_bytes: asNumber(record.total_bytes, 'app:mem.total_bytes'),
    process_count: asNumber(record.process_count, 'app:mem.process_count'),
    sampled_at_ms: asNumber(record.sampled_at_ms, 'app:mem.sampled_at_ms'),
  };
}

function asPrefValue(value: unknown, where: string): PrefValue {
  if (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
    return value;
  }
  if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
    return value as string[];
  }
  throw new TypeError(`${where} 不是合法的配置值`);
}

function asPrefValues(value: unknown, where: string): Record<string, PrefValue> {
  const record = asRecord(value, where);
  const values: Record<string, PrefValue> = {};
  for (const [key, item] of Object.entries(record)) {
    values[key] = asPrefValue(item, `${where}.${key}`);
  }
  return values;
}

function asEffectivePrefs(value: unknown): EffectivePrefs {
  const record = asRecord(value, 'pref_snapshot.effective');
  const themeMode = asString(record.theme_mode, 'pref_snapshot.effective.theme_mode');
  if (!THEME_MODES.includes(themeMode)) {
    throw new TypeError(`pref_snapshot.effective.theme_mode 取值非法：${themeMode}`);
  }
  return {
    theme_mode: themeMode as ThemeMode,
    dark: asBoolean(record.dark, 'pref_snapshot.effective.dark'),
    zoom_percent: asNumber(record.zoom_percent, 'pref_snapshot.effective.zoom_percent'),
    show_tab_close: asBoolean(record.show_tab_close, 'pref_snapshot.effective.show_tab_close'),
    language: asString(record.language, 'pref_snapshot.effective.language'),
  };
}

/** 校验并收窄 `app_info` 的返回值。 */
export function parseAppInfo(value: unknown): AppInfo {
  const record = asRecord(value, 'app_info');
  const flavor = asString(record.build_flavor, 'app_info.build_flavor');
  if (!BUILD_FLAVORS.includes(flavor)) {
    throw new TypeError(`app_info.build_flavor 取值非法：${flavor}`);
  }
  return {
    version: asString(record.version, 'app_info.version'),
    build_flavor: flavor as AppInfo['build_flavor'],
    config_dir: asString(record.config_dir, 'app_info.config_dir'),
    data_dir: asString(record.data_dir, 'app_info.data_dir'),
    platform: asString(record.platform, 'app_info.platform'),
    arch: asString(record.arch, 'app_info.arch'),
  };
}

/** 校验并收窄 `pref_snapshot` 的返回值。 */
export function parsePrefsSnapshot(value: unknown): PrefsSnapshot {
  const record = asRecord(value, 'pref_snapshot');
  return {
    values: asPrefValues(record.values, 'pref_snapshot.values'),
    effective: asEffectivePrefs(record.effective),
  };
}

// ---------------------------------------------------------------------------
// 连接库（CMP-011）：cfg_read、conn_get、conn_list 的边界校验
// ---------------------------------------------------------------------------

const AUTH_KINDS: readonly string[] = ['password', 'publickey'];
const TUNNEL_KINDS: readonly string[] = ['local', 'remote', 'dynamic'];
const HOSTKEY_POLICIES: readonly string[] = ['ask', 'strict'];

function asStringOrNull(value: unknown, where: string): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  return asString(value, where);
}

function asNumberOrNull(value: unknown, where: string): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  return asNumber(value, where);
}

function asArray(value: unknown, where: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new TypeError(`${where} 必须是数组`);
  }
  return value;
}

function asEnum<T extends string>(value: unknown, allowed: readonly string[], where: string): T {
  const text = asString(value, where);
  if (!allowed.includes(text)) {
    throw new TypeError(`${where} 取值非法：${text}`);
  }
  return text as T;
}

/** 校验并收窄一个分组。 */
export function parseGroup(value: unknown, where = 'group'): Group {
  const record = asRecord(value, where);
  return {
    id: asString(record.id, `${where}.id`),
    name: asString(record.name, `${where}.name`),
    parent_id: asStringOrNull(record.parent_id, `${where}.parent_id`),
    order: asNumber(record.order, `${where}.order`),
    collapsed: asBoolean(record.collapsed, `${where}.collapsed`),
  };
}

function parseAuth(value: unknown, where: string): AuthConfig {
  const record = asRecord(value, where);
  return {
    kind: asEnum<AuthConfig['kind']>(record.kind, AUTH_KINDS, `${where}.kind`),
    password_ref: asStringOrNull(record.password_ref, `${where}.password_ref`),
    key_path: asStringOrNull(record.key_path, `${where}.key_path`),
    passphrase_ref: asStringOrNull(record.passphrase_ref, `${where}.passphrase_ref`),
    remember: asBoolean(record.remember, `${where}.remember`),
  };
}

function parseTunnel(value: unknown, where: string): TunnelRule {
  const record = asRecord(value, where);
  return {
    id: asString(record.id, `${where}.id`),
    kind: asEnum<TunnelRule['kind']>(record.kind, TUNNEL_KINDS, `${where}.kind`),
    bind_addr: asString(record.bind_addr, `${where}.bind_addr`),
    bind_port: asNumber(record.bind_port, `${where}.bind_port`),
    target_host: asStringOrNull(record.target_host, `${where}.target_host`),
    target_port: asNumberOrNull(record.target_port, `${where}.target_port`),
    enabled: asBoolean(record.enabled, `${where}.enabled`),
  };
}

function optionalNumber(record: Record<string, unknown>, key: string, where: string): number | undefined {
  const value = record[key];
  if (value === undefined || value === null) {
    return undefined;
  }
  return asNumber(value, `${where}.${key}`);
}

function optionalString(record: Record<string, unknown>, key: string, where: string): string | undefined {
  const value = record[key];
  if (value === undefined || value === null) {
    return undefined;
  }
  return asString(value, `${where}.${key}`);
}

function parseOverrides(value: unknown, where: string): ConnectionOverrides {
  const record = asRecord(value, where);
  const overrides: ConnectionOverrides = {};

  const timeout = optionalNumber(record, 'connect_timeout_s', where);
  if (timeout !== undefined) overrides.connect_timeout_s = timeout;
  const keepalive = optionalNumber(record, 'keepalive_s', where);
  if (keepalive !== undefined) overrides.keepalive_s = keepalive;
  const cycles = optionalNumber(record, 'keepalive_silent_cycles', where);
  if (cycles !== undefined) overrides.keepalive_silent_cycles = cycles;
  const login = optionalString(record, 'login_command', where);
  if (login !== undefined) overrides.login_command = login;
  const keyPath = optionalString(record, 'key_path', where);
  if (keyPath !== undefined) overrides.key_path = keyPath;
  const prompt = optionalNumber(record, 'auth_prompt_timeout_s', where);
  if (prompt !== undefined) overrides.auth_prompt_timeout_s = prompt;
  const policy = record.hostkey_policy;
  if (policy !== undefined && policy !== null) {
    overrides.hostkey_policy = asEnum<HostKeyPolicy>(policy, HOSTKEY_POLICIES, `${where}.hostkey_policy`);
  }
  const savePassword = record.save_password;
  if (savePassword !== undefined && savePassword !== null) {
    overrides.save_password = asBoolean(savePassword, `${where}.save_password`);
  }
  const encoding = optionalString(record, 'encoding', where);
  if (encoding !== undefined) overrides.encoding = encoding;
  const term = optionalString(record, 'term_type', where);
  if (term !== undefined) overrides.term_type = term;
  const scrollback = optionalNumber(record, 'scrollback_lines', where);
  if (scrollback !== undefined) overrides.scrollback_lines = scrollback;
  const listen = optionalString(record, 'listen_addr', where);
  if (listen !== undefined) overrides.listen_addr = listen;

  return overrides;
}

/** 校验并收窄一条连接。 */
export function parseConnection(value: unknown, where = 'connection'): Connection {
  const record = asRecord(value, where);
  return {
    id: asString(record.id, `${where}.id`),
    name: asString(record.name, `${where}.name`),
    host: asString(record.host, `${where}.host`),
    port: asNumber(record.port, `${where}.port`),
    user: asString(record.user, `${where}.user`),
    auth: parseAuth(record.auth, `${where}.auth`),
    group_id: asStringOrNull(record.group_id, `${where}.group_id`),
    color: asStringOrNull(record.color, `${where}.color`),
    note: asStringOrNull(record.note, `${where}.note`),
    tunnels: asArray(record.tunnels, `${where}.tunnels`).map((item, index) =>
      parseTunnel(item, `${where}.tunnels[${index}]`),
    ),
    overrides: parseOverrides(record.overrides, `${where}.overrides`),
    order: asNumber(record.order, `${where}.order`),
    created_at: asNumber(record.created_at, `${where}.created_at`),
    updated_at: asNumber(record.updated_at, `${where}.updated_at`),
    last_used_at: asNumberOrNull(record.last_used_at, `${where}.last_used_at`),
  };
}

/** 校验并收窄 `cfg_read` 的返回值。 */
export function parseConfigSnapshot(value: unknown): ConfigSnapshot {
  const record = asRecord(value, 'cfg_read');
  return {
    schema_version: asNumber(record.schema_version, 'cfg_read.schema_version'),
    groups: asArray(record.groups, 'cfg_read.groups').map((item, index) =>
      parseGroup(item, `cfg_read.groups[${index}]`),
    ),
    connections: asArray(record.connections, 'cfg_read.connections').map((item, index) =>
      parseConnection(item, `cfg_read.connections[${index}]`),
    ),
  };
}

/** 校验并收窄一条连接视图。 */
export function parseConnectionView(value: unknown, where = 'connection_view'): ConnectionView {
  const record = asRecord(value, where);
  return {
    id: asString(record.id, `${where}.id`),
    name: asString(record.name, `${where}.name`),
    host: asString(record.host, `${where}.host`),
    port: asNumber(record.port, `${where}.port`),
    user: asString(record.user, `${where}.user`),
    group_id: asStringOrNull(record.group_id, `${where}.group_id`),
    color: asStringOrNull(record.color, `${where}.color`),
    auth_kind: asEnum<ConnectionView['auth_kind']>(record.auth_kind, AUTH_KINDS, `${where}.auth_kind`),
    tunnel_count: asNumber(record.tunnel_count, `${where}.tunnel_count`),
    order: asNumber(record.order, `${where}.order`),
    updated_at: asNumber(record.updated_at, `${where}.updated_at`),
    last_used_at: asNumberOrNull(record.last_used_at, `${where}.last_used_at`),
  };
}

/** 校验并收窄 `conn_list` 的返回值。 */
export function parseConnectionViews(value: unknown): ConnectionView[] {
  return asArray(value, 'conn_list').map((item, index) =>
    parseConnectionView(item, `conn_list[${index}]`),
  );
}

// ---------------------------------------------------------------------------
// 快捷键（CMP-011）：key_list 的边界校验
// ---------------------------------------------------------------------------

const BINDING_SCOPES: readonly string[] = ['global', 'window', 'terminal', 'panel'];

/** 校验并收窄一条用户快捷键绑定。 */
export function parseKeybinding(value: unknown, where = 'keybinding'): Keybinding {
  const record = asRecord(value, where);
  const combos = asArray(record.combos, `${where}.combos`).map((combo, index) =>
    asString(combo, `${where}.combos[${index}]`),
  );
  return {
    action_id: asString(record.action_id, `${where}.action_id`),
    combos,
    scope: asEnum<Keybinding['scope']>(record.scope, BINDING_SCOPES, `${where}.scope`),
  };
}

/** 校验并收窄 `key_list` 的返回值。 */
export function parseKeybindings(value: unknown): Keybinding[] {
  return asArray(value, 'key_list').map((item, index) =>
    parseKeybinding(item, `key_list[${index}]`),
  );
}

// ---------------------------------------------------------------------------
// 快捷命令（CMP-011）：snippet_list 的边界校验
// ---------------------------------------------------------------------------

/** 校验并收窄一条快捷命令。 */
export function parseQuickCommand(value: unknown, where = 'snippet'): QuickCommand {
  const record = asRecord(value, where);
  return {
    id: asString(record.id, `${where}.id`),
    name: asString(record.name, `${where}.name`),
    content: asString(record.content, `${where}.content`),
    group: asStringOrNull(record.group, `${where}.group`),
    order: asNumber(record.order, `${where}.order`),
    danger: asBoolean(record.danger, `${where}.danger`),
  };
}

/** 校验并收窄 `snippet_list` 的返回值。 */
export function parseQuickCommands(value: unknown): QuickCommand[] {
  return asArray(value, 'snippet_list').map((item, index) =>
    parseQuickCommand(item, `snippet_list[${index}]`),
  );
}
