import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ToolDetail } from '../src/shared/detail';
import { tokenizeLine } from '../web/src/monitor/highlight';
import { focusStep, monitorKey, monitorScreen } from '../web/src/monitor/view';

const edit: ToolDetail = {
  kind: 'edit',
  file: '/home/dev/shop/src/a.ts',
  edits: [{ oldText: 'a', newText: 'b' }],
  truncated: false,
};
const write: ToolDetail = { kind: 'write', file: '/x/b.ts', content: 'x', truncated: false };
const bash: ToolDetail = { kind: 'bash', command: 'ls', description: null, truncated: false };

describe('monitorScreen', () => {
  it('shows the privacy screen whenever privacy is on, even with code present', () => {
    const s = monitorScreen({ detail: edit }, true);
    expect(s.title).toBe('Privacy mode');
    expect(JSON.stringify(s)).not.toContain('home/dev');
  });

  it('shows an empty screen before any code', () => {
    expect(monitorScreen({ detail: null }, false).title).toBe('Nothing on screen yet');
  });

  it('labels the detail as the last edit, write or command so stale code is clear', () => {
    expect(monitorScreen({ detail: edit }, false).subtitle).toBe(
      'last edit · /home/dev/shop/src/a.ts',
    );
    expect(monitorScreen({ detail: write }, false).subtitle).toBe('last file written · /x/b.ts');
    expect(monitorScreen({ detail: bash }, false).subtitle).toBe('last command · shell command');
    expect(monitorScreen({ detail: edit }, false).title).toBe('a.ts');
  });

  it('keeps an HTML payload as literal text all the way to the tokens', () => {
    const xss = '<img src=x onerror="alert(1)">';
    const s = monitorScreen({ detail: { ...write, content: xss } }, false);
    expect(s.lines[0]?.text).toBe(xss);
    expect(
      tokenizeLine(xss)
        .map((t) => t.text)
        .join(''),
    ).toBe(xss);
  });
});

describe('monitorKey', () => {
  it('closes on Escape and handles Tab, ignores the rest', () => {
    expect(monitorKey('Escape')).toBe('close');
    expect(monitorKey('Tab')).toBe('tab');
    expect(monitorKey('a')).toBeNull();
  });
});

describe('focusStep (focus trap)', () => {
  it('wraps forward from the last item and backward from the first', () => {
    expect(focusStep(1, 2, false)).toBe(0);
    expect(focusStep(0, 2, true)).toBe(1);
  });

  it('lets the browser move focus inside the dialog', () => {
    expect(focusStep(0, 2, false)).toBeNull();
    expect(focusStep(1, 2, true)).toBeNull();
    expect(focusStep(0, 0, false)).toBeNull();
  });

  it('pulls focus back in when it is outside the dialog', () => {
    expect(focusStep(-1, 2, false)).toBe(0);
    expect(focusStep(-1, 2, true)).toBe(1);
  });
});

describe('MonitorModal source', () => {
  it('never builds HTML from strings', () => {
    const src = readFileSync('web/src/monitor/MonitorModal.ts', 'utf8');
    expect(src).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
  });
});
