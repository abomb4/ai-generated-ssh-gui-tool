import { describe, expect, it } from 'vitest';

import { messageCount, t } from './index';

describe('t', () => {
  it('shouldReturnChineseTextWhenKeyExists', () => {
    expect(t('menu.file')).toBe('文件');
    expect(t('shell.empty')).toBe('拖入标签或新建会话');
  });

  it('shouldReturnKeyWhenKeyIsMissing', () => {
    expect(t('menu.unknown')).toBe('menu.unknown');
  });

  it('shouldContainAtLeastTwentyMessagesWhenLoaded', () => {
    expect(messageCount()).toBeGreaterThanOrEqual(20);
  });
});
