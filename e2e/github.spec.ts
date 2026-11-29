import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { GithubData } from '../src/server/github/collect';
import type { GithubSource } from '../src/server/github/source';
import { startServer, type RoomServer } from '../src/server/server';

interface Cam {
  scale: number;
  x: number;
  y: number;
}
interface CharView {
  id: string;
  x: number;
  y: number;
  seated: boolean;
  walking: boolean;
}
type Hook = {
  camera(): Cam;
  chars(): CharView[];
  github(): { lights: string; unread: number | null } | null;
};
const github = (page: Page) =>
  page.evaluate(() => (window as unknown as { __claudeRoom: Hook }).__claudeRoom.github());
const camera = (page: Page) =>
  page.evaluate(() => (window as unknown as { __claudeRoom: Hook }).__claudeRoom.camera());
const chars = (page: Page) =>
  page.evaluate(() => (window as unknown as { __claudeRoom: Hook }).__claudeRoom.chars());

async function openFromMenu(page: Page, name: string) {
  await page.locator('#items-toggle').click();
  await page.locator('#items-menu').getByRole('button', { name }).click();
  await expect(page.locator('.item-view .desk-title')).toHaveText(name);
}

async function clickWorld(page: Page, x: number, y: number) {
  const cam = await camera(page);
  const box = await page.locator('#canvas canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  await page.mouse.click(box.x + cam.x + x * cam.scale, box.y + cam.y + y * cam.scale);
}

async function boot(page: Page, url: string) {
  await page.goto(url);
  await page.waitForFunction(
    () => 'github' in ((window as { __claudeRoom?: object }).__claudeRoom ?? {}),
  );
}

test.describe('GitHub in the office, off (the default)', () => {
  test('the rack is dim and its card says how to turn it on', async ({ page }) => {
    await boot(page, '/?test');
    await expect.poll(() => github(page)).toEqual({ lights: 'off', unread: null });
    await openFromMenu(page, 'GitHub rack');
    const card = page.locator('.item-view');
    await expect(card).toContainText('GitHub in the office is off.');
    await expect(card).toContainText('npx claude-room install --github');
    await page.keyboard.press('Escape');
    await openFromMenu(page, 'Mail tray');
    await expect(card).toContainText('npx claude-room install --github');
    expect(await card.locator('a').count()).toBe(0);
  });
});

/** A made-up GitHub, injected straight into a server started here: no network, no gh. */
const CWD = mkdtempSync(join(tmpdir(), 'claude-room-gh-e2e-'));
const DATA: GithubData = {
  prs: [
    {
      repo: 'octo/app',
      number: 7,
      title: '<img src=x onerror=alert(1)> Add cart',
      branch: 'feat/cart',
      url: 'https://github.com/octo/app/pull/7',
      draft: false,
      mine: true,
      checks: 'failure',
    },
  ],
  reviews: [
    {
      repo: 'octo/app',
      number: 3,
      title: 'Fix login',
      author: 'pal',
      url: 'https://github.com/octo/app/pull/3',
    },
  ],
  notifications: {
    count: 3,
    more: false,
    latest: [
      {
        title: 'You were mentioned',
        repo: 'octo/app',
        url: 'https://github.com/octo/app/issues/1',
      },
    ],
  },
  desks: [{ cwd: CWD, repo: 'octo/app', branch: 'feat/cart', pr: 'octo/app#7' }],
};

test.describe('GitHub in the office, on (fake data source)', () => {
  let server: RoomServer | null = null;
  test.beforeAll(async () => {
    const source: GithubSource = { load: () => Promise.resolve(DATA) };
    server = await startServer({
      // Any free port: a fixed one collides with other offices running on this computer.
      port: 0,
      webDir: resolve('dist/web'),
      github: { source, intervalMs: 60_000 },
    });
  });
  test.afterAll(async () => {
    await server?.close();
  });

  test('CI lights, the mail tray, the cards and the desk card', async ({ page, request }) => {
    const base = `http://localhost:${server?.port}`;
    const post = await request.post(`${base}/event`, {
      data: { session_id: 'gh-1', cwd: CWD, hook_event_name: 'SessionStart', source: 'startup' },
    });
    expect(post.status()).toBe(204);
    await boot(page, `${base}/?test&focus`);
    await expect.poll(() => github(page)).toEqual({ lights: 'failure', unread: 3 });

    // The rack card: untrusted titles stay text, links go to github.com in a new tab.
    await clickWorld(page, 1038, 600);
    const card = page.locator('.item-view');
    await expect(card.locator('.desk-title')).toHaveText('GitHub rack');
    await expect(card).toContainText('Red light: some checks failed.');
    await expect(card).toContainText('<img src=x onerror=alert(1)> Add cart');
    expect(await card.locator('img').count()).toBe(0);
    const link = card.getByRole('link', { name: /Add cart/ });
    await expect(link).toHaveAttribute('href', 'https://github.com/octo/app/pull/7');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(card).toContainText('Fix login');

    // Privacy mode hides the details.
    await page.keyboard.press('p');
    await expect(card).toContainText('Hidden in privacy mode.');
    await expect(card).not.toContainText('Add cart');
    await page.keyboard.press('p');
    await page.keyboard.press('Escape');

    await openFromMenu(page, 'Mail tray');
    await expect(card).toContainText('3 unread notifications.');
    await expect(card.getByRole('link', { name: 'You were mentioned' })).toHaveAttribute(
      'href',
      'https://github.com/octo/app/issues/1',
    );
    await page.keyboard.press('Escape');

    // The agent's desk card shows its branch's pull request.
    await expect
      .poll(async () => (await chars(page)).some((c) => c.seated && !c.walking), {
        timeout: 20_000,
      })
      .toBe(true);
    const seated = (await chars(page)).find((c) => c.seated && !c.walking) as CharView;
    await clickWorld(page, seated.x - 70, seated.y + 4);
    const desk = page.locator('.desk-view');
    await expect(
      desk.getByRole('link', { name: 'Pull request #7: checks failed' }),
    ).toHaveAttribute('href', 'https://github.com/octo/app/pull/7');
  });

  test('phones and other websites never get it', async ({ request }) => {
    const base = `http://127.0.0.1:${server?.port}`;
    const own = await request.get(`${base}/api/github`);
    expect((await own.json()).state).toBe('ready');
    const other = await request.get(`${base}/api/github`, {
      headers: { origin: 'http://localhost:9999' },
    });
    expect(other.status()).toBe(403);
  });
});
