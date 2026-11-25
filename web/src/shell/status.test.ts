import { describe, expect, it } from 'vitest';

import type { AppInfo } from '../types/generated/AppInfo';
import type { MemorySnapshot } from '../types/generated/MemorySnapshot';
import {
  MEMORY_FAIL_LIMIT,
  STATUS_KEYS,
  formatMemory,
  statusFields,
} from './status';

const PLACEHOLDER = '—';
const MIB = 1024 * 1024;

function translate(key: string): string {
  if (key === 'value.placeholder') {
    return PLACEHOLDER;
  }
  const table: Readonly<Record<string, string>> = {
    'status.memUnsupported': '不支持统计',
    'status.memFailed': '内存读取失败',
    'status.memSelf': '主进程',
    'status.memWebview': 'WebView',
    'status.memProcesses': '个进程',
  };
  return table[key] ?? key;
}

const INFO: AppInfo = {
  version: '0.1.0',
  build_flavor: 'installer',
  config_dir: 'C:/Users/test/AppData/Roaming/lithterm',
  data_dir: 'C:/Users/test/AppData/Local/lithterm',
  platform: 'windows',
  arch: 'x86_64',
};

function snapshot(overrides: Partial<MemorySnapshot>): MemorySnapshot {
  return {
    status: 'ok',
    platform_supported: true,
    self_bytes: 41 * MIB,
    webview_bytes: 210 * MIB,
    total_bytes: 251 * MIB,
    process_count: 3,
    sampled_at_ms: 1_764_000_000_000,
    ...overrides,
  };
}

function fieldsWith(input: {
  readonly mem: MemorySnapshot | null;
  readonly lastOk?: MemorySnapshot | null;
  readonly failStreak?: number;
}): Map<string, { readonly value: string; readonly stale?: boolean; readonly title?: string }> {
  const fields = statusFields(
    {
      info: INFO,
      mem: input.mem,
      lastOk: input.lastOk === undefined ? input.mem : input.lastOk,
      failStreak: input.failStreak ?? 0,
    },
    translate,
  );
  return new Map(fields.map((field) => [field.key, field]));
}

describe('statusFields', () => {
  it('shouldReturnElevenFieldsInFixedOrderWhenCalled', () => {
    const fields = statusFields(
      { info: INFO, mem: null, lastOk: null, failStreak: 0 },
      translate,
    );

    expect(fields.map((field) => field.key)).toEqual([...STATUS_KEYS]);
    expect(fields).toHaveLength(11);
  });

  it('shouldUsePlaceholderWhenInfoIsMissing', () => {
    const fields = statusFields(
      { info: null, mem: null, lastOk: null, failStreak: 0 },
      translate,
    );
    const byKey = new Map(fields.map((field) => [field.key, field.value]));

    expect(byKey.get('dataDir')).toBe(PLACEHOLDER);
    expect(byKey.get('portable')).toBe(PLACEHOLDER);
    expect(byKey.get('connection')).toBe(PLACEHOLDER);
    expect(byKey.get('totalMemory')).toBe(PLACEHOLDER);
  });

  it('shouldUsePlaceholderWhenMemoryEventIsMissing', () => {
    const byKey = fieldsWith({ mem: null });

    expect(byKey.get('dataDir')?.value).toBe(INFO.config_dir);
    expect(byKey.get('portable')?.value).toBe('value.standard');
    expect(byKey.get('totalMemory')?.value).toBe(PLACEHOLDER);
  });

  it('shouldShowReleasedCountsWhenNoSessionExists', () => {
    const byKey = fieldsWith({ mem: null });

    expect(byKey.get('tunnels')?.value).toBe('0 / 0');
    expect(byKey.get('split')?.value).toBe('1 / 1');
    expect(byKey.get('tabCount')?.value).toBe('0');
  });

  it('shouldShowConfigDirAndPortableLabelWhenInfoIsPresent', () => {
    const installed = fieldsWith({ mem: null });
    expect(installed.get('dataDir')?.value).toBe(INFO.config_dir);
    expect(installed.get('portable')?.value).toBe('value.standard');

    const portable = new Map(
      statusFields(
        {
          info: { ...INFO, build_flavor: 'portable' },
          mem: null,
          lastOk: null,
          failStreak: 0,
        },
        translate,
      ).map((field) => [field.key, field.value]),
    );
    expect(portable.get('portable')).toBe('value.portable');
  });
});

describe('memoryField', () => {
  it('shouldFormatWithOneDecimalAndAlwaysUseMib', () => {
    expect(formatMemory(0)).toBe('0.0 MB');
    expect(formatMemory(251 * MIB)).toBe('251.0 MB');
    expect(formatMemory(1024.5 * MIB)).toBe('1024.5 MB');
  });

  it('shouldShowTotalAndBreakdownWhenSampleIsOk', () => {
    const field = fieldsWith({ mem: snapshot({}) }).get('totalMemory');

    expect(field?.value).toBe('251.0 MB');
    expect(field?.stale).toBeUndefined();
    expect(field?.title).toBe('主进程 41.0 MB / WebView 210.0 MB（3 个进程）');
  });

  it('shouldShowUnsupportedWhenPlatformDoesNotImplement', () => {
    const field = fieldsWith({
      mem: snapshot({ status: 'unsupported', platform_supported: false, total_bytes: 0 }),
    }).get('totalMemory');

    expect(field?.value).toBe('不支持统计');
    expect(field?.title).toBeUndefined();
  });

  it('shouldKeepLastValueAndNotGrayBeforeLimit', () => {
    const field = fieldsWith({
      mem: snapshot({ status: 'failed' }),
      lastOk: snapshot({}),
      failStreak: MEMORY_FAIL_LIMIT - 1,
    }).get('totalMemory');

    expect(field?.value).toBe('251.0 MB');
    expect(field?.stale).toBeUndefined();
  });

  it('shouldGrayAndExplainWhenFailuresReachLimit', () => {
    const field = fieldsWith({
      mem: snapshot({ status: 'failed' }),
      lastOk: snapshot({}),
      failStreak: MEMORY_FAIL_LIMIT,
    }).get('totalMemory');

    expect(field?.value).toBe('251.0 MB');
    expect(field?.stale).toBe(true);
    expect(field?.title).toBe('内存读取失败');
  });

  it('shouldShowPlaceholderWhenFirstFrameAlreadyFailed', () => {
    const field = fieldsWith({
      mem: snapshot({ status: 'failed' }),
      lastOk: null,
      failStreak: 1,
    }).get('totalMemory');

    expect(field?.value).toBe(PLACEHOLDER);
    expect(field?.stale).toBeUndefined();
  });
});
