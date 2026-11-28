import { privateLog, privateState } from '../shared/privacy';
import type { ServerMessage } from './server';

/** Phones on the Wi-Fi always get the privacy view: no file names, commands or questions. */
export function forPhone(msg: ServerMessage): ServerMessage {
  switch (msg.type) {
    case 'hello':
      return { ...msg, state: privateState(msg.state), log: privateLog(msg.log) };
    case 'state':
      return { ...msg, state: privateState(msg.state) };
    case 'event':
      return { ...msg, entry: privateLog([msg.entry])[0] ?? msg.entry };
    default:
      return msg;
  }
}
