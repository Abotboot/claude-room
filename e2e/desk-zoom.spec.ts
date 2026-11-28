import { expect, test, type Page } from '@playwright/test';

interface Cam {
  scale: number;
  x: number;
  y: number;
}
type Hook = { camera(): Cam; chars(): { id: string; seated: boolean; walking: boolean }[] };
const hook = <T>(page: Page, f: (h: Hook) => T) =>
  page.evaluate((src) => {
    const h = (window as unknown as { __claudeRoom: Hook }).__claudeRoom;
    return new Function('h', `return (${src})(h)`)(h) as T;
  }, f.toString());

/** Clicks a point given in office (world) coordinates. */
async function clickWorld(page: Page, x: number, y: number) {
  const cam = await hook(page, (h) => h.camera());
  const box = await page.locator('#canvas canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  await page.mouse.click(box.x + cam.x + x * cam.scale, box.y + cam.y + y * cam.scale);
}

test('clicking a desk zooms in and shows that desk; Esc zooms out', async ({ page, request }) => {
  const post = (data: Record<string, unknown>) =>
    request.post('/event', { data: { session_id: 'dz1', cwd: '/work/desk-zoom', ...data } });
  await page.goto('/?test');
  await expect(page.locator('#status')).toHaveText('live');
  await post({ hook_event_name: 'SessionStart' });
  await post({
    hook_event_name: 'PreToolUse',
    tool_name: 'Edit',
    tool_input: { file_path: '/work/desk-zoom/a.ts', old_string: 'a', new_string: 'b' },
  });
  await expect
    .poll(async () =>
      hook(page, (h) => h.chars().some((c) => c.id === 'dz1' && c.seated && !c.walking)),
    )
    .toBe(true);
  const before = await hook(page, (h) => h.camera());

  // The empty floor near the door is not a desk: nothing happens.
  await clickWorld(page, 40, 300);
  await expect(page.locator('.desk-view')).toBeHidden();

  // Desk screens sit at x 252/472/692 and y 404/596; find this agent's desk via the card.
  const view = page.locator('.desk-view');
  for (const [x, y] of [
    [282, 421],
    [502, 421],
    [722, 421],
    [282, 613],
    [502, 613],
    [722, 613],
  ] as const) {
    await clickWorld(page, x, y);
    await expect(view).toBeVisible();
    if ((await view.textContent())?.includes('desk-zoom')) break;
    await page.keyboard.press('Escape');
    await expect(view).toBeHidden();
  }
  await expect(view).toContainText('desk-zoom');
  await expect(view).toContainText('Editing a.ts');
  await expect
    .poll(async () => (await hook(page, (h) => h.camera())).scale)
    .toBeGreaterThan(before.scale * 1.5);

  await page.keyboard.press('Escape');
  await expect(view).toBeHidden();
  await expect.poll(async () => (await hook(page, (h) => h.camera())).scale).toBe(before.scale);
});
