// Ref: TASK-0007 / FR-013、FR-016「关闭确认」
import { describe, expect, it } from 'vitest';

import { shouldConfirmGroupClose, shouldConfirmWindowClose } from './close-guard';

describe('关闭确认判定', () => {
  it('shouldConfirmWindowOnlyWhenTabsOpen', () => {
    expect(shouldConfirmWindowClose(0)).toBe(false);
    expect(shouldConfirmWindowClose(1)).toBe(true);
    expect(shouldConfirmWindowClose(5)).toBe(true);
  });

  it('shouldConfirmGroupOnlyWhenGroupHasTabs', () => {
    expect(shouldConfirmGroupClose(0)).toBe(false);
    expect(shouldConfirmGroupClose(1)).toBe(true);
    expect(shouldConfirmGroupClose(3)).toBe(true);
  });
});
