import { parseConfig, type RoomConfig } from '../../../src/shared/config';

/** Saves the character settings on the server; the server then broadcasts them to every tab. */
export async function putConfig(config: RoomConfig): Promise<RoomConfig> {
  const res = await fetch('./api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(config),
  });
  if (!res.ok) throw new Error(`Could not save settings (HTTP ${res.status}).`);
  const saved = parseConfig(await res.json());
  if (!saved) throw new Error('The server sent back invalid settings.');
  return saved;
}
