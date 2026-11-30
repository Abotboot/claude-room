/**
 * The macOS LaunchAgent file for "start at login": writing it, and reading back the Node.js
 * path it runs, so status and doctor can tell when that Node.js has gone away.
 */
export const LOGIN_LABEL = 'com.claude-room.office';

const XML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};
const XML_UNESCAPES: Record<string, string> = Object.fromEntries(
  Object.entries(XML_ESCAPES).map(([c, e]) => [e, c]),
);
const xml = (s: string): string => s.replace(/[&<>"']/g, (c) => XML_ESCAPES[c] ?? c);
const unxml = (s: string): string =>
  s.replace(/&(?:amp|lt|gt|quot|apos);/g, (e) => XML_UNESCAPES[e] ?? e);
const str = (s: string) => `<string>${xml(s)}</string>`;

/** launchd starts agents with a bare PATH, so the installing shell's PATH is passed on. */
const envBlock = (path: string | undefined): string =>
  path
    ? `
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    ${str(path)}
  </dict>`
    : '';

/**
 * The LaunchAgent: runs `node office.mjs --port <port>` once at login, output to the log, with
 * the PATH it was installed with (so a Homebrew gh is found, as in a terminal).
 */
export function plistText(
  node: string,
  office: string,
  port: number,
  log: string,
  path?: string,
): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  ${str(LOGIN_LABEL)}
  <key>ProgramArguments</key>
  <array>
    ${str(node)}
    ${str(office)}
    ${str('--port')}
    ${str(String(port))}
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <false/>
  <key>StandardOutPath</key>
  ${str(log)}
  <key>StandardErrorPath</key>
  ${str(log)}${envBlock(path)}
</dict>
</plist>
`;
}

const FIRST_ARGUMENT = /<key>ProgramArguments<\/key>\s*<array>\s*<string>([^<]*)<\/string>/;

/** The program the LaunchAgent runs (the Node.js path), or null when the file has none. */
export function plistNode(text: string): string | null {
  const match = FIRST_ARGUMENT.exec(text);
  return match?.[1] ? unxml(match[1]) : null;
}
