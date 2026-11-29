import { createServer, connect, type AddressInfo, type Socket } from 'node:net';
import { expect, test, type Page } from '@playwright/test';
import { ownOffice } from './helpers/own-office';

/**
 * Recovery: the page stays open while its office restarts, the line drops or the tab is frozen,
 * and shows the room again without a reload. It runs its own throwaway office (see own-office.ts),
 * so it can stop and start it without touching the shared e2e server.
 */
const PORT = 4798;
const SLOW = process.env.CI ? 3 : 1;
const office = ownOffice(PORT, '/work/recovery');
const BASE = office.base;
const post = office.post;

const ids = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    (window as unknown as { __claudeRoom: { chars(): Array<{ id: string }> } }).__claudeRoom
      .chars()
      .map((c) => c.id),
  );

test.beforeAll(() => office.start());
test.afterAll(() => office.close());

test('the page comes back by itself after the office restarts', async ({ page }) => {
  test.setTimeout(60_000 * SLOW);
  await page.goto(`${BASE}/?test`);
  await expect(page.locator('#status')).toHaveText('live');
  // Marks this exact page load: it must survive, so nothing reloaded the page.
  await page.evaluate(() => Object.assign(window, { __sameLoad: true }));
  await post({ session_id: 'before', hook_event_name: 'SessionStart' });
  await expect.poll(() => ids(page)).toContain('before');

  await office.stop();
  await expect(page.locator('#status')).not.toHaveText('live');
  await office.start();
  await expect(page.locator('#status')).toHaveText('live', { timeout: 15_000 * SLOW });
  await post({ session_id: 'after', hook_event_name: 'SessionStart' });
  await expect.poll(() => ids(page), { timeout: 15_000 * SLOW }).toContain('after');
  // The new office never heard of "before": the page shows the new state, not a stale one.
  await expect.poll(() => ids(page), { timeout: 20_000 * SLOW }).not.toContain('before');
  expect(await page.evaluate(() => (window as { __sameLoad?: boolean }).__sameLoad)).toBe(true);
  await post({ session_id: 'after', hook_event_name: 'SessionEnd' });
});

test('a dropped line reconnects and shows each log row once', async ({ page }) => {
  test.setTimeout(60_000 * SLOW);
  // The page talks to the office through a proxy the test can cut, like a Wi-Fi drop.
  const links = new Set<Socket>();
  const proxy = createServer((client) => {
    const upstream = connect(PORT, '127.0.0.1');
    for (const s of [client, upstream]) {
      links.add(s);
      s.on('error', () => undefined);
      s.on('close', () => links.delete(s));
    }
    client.pipe(upstream).pipe(client);
  });
  await new Promise<void>((done) => proxy.listen(0, '127.0.0.1', done));
  const via = (proxy.address() as AddressInfo).port;
  try {
    await page.goto(`http://127.0.0.1:${via}/?test`);
    await expect(page.locator('#status')).toHaveText('live');
    await post({ session_id: 'logs', hook_event_name: 'SessionStart' });
    await post({ session_id: 'logs', hook_event_name: 'UserPromptSubmit', prompt: 'hi' });
    await expect.poll(() => page.locator('#log li').count()).toBeGreaterThan(0);
    const rows = await page.locator('#log li').count();
    for (const s of links) s.destroy();
    await expect(page.locator('#status')).not.toHaveText('live', { timeout: 10_000 });
    await expect(page.locator('#status')).toHaveText('live', { timeout: 15_000 * SLOW });
    // The hello after the reconnect carries the whole log again: no row may show twice.
    await page.waitForTimeout(500);
    expect(await page.locator('#log li').count()).toBe(rows);
  } finally {
    for (const s of links) s.destroy();
    await new Promise<void>((done) => proxy.close(() => done()));
    await post({ session_id: 'logs', hook_event_name: 'SessionEnd' });
  }
});

test('a frozen tab catches up when it wakes', async ({ page }) => {
  test.setTimeout(60_000 * SLOW);
  await page.goto(`${BASE}/?test`);
  await expect(page.locator('#status')).toHaveText('live');
  const cdp = await page.context().newCDPSession(page);
  // What a browser does to a tab hidden for a long time: no JS, no frames, no messages read.
  await cdp.send('Page.setWebLifecycleState', { state: 'frozen' });
  await post({ session_id: 'asleep', hook_event_name: 'SessionStart' });
  await post({ session_id: 'asleep', hook_event_name: 'UserPromptSubmit', prompt: 'go' });
  await new Promise((r) => setTimeout(r, 3_000));
  await cdp.send('Page.setWebLifecycleState', { state: 'active' });
  await expect.poll(() => ids(page), { timeout: 15_000 * SLOW }).toContain('asleep');
  await expect(page.locator('#status')).toHaveText('live');
  await post({ session_id: 'asleep', hook_event_name: 'SessionEnd' });
});
