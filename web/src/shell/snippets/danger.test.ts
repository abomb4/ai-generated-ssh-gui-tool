// Ref: TASK-0024 / FR-027、DD-0001 4.3.6「危险模式表」
import { describe, expect, it } from 'vitest';

import { dangerTags, isDangerous } from './danger';

describe('危险模式表', () => {
  it('shouldMatchEveryPatternInTable', () => {
    expect(dangerTags('rm -rf /tmp/build')).toEqual(['rm -rf']);
    expect(dangerTags('sudo mkfs.ext4 /dev/sdb1')).toEqual(['mkfs']);
    expect(dangerTags('dd if=a.img of=/dev/sda bs=4M')).toEqual(['dd']);
    expect(dangerTags('reboot')).toEqual(['reboot']);
    expect(dangerTags('echo ok; shutdown -h now')).toEqual(['shutdown']);
    expect(dangerTags('systemctl stop nginx')).toEqual(['systemctl stop']);
  });

  it('shouldIgnoreCaseWhenMatching', () => {
    expect(isDangerous('RM -RF /tmp/x')).toBe(true);
    expect(isDangerous('SYSTEMCTL STOP nginx')).toBe(true);
  });

  it('shouldMatchAnyLineOfMultilineCommand', () => {
    expect(isDangerous('cd /opt\nrm -rf ./build\necho done')).toBe(true);
    expect(dangerTags('cd /opt\nreboot')).toEqual(['reboot']);
  });

  it('shouldNotMatchBenignCommands', () => {
    expect(isDangerous('ls -al')).toBe(false);
    expect(isDangerous('dd if=a.img of=/tmp/a.img')).toBe(false);
    expect(isDangerous('rmdir /tmp/x')).toBe(false);
    expect(isDangerous('systemctl restart nginx')).toBe(false);
  });

  it('shouldReturnEmptyTagsWhenContentIsEmpty', () => {
    expect(dangerTags('')).toEqual([]);
  });
});
