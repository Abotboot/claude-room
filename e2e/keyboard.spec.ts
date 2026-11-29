import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { pickBy, SHIRTS } from '../web/src/scene/palette';
import { lowContrast } from './helpers/contrast';

/**
 * Keyboard and screen reader paths: every control is reachable with Tab, has a name and a
 * visible focus ring, drawers take focus and give it back on Esc, and reduced motion is kept.
 */

const CWD = '/work/e2e-keyboard';
type Hook = { camera(): { scale: number; x: number; y: number } };
const camera = (page: Page) =>
  page.evaluate(() => (window as unknown as { __claudeRoom: Hook }).__claudeRoom.camera());

async function arrive(request: APIRequestContext, session: string, cwd = CWD) {
  const base = { session_id: session, cwd, transcript_path: `/x/${session}.jsonl` };
  await request.post('/event', { data: { ...base, hook_event_name: 'SessionStart' } });
  await request.post('/event', {
    data: {
      ...base,
      hook_event_name: 'PreToolUse',
      tool_name: 'TodoWrite',
      tool_input: { todos: [{ content: 'Write tests', status: 'pending', activeForm: 'W' }] },
    },
  });
  // Leaving frees the desk only once the agent is out of the door: the next spec needs desks.
  return async () => {
    await request.post('/event', { data: { ...base, hook_event_name: 'SessionEnd' } });
    await expect
      .poll(
        async () => {
          const state = (await (await request.get('/api/state')).json()) as {
            agents: Record<string, { sessionId: string }>;
          };
          return Object.values(state.agents).some((a) => a.sessionId === session);
        },
        { timeout: 20_000 },
      )
      .toBe(false);
  };
}

/** What has focus: its name (as a screen reader would start to read it) and its focus ring. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const e = document.activeElement as HTMLElement | null;
    if (!e || e === document.body) return null;
    const label = e.id ? document.querySelector(`label[for="${e.id}"]`)?.textContent : null;
    const name =
      e.getAttribute('aria-label') ??
      label ??
      (e.textContent?.trim() || e.getAttribute('title') || '');
    const cs = getComputedStyle(e);
    const ring =
      (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none';
    return { tag: e.tagName.toLowerCase(), name: name.trim(), ring, cls: e.className };
  });

test('Tab reaches every control with a name and a visible focus ring', async ({
  page,
  request,
}) => {
  const leave = await arrive(request, `e2e-kb-tab-${Date.now()}`);
  try {
    await page.goto('/?test&focus');
    await expect(page.locator('#status')).toHaveText('live');
    await expect(page.locator('#room li')).not.toHaveCount(0);
    const seen: string[] = [];
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab');
      const f = await focused(page);
      if (!f) continue;
      expect(f.name, `${f.tag}.${f.cls} has no name`).not.toBe('');
      expect(f.ring, `${f.tag} "${f.name}" shows no focus ring`).toBe(true);
      seen.push(f.name);
    }
    // The toolbar, the agent list and the tasks panel are all on the way.
    expect(seen).toEqual(expect.arrayContaining(['Sound off', 'Privacy', 'Items', 'Desk']));
  } finally {
    await leave();
  }
});

test('the agent list keeps focus, Desk zooms in by keyboard and Esc gives focus back', async ({
  page,
  request,
}) => {
  const leave = await arrive(request, `e2e-kb-desk-${Date.now()}`);
  try {
    await page.goto('/?test&focus');
    const row = page.locator('#room li').filter({ hasText: 'e2e-keyboard' }).first();
    await row.focus();
    await page.keyboard.press('Enter');
    // Choosing rebuilds the list: the same row still has focus, now pressed.
    await expect(row).toHaveAttribute('aria-pressed', 'true');
    await expect(row).toBeFocused();

    const desk = page.locator('#tasks-resume button', { hasText: 'Desk' });
    await desk.focus();
    await page.keyboard.press('Enter');
    const card = page.locator('.desk-view');
    await expect(card).toBeVisible();
    await expect(card.locator('.desk-close')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(card).toBeHidden();
    await expect(desk).toBeFocused();
  } finally {
    await leave();
  }
});

test('drawers and cards take focus and give it back on Esc', async ({ page, request }) => {
  const leave = await arrive(request, `e2e-kb-drawers-${Date.now()}`);
  try {
    await page.goto('/?test&focus');
    await expect(page.locator('#room li')).not.toHaveCount(0);
    const cases: Array<[string, string]> = [
      ['#settings-toggle', '#settings'],
      ['#stats-toggle', '.stats'],
    ];
    for (const [opener, box] of cases) {
      await page.locator(opener).focus();
      await page.keyboard.press('Enter');
      await expect(page.locator(box)).toBeVisible();
      await expect
        .poll(() => page.evaluate((b) => !!document.activeElement?.closest(b), box))
        .toBe(true);
      await page.keyboard.press('Escape');
      await expect(page.locator(box)).toBeHidden();
      await expect(page.locator(opener)).toBeFocused();
    }
    // An office item card from the Items menu.
    await page.locator('#items-toggle').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#items-menu button').first()).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('.item-view .desk-close')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('.item-view')).toBeHidden();
    await expect(page.locator('#items-toggle')).toBeFocused();
    // The conversation drawer: focus moves in, and back to its button on Esc.
    await page.locator('#room li').filter({ hasText: 'e2e-keyboard' }).first().click();
    const talk = page.locator('#tasks-resume button', { hasText: 'Conversation' });
    await talk.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.conv .conv-close')).toBeFocused();
    await expect(page.locator('.conv-list')).not.toHaveAttribute('aria-live', /.+/);
    await page.keyboard.press('Escape');
    await expect(page.locator('.conv')).toBeHidden();
    await expect(talk).toBeFocused();
  } finally {
    await leave();
  }
});

/** Project names that between them get every shirt colour (tags in the log use it). */
function oneProjectPerColour(): string[] {
  const byColour = new Map<number, string>();
  for (let i = 0; byColour.size < SHIRTS.length && i < 1_000; i++) {
    const name = `kb-colour-${i}`;
    const shirt = pickBy(SHIRTS, name);
    if (!byColour.has(shirt)) byColour.set(shirt, name);
  }
  return [...byColour.values()];
}

