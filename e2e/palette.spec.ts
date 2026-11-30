import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { lowContrast } from './helpers/contrast';

/**
 * The command palette (Ctrl+K / Cmd+K) and the shortcut list ("?"): open, filter, run, Esc,
 * and never while typing in a text field.
 */

const CWD = '/work/e2e-palette';

async function arrive(request: APIRequestContext, session: string) {
  const base = { session_id: session, cwd: CWD, transcript_path: `/x/${session}.jsonl` };
  await request.post('/event', { data: { ...base, hook_event_name: 'SessionStart' } });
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

const palette = (page: Page) => page.getByRole('dialog', { name: 'Command palette' });
const search = (page: Page) => page.getByRole('combobox', { name: 'Command palette' });

async function openPalette(page: Page) {
  await page.keyboard.press('ControlOrMeta+k');
  await expect(palette(page)).toBeVisible();
  await expect(search(page)).toBeFocused();
}

test('Ctrl+K opens the palette, typing filters it and Esc closes it', async ({ page, request }) => {
  const leave = await arrive(request, `e2e-palette-open-${Date.now()}`);
  try {
    await page.goto('/?test&focus');
    await expect(page.locator('#room li').filter({ hasText: 'e2e-palette' })).not.toHaveCount(0);
    const items = page.locator('#items-toggle');
    await items.focus();
    await openPalette(page);
    const options = page.getByRole('option');
    const all = await options.count();
    expect(all).toBeGreaterThan(5);
    // The first option is highlighted and named to screen readers.
    await expect(options.first()).toHaveAttribute('aria-selected', 'true');
    const first = await options.first().getAttribute('id');
    await expect(search(page)).toHaveAttribute('aria-activedescendant', first ?? '');

    // Arrow keys move the highlight and wrap around.
    await page.keyboard.press('ArrowDown');
    await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await expect(options.last()).toHaveAttribute('aria-selected', 'true');

    await search(page).fill('stats');
    await expect(options.first()).toContainText("Open today's stats");
    expect(await options.count()).toBeLessThan(all);
    await search(page).fill('zzqqxx');
    await expect(options).toHaveCount(0);
    await expect(page.locator('.palette-status')).toHaveText('Nothing matches "zzqqxx"');

    // Esc closes it and focus goes back where it was.
    await page.keyboard.press('Escape');
    await expect(palette(page)).toBeHidden();
    await expect(items).toBeFocused();
    // Esc in the palette never reaches what is under it.
    await expect(page.locator('#settings')).toBeHidden();
  } finally {
    await leave();
  }
});

test('the palette runs commands: an agent monitor, an item card and settings', async ({
  page,
  request,
}) => {
  const leave = await arrive(request, `e2e-palette-run-${Date.now()}`);
  try {
    await page.goto('/?test&focus');
    await expect(page.locator('#room li').filter({ hasText: 'e2e-palette' })).not.toHaveCount(0);

    await openPalette(page);
    await search(page).fill('watch');
    await expect(page.getByRole('option').first()).toContainText('Watch');
    await page.keyboard.press('Enter');
    await expect(palette(page)).toBeHidden();
    await expect(page.locator('.monitor')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.monitor')).toBeHidden();

    await openPalette(page);
    await search(page).fill('clock');
    await page.keyboard.press('Enter');
    await expect(page.locator('.item-view')).toBeVisible();
    await expect(page.locator('.item-view')).toContainText(/clock|time/i);
    await page.keyboard.press('Escape');
    await expect(page.locator('.item-view')).toBeHidden();

    // A click runs a command too.
    await openPalette(page);
    await search(page).fill('open settings');
    await page.getByRole('option', { name: /Open settings/ }).click();
    await expect(page.locator('#settings')).toBeVisible();
    await page.keyboard.press('Escape');

    await openPalette(page);
    await search(page).fill('privacy');
    await page.keyboard.press('Enter');
    await expect(page.locator('#privacy-toggle')).toHaveAttribute('aria-pressed', 'true');
    await openPalette(page);
    await search(page).fill('privacy');
    await expect(page.getByRole('option').first()).toContainText('Turn privacy mode off');
    await page.keyboard.press('Enter');
    await expect(page.locator('#privacy-toggle')).toHaveAttribute('aria-pressed', 'false');
  } finally {
    await leave();
  }
});

test('? lists the shortcuts, and neither key fires while typing', async ({ page }) => {
  await page.goto('/?test&focus');
  await expect(page.locator('#status')).toHaveText('live');
  await page.locator('#items-toggle').focus();
  await page.keyboard.press('Shift+?');
  const help = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  await expect(help).toBeVisible();
  await expect(help).toContainText('Open the command palette');
  await expect(page.getByRole('button', { name: 'Close keyboard shortcuts' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
  await expect(page.locator('#items-toggle')).toBeFocused();

  // Readable in every page theme.
  for (const theme of ['cream', 'dark', 'contrast']) {
    await page.evaluate((t) => (document.documentElement.dataset.pageTheme = t), theme);
    await openPalette(page);
    expect(await lowContrast(page), `low contrast in the ${theme} palette`).toEqual([]);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Shift+?');
    await expect(help).toBeVisible();
    expect(await lowContrast(page), `low contrast in the ${theme} shortcut list`).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(help).toBeHidden();
  }

  // In a text field the keys are left to the typing.
  await page.locator('#settings-toggle').click();
  const field = page.locator('#settings-budget');
  await field.focus();
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('?');
  await expect(palette(page)).toBeHidden();
  await expect(help).toBeHidden();
  await expect(field).toHaveValue('?');
  await field.fill('');
});
