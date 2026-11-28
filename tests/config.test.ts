import { describe, expect, it } from 'vitest';
import {
  MAX_NAME_LENGTH,
  MAX_PROJECTS,
  displayName,
  emptyConfig,
  knownProjects,
  shirtHex,
  parseConfig,
  renameAgent,
  resolveLook,
  withProjectLook,
  type RoomConfig,
} from '../src/shared/config';

const cfg = (projects: RoomConfig['projects']): RoomConfig => ({ version: 1, projects });

describe('parseConfig', () => {
  it('accepts an empty config and a full project look', () => {
    expect(parseConfig(emptyConfig())).toEqual({ version: 1, projects: {} });
    const full = cfg({ shop: { name: 'Shop Bot', shirt: '#3e8e8a', hat: 'crown' } });
    expect(parseConfig(full)).toEqual(full);
  });

  it('trims names and lowercases shirt colors', () => {
    const parsed = parseConfig(cfg({ shop: { name: '  Shoppy  ', shirt: '#D97757' } }));
    expect(parsed?.projects.shop).toEqual({ name: 'Shoppy', shirt: '#d97757' });
  });

  it('rejects anything that is not a valid config', () => {
    expect(parseConfig(null)).toBeNull();
    expect(parseConfig('x')).toBeNull();
    expect(parseConfig({ version: 2, projects: {} })).toBeNull();
    expect(parseConfig(cfg({ shop: { shirt: 'red' } }))).toBeNull();
    expect(parseConfig(cfg({ shop: { shirt: '#12345' } }))).toBeNull();
    expect(parseConfig(cfg({ shop: { hat: 'tophat' } as never }))).toBeNull();
    expect(parseConfig(cfg({ shop: { name: 'x'.repeat(MAX_NAME_LENGTH + 1) } }))).toBeNull();
    expect(parseConfig(cfg({ shop: { name: 'bad\u0007name' } }))).toBeNull();
    expect(parseConfig(cfg({ '': { name: 'x' } }))).toBeNull();
    expect(parseConfig(cfg({ ['p'.repeat(201)]: { name: 'x' } }))).toBeNull();
  });

  it('drops unknown fields instead of keeping them', () => {
    const parsed = parseConfig({ version: 1, projects: { shop: { hat: 'cap', evil: 1 } }, x: 1 });
    expect(parsed).toEqual(cfg({ shop: { hat: 'cap' } }));
  });

  it('caps the number of projects', () => {
    const many = Object.fromEntries(
      Array.from({ length: MAX_PROJECTS + 1 }, (_, i) => [`p${i}`, { hat: 'cap' as const }]),
    );
    expect(parseConfig(cfg(many))).toBeNull();
  });

  it('treats an empty name as no override', () => {
    expect(parseConfig(cfg({ shop: { name: '   ' } }))?.projects.shop).toEqual({});
  });
});

describe('withProjectLook', () => {
  it('returns a new config without mutating the old one', () => {
    const before = emptyConfig();
    const after = withProjectLook(before, 'shop', { hat: 'cap' });
    expect(before.projects).toEqual({});
    expect(after.projects.shop).toEqual({ hat: 'cap' });
  });

  it('removes a project whose look has no overrides left', () => {
    const before = cfg({ shop: { hat: 'cap' }, app: { name: 'App' } });
    const after = withProjectLook(before, 'shop', {});
    expect(after.projects).toEqual({ app: { name: 'App' } });
    expect(before.projects.shop).toEqual({ hat: 'cap' });
  });

  it('drops blank names and undefined fields', () => {
    const after = withProjectLook(emptyConfig(), 'shop', {
      name: '  ',
      shirt: undefined,
      hat: 'none',
    });
    expect(after.projects.shop).toEqual({ hat: 'none' });
  });
});

describe('resolveLook', () => {
  const config = cfg({
    shop: { name: 'Shop Bot', shirt: '#8b6bb8', hat: 'none' },
    app: { hat: 'headband' },
  });

  it('uses the defaults when nothing is set', () => {
    expect(resolveLook(emptyConfig(), 'shop', { shirt: 0x123456, hat: 'crown' })).toEqual({
      name: null,
      shirt: 0x123456,
      hat: 'crown',
    });
  });

  it('lets the override win over the model hat, including "none"', () => {
    expect(resolveLook(config, 'shop', { shirt: 1, hat: 'crown' })).toEqual({
      name: 'Shop Bot',
      shirt: 0x8b6bb8,
      hat: null,
    });
    expect(resolveLook(config, 'app', { shirt: 1, hat: null }).hat).toBe('headband');
    expect(resolveLook(config, 'app', { shirt: 1, hat: 'cap' }).shirt).toBe(1);
  });
});

describe('displayName', () => {
  const config = cfg({ shop: { name: 'Shop Bot' } });

  it('replaces the project part of a main agent name', () => {
    expect(displayName(config, 'shop', 'shop')).toBe('Shop Bot');
    expect(displayName(config, 'shop', 'shop #2')).toBe('Shop Bot #2');
  });

  it('leaves helpers and unconfigured projects alone', () => {
    expect(displayName(config, 'shop', 'Explore')).toBe('Explore');
    expect(displayName(config, 'other', 'other')).toBe('other');
    expect(displayName(config, 'shop', 'shopping')).toBe('shopping');
  });

  it('renames with an already resolved override', () => {
    expect(renameAgent('shop #3', 'shop', 'Bot')).toBe('Bot #3');
    expect(renameAgent('shop', 'shop', null)).toBe('shop');
  });
});

describe('knownProjects', () => {
  it('lists projects in the room and configured ones, sorted and unique', () => {
    const agents = [{ project: 'shop' }, { project: 'app' }, { project: 'shop' }];
    expect(knownProjects(agents, cfg({ zed: { hat: 'cap' }, app: { hat: 'none' } }))).toEqual([
      'app',
      'shop',
      'zed',
    ]);
    expect(knownProjects([], emptyConfig())).toEqual([]);
  });
});

describe('shirtHex', () => {
  it('formats a color number as a CSS hex string', () => {
    expect(shirtHex(0x3e8e8a)).toBe('#3e8e8a');
    expect(shirtHex(0x00000f)).toBe('#00000f');
  });
});
