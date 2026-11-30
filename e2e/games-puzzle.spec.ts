import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { puzzleForDay } from '../src/shared/daily-puzzle';

/**
 * The daily puzzle (games add-on): a sticky note in the office until today's puzzle is
 * answered. One try a day; a right answer pays coins once, and the card then says why.
 */

async function setGames(request: APIRequestContext, on: boolean): Promise<void> {
  const config = (await (await request.get('/api/config')).json()) as Record<string, unknown>;
  const { games: _old, ...rest } = config;
  await request.put('/api/config', { data: on ? { ...rest, games: true } : rest });
}

async function palette(page: Page, text: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('combobox', { name: 'Command palette' }).fill(text);
  await page.keyboard.press('Enter');
}

test.afterEach(async ({ request }) => {
  await setGames(request, false);
});

test('the note opens today puzzle; a right answer pays once and explains why', async ({
  page,
  request,
}) => {
  expect((await request.get('/api/games/puzzle')).status()).toBe(404);
  await setGames(request, true);
  const today = (await (await request.get('/api/games/puzzle')).json()) as {
    day: number;
    choice: number | null;
  };
  expect(today.choice).toBeNull();
  const puzzle = puzzleForDay(today.day);
  const before = (await (await request.get('/api/games/coins')).json()) as { balance: number };

  await page.goto('/?test&focus');
  await expect(page.locator('#status')).toHaveText('live');
  await expect(page.locator('#settings-games-status')).toContainText('On.');

  await page.locator('#items-toggle').click();
  await page.getByRole('button', { name: "Today's puzzle" }).click();
  const card = page.getByRole('dialog', { name: "Today's puzzle" });
  await expect(card).toBeVisible();
  await expect(card).toContainText(puzzle.question);
  const letter = String.fromCharCode(65 + puzzle.answer);
  await card.getByRole('button', { name: `${letter}. ${puzzle.options[puzzle.answer]}` }).click();
  await expect(card).toContainText('Right! +5 coins.');
  await expect(card).toContainText(puzzle.why);
  await expect(card).toContainText('Streak: 1 day in a row');
  await expect(card.getByRole('button', { name: /^A\. / })).toHaveCount(0);

  const after = (await (await request.get('/api/games/coins')).json()) as { balance: number };
  expect(after.balance).toBe(before.balance + 5);
  const again = await request.post('/api/games/puzzle', {
    data: { day: today.day, choice: puzzle.answer },
  });
  expect(again.status()).toBe(409);

  // Solved: the note is gone from the office, and the palette still opens the card.
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await page.locator('#items-toggle').click();
  await expect(page.getByRole('button', { name: "Today's puzzle" })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await palette(page, "today's puzzle");
  await expect(card).toBeVisible();
  await expect(card).toContainText(puzzle.why);
});
