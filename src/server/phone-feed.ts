import { privateLog, privateState } from '../shared/privacy';
import type { ServerMessage } from './server';

/**
 * Phones on the Wi-Fi always get the privacy view: no file names, commands or questions,
 * and never the pending approvals (phones are read-only and cannot approve).
 */
export function forPhone(msg: ServerMessage): ServerMessage {
  switch (msg.type) {
    case 'hello':
      return {
        ...msg,
        state: privateState(msg.state),
        log: privateLog(msg.log),
        approvals: [],
      };
    case 'approvals':
      return { ...msg, items: [] };
    case 'state':
      return { ...msg, state: privateState(msg.state) };
    case 'event':
      return { ...msg, entry: privateLog([msg.entry])[0] ?? msg.entry };
    default:
      return msg;
  }
}

/** Local tools without an Origin get the room, but never the pending approvals. */
export function withoutApprovals(msg: ServerMessage): ServerMessage {
  if (msg.type === 'hello') return { ...msg, approvals: [] };
  if (msg.type === 'approvals') return { ...msg, items: [] };
  return msg;
}
