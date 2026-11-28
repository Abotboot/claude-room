import type { IncomingMessage, ServerResponse } from 'node:http';
import { MAX_CONFIG_BYTES, parseConfig, type RoomConfig } from '../shared/config';
import { isSameOriginOrNone, readJson, send } from './http';

/**
 * PUT /api/config. Requires a JSON content type (cross-site forms can't send one without a
 * CORS preflight) and, when a browser sends one, the exact Origin of this server, then validates and hands the clean config to apply().
 */
export async function handleConfigPut(
  req: IncomingMessage,
  res: ServerResponse,
  apply: (config: RoomConfig) => void,
): Promise<void> {
  if (!isSameOriginOrNone(req)) return send(res, 403, { error: 'forbidden origin' });
  if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) {
    req.resume();
    return send(res, 415, { error: 'expected application/json' });
  }
  const body = await readJson(req, res, MAX_CONFIG_BYTES);
  if (!body) return;
  const config = parseConfig(body.value);
  if (!config) return send(res, 400, { error: 'invalid config' });
  apply(config);
  send(res, 200, config);
}
