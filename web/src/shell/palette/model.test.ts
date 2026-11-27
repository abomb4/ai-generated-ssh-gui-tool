// Ref: TASK-0021 / FR-028、FR-029、DD-0001 4.3.4
import { describe, expect, it } from 'vitest';

import type { ConnectionView } from '../../types/generated/ConnectionView';
import { buildPaletteItems } from './model';
import type { PaletteActionEntry, PaletteBuildOptions } from './model';

function action(id: string, combos: readonly string[], enabled = true): PaletteActionEntry {
  return { id, titleKey: `action.${id}`, combos, enabled };
}

function connection(id: string, name: string): ConnectionView {
  return {
    id,
    name,
    host: '10.0.0.1',
    port: 22,
    user: 'root',
    group_id: null,
    color: null,
    auth_kind: 'password',
    tunnel_count: 0,
    order: 0,
    updated_at: 0,
    last_used_at: null,
  };
}

function options(overrides: Partial<PaletteBuildOptions> = {}): PaletteBuildOptions {
  return {
    actions: [action('split.right', ['Ctrl+Shift+X'])],
    connections: [],
    isWired: () => true,
    formatHint: (combo) => combo,
    translate: (key) => key,
    ...overrides,
  };
}

describe('buildPaletteItems：动作条目', () => {
  it('shouldBuildEnabledActionWithFirstComboHint', () => {
    const [item] = buildPaletteItems(options());
    expect(item?.id).toBe('action:split.right');
    expect(item?.kind).toBe('action');
    expect(item?.hint).toBe('Ctrl+Shift+X');
    expect(item?.disabled).toBe(false);
    expect(item?.reason).toBe('');
  });

  it('shouldHideHintWhenActionHasNoCombo', () => {
    const [item] = buildPaletteItems(options({ actions: [action('help.about', [])] }));
    expect(item?.hint).toBe('');
  });

  it('shouldGreyOutUnwiredActionWithReason', () => {
    const [item] = buildPaletteItems(options({ isWired: () => false }));
    expect(item?.disabled).toBe(true);
    expect(item?.reason).toBe('palette.reason.unwired');
  });

  it('shouldGreyOutActionWhoseConditionIsFalse', () => {
    const [item] = buildPaletteItems(options({ actions: [action('term.copy', [], false)] }));
    expect(item?.disabled).toBe(true);
    expect(item?.reason).toBe('palette.reason.disabled');
  });
});

describe('buildPaletteItems：连接条目', () => {
  it('shouldBuildConnectionWithEndpointDetailAndKeywords', () => {
    const items = buildPaletteItems(options({ connections: [connection('c-1', 'web-01')] }));
    const entry = items.find((item) => item.id === 'conn:c-1');
    expect(entry?.label).toBe('web-01');
    expect(entry?.detail).toBe('root@10.0.0.1:22');
    expect(entry?.keywords).toEqual(['10.0.0.1', 'root']);
    expect(entry?.disabled).toBe(false);
    expect(entry?.connectionId).toBe('c-1');
  });

  it('shouldPlaceConnectionsAfterActions', () => {
    const items = buildPaletteItems(options({ connections: [connection('c-1', 'web-01')] }));
    expect(items.map((item) => item.id)).toEqual(['action:split.right', 'conn:c-1']);
  });
});
