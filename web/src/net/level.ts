import { parseLevelView, type LevelView } from '../../../src/shared/levels';

/** The office level from the office on this computer; null when it cannot be read. */
export async function fetchLevel(get: typeof fetch = fetch): Promise<LevelView | null> {
  try {
    const res = await get('/api/level', { cache: 'no-store' });
    if (!res.ok) return null;
    return parseLevelView(await res.json());
  } catch {
    return null;
  }
}
