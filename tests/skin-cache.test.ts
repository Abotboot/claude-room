import { describe, expect, it } from 'vitest';
import { SkinCache } from '../web/src/worlds/skin-cache';

/** A cache whose draws and frees are counted. */
const counted = () => {
  const freed: string[] = [];
  let drawn = 0;
  const cache = new SkinCache<string>((v) => freed.push(v));
  const draw = (key: string) => () => {
    drawn++;
    return `sheet:${key}`;
  };
  return { cache, freed, draw, drawn: () => drawn };
};

describe('SkinCache', () => {
  it('frees every look once the people wearing them have left', () => {
    const { cache, freed, draw } = counted();
    const ids = Array.from({ length: 200 }, (_, i) => `agent-${i}`);
    for (const id of ids) cache.get(id, `look-${id}`, draw(id));
    expect(cache.size).toBe(200);
    // Everyone but the last two leaves (Director.update after the fade-out).
    cache.keep(new Set(ids.slice(-2)));
    expect(cache.size).toBe(2);
    expect(freed).toHaveLength(198);
    cache.keep(new Set());
    expect(cache.size).toBe(0);
    expect(freed).toHaveLength(200);
  });

  it('draws a shared look once and keeps it while anyone still wears it', () => {
    const { cache, freed, draw, drawn } = counted();
    expect(cache.get('a', 'same', draw('same'))).toBe('sheet:same');
    expect(cache.get('b', 'same', draw('same'))).toBe('sheet:same');
    expect(drawn()).toBe(1);
    cache.release('a');
    expect(freed).toEqual([]);
    cache.release('b');
    expect(freed).toEqual(['sheet:same']);
    // Releasing someone unknown (or twice) is harmless.
    cache.release('b');
    expect(freed).toEqual(['sheet:same']);
  });

  it('frees the old look when a wearer changes to another one', () => {
    const { cache, freed, draw } = counted();
    cache.get('a', 'one', draw('one'));
    cache.get('a', 'two', draw('two'));
    expect(freed).toEqual(['sheet:one']);
    expect(cache.size).toBe(1);
  });

  it('remembers a look that could not be drawn instead of trying again for each wearer', () => {
    let tries = 0;
    const cache = new SkinCache<string>(() => undefined);
    const fail = () => {
      tries++;
      return null;
    };
    expect(cache.get('a', 'broken', fail)).toBeNull();
    expect(cache.get('b', 'broken', fail)).toBeNull();
    expect(tries).toBe(1);
    expect(cache.size).toBe(0);
  });

  it('clear frees everything at once', () => {
    const { cache, freed, draw } = counted();
    cache.get('a', 'one', draw('one'));
    cache.get('b', 'two', draw('two'));
    cache.clear();
    expect(freed.sort()).toEqual(['sheet:one', 'sheet:two']);
    expect(cache.size).toBe(0);
  });
});