test('text meets WCAG AA contrast in every page theme', async ({ page, request }) => {
  const stamp = Date.now();
  const leavers = await Promise.all(
    oneProjectPerColour().map((project, i) =>
      arrive(request, `e2e-kb-contrast-${stamp}-${i}`, `/work/${project}`),
    ),
  );
  try {
    await page.goto('/?test&focus');
    await expect(page.locator('#log .tag', { hasText: 'kb-colour-' })).not.toHaveCount(0);
    for (const theme of ['cream', 'dark', 'contrast']) {
      await page.locator('#settings-toggle').click();
      await page.locator('#look-page').selectOption(theme);
      await expect(page.locator('html')).toHaveAttribute('data-page-theme', theme);
      expect(await lowContrast(page), `low contrast in ${theme} settings`).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(page.locator('#settings')).toBeHidden();
      expect(await lowContrast(page), `low contrast in ${theme}`).toEqual([]);
    }
  } finally {
    await Promise.all(leavers.map((leave) => leave()));
  }
});

test('reduced motion: no CSS animation runs and the desk zoom jumps instead of gliding', async ({
  page,
  request,
}) => {
  const leave = await arrive(request, `e2e-kb-motion-${Date.now()}`);
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/?test&focus');
    await expect(page.locator('#room li')).not.toHaveCount(0);
    const running = await page.evaluate(
      () => document.getAnimations().filter((a) => a.playState === 'running').length,
    );
    expect(running).toBe(0);
    const before = await camera(page);
    await page.locator('#room li').filter({ hasText: 'e2e-keyboard' }).first().click();
    await page.locator('#tasks-resume button', { hasText: 'Desk' }).click();
    // A glide takes many frames; a jump is done on the next one.
    await expect
      .poll(async () => (await camera(page)).scale, { timeout: 2_000 })
      .not.toBe(before.scale);
    const a = await camera(page);
    await page.waitForTimeout(150);
    expect(await camera(page)).toEqual(a);
  } finally {
    await leave();
  }
});
