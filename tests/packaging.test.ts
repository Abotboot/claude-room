import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildHooksMap, HOOK_EVENTS } from '../src/cli/hooks-config';
import { PLUGIN_COMMAND, PLUGIN_NAME, pluginHooksFile, pluginEnabled } from '../src/cli/plugin';

const root = join(import.meta.dirname, '..');
const json = (rel: string) => JSON.parse(readFileSync(join(root, rel), 'utf8'));
const pkg = json('package.json');
const plugin = json('.claude-plugin/plugin.json');
const marketplace = json('.claude-plugin/marketplace.json');

describe('package.json is ready for npm', () => {
  it('has the public metadata npm shows', () => {
    expect(pkg.name).toBe('claude-room');
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(pkg.private).toBeUndefined();
    expect(pkg.license).toBe('MIT');
    expect(pkg.description.length).toBeGreaterThan(10);
    expect(pkg.keywords).toEqual(expect.arrayContaining(['claude-code', 'hooks', 'pixel-art']));
    expect(pkg.repository).toEqual({
      type: 'git',
      url: 'git+https://github.com/harpreetkbadhan/claude-room.git',
    });
    expect(pkg.homepage).toMatch(/^https:\/\/github\.com\/harpreetkbadhan\/claude-room/);
    expect(pkg.bugs.url).toBe('https://github.com/harpreetkbadhan/claude-room/issues');
    expect(pkg.engines.node).toBe('>=18.18');
  });

  it('ships the CLI, the web app and the plugin, nothing else', () => {
    expect(pkg.bin).toEqual({ 'claude-room': 'dist/cli.js' });
    expect([...pkg.files].sort()).toEqual(['.claude-plugin/plugin.json', 'dist', 'hooks'].sort());
    expect(pkg.scripts.prepublishOnly).toMatch(/build/);
  });

  it('keeps runtime dependencies minimal (the web bundle is prebuilt)', () => {
    expect(Object.keys(pkg.dependencies).sort()).toEqual(['ws', 'zod']);
  });
});

describe('Claude Code plugin manifest', () => {
  it('uses a name that is not reserved for Anthropic plugins', () => {
    expect(plugin.name).toBe(PLUGIN_NAME);
    expect(plugin.name).toMatch(/^[a-z][a-z0-9-]*$/);
    expect(plugin.name).not.toMatch(/(^|-)(claude|anthropic)(-|$)/);
  });

  it('mirrors the package metadata', () => {
    expect(plugin.version).toBe(pkg.version);
    expect(plugin.license).toBe(pkg.license);
    expect(plugin.repository).toBe('https://github.com/harpreetkbadhan/claude-room');
    expect(plugin.homepage).toBe(pkg.homepage);
    expect(plugin.author.name).toBeTruthy();
    expect(plugin.description).toMatch(/pixel/i);
  });

  it('bundles exactly the hooks the installer would add, pointing at the bundled emitter', () => {
    expect(PLUGIN_COMMAND).toBe('node "${CLAUDE_PLUGIN_ROOT}/dist/emit.mjs"');
    const file = json('hooks/hooks.json');
    expect(file).toEqual(pluginHooksFile());
    expect(Object.keys(file.hooks)).toEqual([...HOOK_EVENTS]);
    expect(file.hooks).toEqual(buildHooksMap(PLUGIN_COMMAND));
  });

  it('is listed in a marketplace that fetches the npm package', () => {
    expect(marketplace.name).toBe(PLUGIN_NAME);
    expect(marketplace.owner.name).toBeTruthy();
    expect(marketplace.plugins).toHaveLength(1);
    expect(marketplace.plugins[0]).toMatchObject({
      name: PLUGIN_NAME,
      source: { source: 'npm', package: pkg.name },
    });
  });

  it('only references files that the package ships', () => {
    expect(existsSync(join(root, 'hooks', 'hooks.json'))).toBe(true);
    expect(PLUGIN_COMMAND).toContain(`${pkg.bin['claude-room'].replace('cli.js', 'emit.mjs')}`);
  });
});

describe('pluginEnabled', () => {
  it('is true when the plugin is enabled from any marketplace', () => {
    expect(pluginEnabled({ enabledPlugins: { [`${PLUGIN_NAME}@${PLUGIN_NAME}`]: true } })).toBe(
      true,
    );
    expect(pluginEnabled({ enabledPlugins: { [`${PLUGIN_NAME}@local-dev`]: true } })).toBe(true);
  });

  it('is false when disabled, missing or malformed', () => {
    expect(pluginEnabled({ enabledPlugins: { [`${PLUGIN_NAME}@x`]: false } })).toBe(false);
    expect(pluginEnabled({ enabledPlugins: { [`not-${PLUGIN_NAME}@x`]: true } })).toBe(false);
    expect(pluginEnabled({ enabledPlugins: { [PLUGIN_NAME]: true } })).toBe(false);
    expect(pluginEnabled({ enabledPlugins: ['x'] })).toBe(false);
    expect(pluginEnabled({})).toBe(false);
    expect(pluginEnabled(null)).toBe(false);
    expect(pluginEnabled('nope')).toBe(false);
  });
});
