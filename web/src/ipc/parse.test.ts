import { describe, expect, it } from 'vitest';

import {
  parseAppInfo,
  parseAppMem,
  parseConnection,
  parseConnectionViews,
  parsePrefsSnapshot,
} from './parse';

const APP_INFO = {
  version: '0.1.0',
  build_flavor: 'installer',
  config_dir: 'C:/data',
  data_dir: 'C:/local',
  platform: 'windows',
  arch: 'x86_64',
};

const SNAPSHOT = {
  values: { 'ui.theme': 'dark', 'ui.zoom': 120 },
  effective: {
    theme_mode: 'dark',
    dark: true,
    zoom_percent: 120,
    show_tab_close: true,
    language: 'zh-CN',
  },
};

describe('parseAppInfo', () => {
  it('shouldKeepAllFieldsWhenPayloadIsValid', () => {
    expect(parseAppInfo(APP_INFO)).toEqual(APP_INFO);
  });

  it('shouldThrowWhenFieldIsMissing', () => {
    const broken: Record<string, unknown> = { ...APP_INFO };
    delete broken.config_dir;
    expect(() => parseAppInfo(broken)).toThrow(TypeError);
  });

  it('shouldThrowWhenBuildFlavorIsUnknown', () => {
    expect(() => parseAppInfo({ ...APP_INFO, build_flavor: 'nightly' })).toThrow(TypeError);
  });

  it('shouldThrowWhenPayloadIsNotObject', () => {
    expect(() => parseAppInfo('ok')).toThrow(TypeError);
  });
});

const APP_MEM = {
  status: 'ok',
  platform_supported: true,
  self_bytes: 43_000_000,
  webview_bytes: 210_000_000,
  total_bytes: 253_000_000,
  process_count: 3,
  sampled_at_ms: 1_764_000_000_000,
};

describe('parseAppMem', () => {
  it('shouldKeepAllFieldsWhenPayloadIsValid', () => {
    expect(parseAppMem(APP_MEM)).toEqual(APP_MEM);
  });

  it('shouldThrowWhenFieldIsMissing', () => {
    const broken: Record<string, unknown> = { ...APP_MEM };
    delete broken.total_bytes;
    expect(() => parseAppMem(broken)).toThrow(TypeError);
  });

  it('shouldThrowWhenStatusIsUnknown', () => {
    expect(() => parseAppMem({ ...APP_MEM, status: 'pending' })).toThrow(TypeError);
  });

  it('shouldThrowWhenNumberIsNotFinite', () => {
    expect(() => parseAppMem({ ...APP_MEM, self_bytes: Number.POSITIVE_INFINITY })).toThrow(
      TypeError,
    );
  });

  it('shouldThrowWhenPayloadIsNotObject', () => {
    expect(() => parseAppMem('ok')).toThrow(TypeError);
  });
});

describe('parsePrefsSnapshot', () => {
  it('shouldKeepValuesAndEffectiveWhenPayloadIsValid', () => {
    const parsed = parsePrefsSnapshot(SNAPSHOT);

    expect(parsed.effective.zoom_percent).toBe(120);
    expect(parsed.values['ui.theme']).toBe('dark');
  });

  it('shouldThrowWhenThemeModeIsUnknown', () => {
    expect(() =>
      parsePrefsSnapshot({
        ...SNAPSHOT,
        effective: { ...SNAPSHOT.effective, theme_mode: 'sepia' },
      }),
    ).toThrow(TypeError);
  });

  it('shouldThrowWhenZoomIsNotNumber', () => {
    expect(() =>
      parsePrefsSnapshot({
        ...SNAPSHOT,
        effective: { ...SNAPSHOT.effective, zoom_percent: '120' },
      }),
    ).toThrow(TypeError);
  });

  it('shouldThrowWhenValueTypeIsUnsupported', () => {
    expect(() => parsePrefsSnapshot({ ...SNAPSHOT, values: { 'ui.theme': { a: 1 } } })).toThrow(
      TypeError,
    );
  });
});

const CONNECTION = {
  id: 'c1',
  name: 'web',
  host: '10.0.0.1',
  port: 22,
  user: 'root',
  auth: {
    kind: 'password',
    password_ref: null,
    key_path: null,
    passphrase_ref: null,
    remember: true,
  },
  group_id: null,
  color: '#4c9aff',
  note: null,
  tunnels: [
    {
      id: 't1',
      kind: 'local',
      bind_addr: '127.0.0.1',
      bind_port: 8080,
      target_host: 'db',
      target_port: 5432,
      enabled: true,
    },
  ],
  overrides: { connect_timeout_s: 10 },
  order: 0,
  created_at: 1,
  updated_at: 2,
  last_used_at: null,
};

describe('parseConnection', () => {
  it('shouldKeepOverridesWhenPresent', () => {
    const parsed = parseConnection(CONNECTION);
    expect(parsed.overrides.connect_timeout_s).toBe(10);
    expect(parsed.tunnels[0]?.bind_port).toBe(8080);
  });

  it('shouldDropNullOverridesKeys', () => {
    const parsed = parseConnection({ ...CONNECTION, overrides: { keepalive_s: null } });
    expect(parsed.overrides).toEqual({});
  });

  it('shouldThrowWhenAuthKindIsUnknown', () => {
    expect(() =>
      parseConnection({ ...CONNECTION, auth: { ...CONNECTION.auth, kind: 'agent' } }),
    ).toThrow(TypeError);
  });

  it('shouldThrowWhenTunnelKindIsUnknown', () => {
    const tunnel = { ...CONNECTION.tunnels[0], kind: 'socks' };
    expect(() => parseConnection({ ...CONNECTION, tunnels: [tunnel] })).toThrow(TypeError);
  });
});

describe('parseConnectionViews', () => {
  const view = {
    id: 'c1',
    name: 'web',
    host: '10.0.0.1',
    port: 22,
    user: 'root',
    group_id: null,
    color: null,
    auth_kind: 'password',
    tunnel_count: 0,
    order: 0,
    updated_at: 2,
    last_used_at: null,
  };

  it('shouldKeepRowsWhenPayloadIsValid', () => {
    expect(parseConnectionViews([view])).toEqual([view]);
  });

  it('shouldThrowWhenTunnelCountIsMissing', () => {
    const broken: Record<string, unknown> = { ...view };
    delete broken.tunnel_count;
    expect(() => parseConnectionViews([broken])).toThrow(TypeError);
  });

  it('shouldThrowWhenPayloadIsNotArray', () => {
    expect(() => parseConnectionViews(view)).toThrow(TypeError);
  });
});
