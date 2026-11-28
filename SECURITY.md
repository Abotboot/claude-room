# Security Policy

Claude Room runs on your machine, reads Claude Code hook events and, when you turn it on,
can approve tool calls from the browser or serve a phone view on your Wi-Fi. We take bugs in
those paths seriously.

## Reporting a vulnerability

**Please do not open a public issue.** Report it privately through GitHub:

1. Open the repository's **Security** tab.
2. Choose **Report a vulnerability** (or go straight to
   [a new advisory](../../security/advisories/new)).
3. Describe the problem, the version or commit, and steps to reproduce. A proof of concept
   helps, but please do not include real secrets or personal data.

We aim to acknowledge a report within 3 working days and to share a fix plan within 14 days.
We will credit you in the advisory unless you prefer to stay anonymous.

## Supported versions

Only the latest published version on npm gets security fixes.

## In scope

- Anything that lets another website, device or user reach the local server
  (Host/Origin checks, the `--lan` token and cookie, WebSocket access).
- Approving or denying tool calls without the user's action.
- Secrets or file contents leaking into the browser, the event store or logs past the
  redaction in `src/shared/redact.ts`.
- The installer changing `~/.claude/settings.json` beyond Claude Room's own hooks.

## Out of scope

- Attacks that need an attacker already running code as your user on your machine.
- Denial of service against your own localhost server.
