// Ref: TASK-0024 / FR-038、DD-0001 4.3.5「头部四项操作分两类」
import { describe, expect, it } from 'vitest';

import { PANEL_CLOSE_VIEW_ACTION, PANEL_MOVE_VIEW_ACTIONS, panelTabMenuEntries } from './panel-menu';

describe('面板页签右键', () => {
  it('shouldOfferThreeMovesThenClose', () => {
    const entries = panelTabMenuEntries({ view: 'sessions', panel: 'left' });
    expect(entries.map((entry) => entry.actionId)).toEqual([
      PANEL_MOVE_VIEW_ACTIONS.left,
      PANEL_MOVE_VIEW_ACTIONS.right,
      PANEL_MOVE_VIEW_ACTIONS.bottom,
      PANEL_CLOSE_VIEW_ACTION,
    ]);
  });

  it('shouldDisableMoveWhenTargetIsCurrentPanel', () => {
    const entries = panelTabMenuEntries({ view: 'transfers', panel: 'right' });
    const right = entries.find((entry) => entry.actionId === PANEL_MOVE_VIEW_ACTIONS.right);
    const left = entries.find((entry) => entry.actionId === PANEL_MOVE_VIEW_ACTIONS.left);
    expect(right?.disabled).toBe(true);
    expect(left?.disabled).toBe(false);
  });

  it('shouldKeepCloseEnabledWithoutCurrentPanelMatch', () => {
    const entries = panelTabMenuEntries({ view: 'notices', panel: 'bottom' });
    const close = entries.find((entry) => entry.actionId === PANEL_CLOSE_VIEW_ACTION);
    expect(close?.disabled).toBeUndefined();
    expect(close?.label).not.toBe('');
  });
});
