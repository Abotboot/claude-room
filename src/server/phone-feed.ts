import { githubOff } from '../shared/github';
import { withDailyBudget } from '../shared/config';
import { privateLog, privateState } from '../shared/privacy';
import type { ServerMessage } from './server';

/**
 * Phones on the Wi-Fi always get the privacy view: no file names, commands or questions,
 * never the pending approvals (phones are read-only and cannot approve) and never GitHub.
 */
export function forPhone(msg: ServerMessage): ServerMessage {
  switch (msg.type) {
    case 'hello':
      return {
        ...msg,
        state: privateState(msg.state),
        log: privateLog(msg.log),
        approvals: [],
        config: withDailyBudget(msg.config, null),
      };
    // The cost guard is for this computer: phones get no budget.
    case 'config':
      return { ...msg, config: withDailyBudget(msg.config, null) };
    case 'approvals':
      return { ...msg, items: [] };
    case 'state':
      return { ...msg, state: privateState(msg.state) };
    case 'event':
      return { ...msg, entry: privateLog([msg.entry])[0] ?? msg.entry };
    case 'github':
      return { ...msg, github: githubOff() };
    // Workflow boards stay on this computer: phones get none.
    case 'workflows':
      return { ...msg, runs: [] };
    default:
      return msg;
  }
}

/** Local tools without an Origin get the room, but never the pending approvals or GitHub. */
export function withoutApprovals(msg: ServerMessage): ServerMessage {
  if (msg.type === 'hello') return { ...msg, approvals: [] };
  if (msg.type === 'github') return { ...msg, github: githubOff() };
  if (msg.type === 'approvals') return { ...msg, items: [] };
  return msg;
}
