// xterm 实例与插件装配。
// Ref: TASK-0006 / FR-018、FR-045、DD-0001 4.3.3「装配」
//
// 只负责创建与销毁；输出消费、输入与 ack 在 `TerminalView` 与 `channel` 侧完成。

import { FitAddon } from '@xterm/addon-fit';
import { SearchAddon } from '@xterm/addon-search';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import { Terminal } from '@xterm/xterm';

import '@xterm/xterm/css/xterm.css';

/** 终端配色，首版取暗色固定值；主题接入见 S9。 */
const THEME = {
  background: '#11151c',
  foreground: '#d7dde7',
  cursor: '#7aa2f7',
  selectionBackground: '#2c3646',
} as const;

/** 字号与字体，首版取固定值；偏好接入见 S9。 */
const FONT_FAMILY = 'Consolas, Menlo, monospace';
const FONT_SIZE = 13;

/** 一个已装配的终端。 */
export interface TerminalBundle {
  readonly terminal: Terminal;
  readonly fit: FitAddon;
  readonly search: SearchAddon;
  /** 卸载：释放 DOM 与插件 */
  dispose: () => void;
}

/** 在容器里创建终端并打开。 */
export function createTerminal(container: HTMLElement): TerminalBundle {
  const terminal = new Terminal({
    fontFamily: FONT_FAMILY,
    fontSize: FONT_SIZE,
    theme: THEME,
    cursorBlink: true,
    scrollback: 100_000,
    allowProposedApi: true,
  });
  const fit = new FitAddon();
  const search = new SearchAddon();
  const unicode11 = new Unicode11Addon();
  terminal.loadAddon(fit);
  terminal.loadAddon(search);
  terminal.loadAddon(unicode11);
  terminal.unicode.activeVersion = '11';
  terminal.open(container);
  fit.fit();

  return {
    terminal,
    fit,
    search,
    dispose: () => {
      terminal.dispose();
    },
  };
}
