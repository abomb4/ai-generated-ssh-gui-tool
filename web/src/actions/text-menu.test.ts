// 文本编辑菜单用例：条目顺序、选区相关置灰与文案。
// Ref: TASK-0028 / FR-026（发送框右键编辑）

import { describe, expect, it } from 'vitest';

import {
  TEXT_COPY_ACTION,
  TEXT_CUT_ACTION,
  TEXT_PASTE_ACTION,
  TEXT_SELECT_ALL_ACTION,
  textMenuEntries,
} from './text-menu';

describe('textMenuEntries', () => {
  it('shouldListCopyCutPasteSelectAllInOrder', () => {
    const entries = textMenuEntries(false);

    expect(entries.map((entry) => entry.actionId)).toEqual([
      TEXT_COPY_ACTION,
      TEXT_CUT_ACTION,
      TEXT_PASTE_ACTION,
      TEXT_SELECT_ALL_ACTION,
    ]);
  });

  it('shouldDisableCopyAndCutWithoutSelection', () => {
    const entries = textMenuEntries(false);

    expect(entries[0]?.disabled).toBe(true);
    expect(entries[1]?.disabled).toBe(true);
    expect(entries[2]?.disabled).toBeUndefined();
    expect(entries[3]?.disabled).toBeUndefined();
  });

  it('shouldEnableCopyAndCutWithSelection', () => {
    const entries = textMenuEntries(true);

    expect(entries[0]?.disabled).toBe(false);
    expect(entries[1]?.disabled).toBe(false);
  });

  it('shouldUseLocalizedLabels', () => {
    const labels = textMenuEntries(true).map((entry) => entry.label);

    expect(labels).toEqual(['复制', '剪切', '粘贴', '全选']);
  });
});
