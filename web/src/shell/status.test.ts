import { describe, expect, it } from 'vitest';

import type { AppInfo } from '../types/generated/AppInfo';
import { STATUS_KEYS, statusFields } from './status';

const PLACEHOLDER = '—';

function translate(key: string): string {
  if (key === 'value.placeholder') {
    return PLACEHOLDER;
  }
  return key;
}

const INFO: AppInfo = {
  version: '0.1.0',
  build_flavor: 'installer',
  config_dir: 'C:/Users/test/AppData/Roaming/lithterm',
  data_dir: 'C:/Users/test/AppData/Local/lithterm',
  platform: 'windows',
  arch: 'x86_64',
};

describe('statusFields', () => {
  it('shouldReturnTenFieldsInFixedOrderWhenCalled', () => {
    const fields = statusFields({ info: INFO }, translate);

    expect(fields.map((field) => field.key)).toEqual([...STATUS_KEYS]);
    expect(fields).toHaveLength(10);
  });

  it('shouldUsePlaceholderWhenInfoIsMissing', () => {
    const fields = statusFields({ info: null }, translate);
    const byKey = new Map(fields.map((field) => [field.key, field.value]));

    expect(byKey.get('dataDir')).toBe(PLACEHOLDER);
    expect(byKey.get('portable')).toBe(PLACEHOLDER);
    expect(byKey.get('connection')).toBe(PLACEHOLDER);
  });

  it('shouldShowReleasedCountsWhenNoSessionExists', () => {
    const byKey = new Map(
      statusFields({ info: null }, translate).map((field) => [field.key, field.value]),
    );

    expect(byKey.get('tunnels')).toBe('0 / 0');
    expect(byKey.get('split')).toBe('1 / 1');
    expect(byKey.get('tabCount')).toBe('0');
  });

  it('shouldShowConfigDirAndPortableLabelWhenInfoIsPresent', () => {
    const installed = new Map(
      statusFields({ info: INFO }, translate).map((field) => [field.key, field.value]),
    );
    expect(installed.get('dataDir')).toBe(INFO.config_dir);
    expect(installed.get('portable')).toBe('value.standard');

    const portable = new Map(
      statusFields({ info: { ...INFO, build_flavor: 'portable' } }, translate).map((field) => [
        field.key,
        field.value,
      ]),
    );
    expect(portable.get('portable')).toBe('value.portable');
  });
});
