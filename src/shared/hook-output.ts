/** Zero-dependency part of approving from the screen, bundled into the permission hook. */

/** How long the permission hook waits for a click before Claude falls back to the terminal. */
export const APPROVAL_WAIT_MS = 55_000;

export type Decision = 'allow' | 'deny';

export interface HookDecisionOutput {
  hookSpecificOutput: {
    hookEventName: 'PermissionRequest';
    decision: { behavior: Decision; message?: string };
  };
}

/** The stdout JSON a PermissionRequest hook prints to answer Claude Code. */
export function hookDecisionOutput(decision: Decision): HookDecisionOutput {
  return {
    hookSpecificOutput: {
      hookEventName: 'PermissionRequest',
      decision:
        decision === 'allow'
          ? { behavior: 'allow' }
          : { behavior: 'deny', message: 'The user denied this from the Claude Room screen.' },
    },
  };
}
