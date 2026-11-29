import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

/**
 * Frame pacing: a calm office redraws a few times a second; anything moving gets every frame.
 * `?focus` keeps visitors, rain and idle breaks out, so the room is calm on cue.
 */
const CWD = '/work/e2e-pace';
const hook = (request: APIRequestContext, session: string, name: string) =>
  request.post('/event', { data: { session_id: session, cwd: CWD, hook_event_name: name } });

const pace = (page: Page): Promise<number> =>
  page.evaluate(() =>
    (window as unknown as { __claudeRoom: { pace(): number } }).__claudeRoom.pace(),
  );

for (const { motion, calm, moving } of [
  { motion: 'no-preference' as const, calm: 20, moving: 0 },
  { motion: 'reduce' as const, calm: 10, moving: 30 },
]) {
  test(`a calm office slows down and wakes up for movement (reduced motion: ${motion})`, async ({
    page,
    request,
  }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await page.goto('/?test&focus');
    await expect(page.locator('#status')).toHaveText('live');
    // Keep the pointer off the canvas: hovering counts as movement.
    await page.mouse.move(0, 0);
    await expect.poll(() => pace(page), { timeout: 10_000 }).toBe(calm);

    const session = `e2e-pace-${motion}-${Date.now()}`;
    try {
      await hook(request, session, 'SessionStart');
      // The new agent walks in from the door: full speed while it moves.
      await expect.poll(() => pace(page), { timeout: 5_000, intervals: [50] }).toBe(moving);
    } finally {
      await hook(request, session, 'SessionEnd');
    }
    await expect.poll(() => pace(page), { timeout: 20_000 }).toBe(calm);
  });
}
