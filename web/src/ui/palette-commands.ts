/**
 * What the command palette offers, built from plain data about the page right now.
 * Pure, so it is unit tested; running a command is up to the page (see CommandPalette).
 */

export type PaletteAction =
  | { readonly kind: 'monitor'; readonly id: string }
  | { readonly kind: 'conversation'; readonly id: string }
  | { readonly kind: 'item'; readonly id: string }
  | { readonly kind: 'lighting'; readonly value: string }
  | { readonly kind: 'page-theme'; readonly value: string }
  | { readonly kind: 'mood'; readonly value: string }
  | { readonly kind: 'world'; readonly value: string }
  | { readonly kind: 'privacy' }
  | { readonly kind: 'settings' }
  | { readonly kind: 'replay' }
  | { readonly kind: 'stats' }
  | { readonly kind: 'insights' }
  | { readonly kind: 'away' }
  | { readonly kind: 'workflow' }
  | { readonly kind: 'budget' }
  | { readonly kind: 'level' }
  | { readonly kind: 'unlock-all' }
  | { readonly kind: 'coffee-talk' }
  | { readonly kind: 'surprises' }
  | { readonly kind: 'morning' }
  | { readonly kind: 'games' }
  | { readonly kind: 'bug-hunt' }
  | { readonly kind: 'shop' }
  | { readonly kind: 'arcade' }
  | { readonly kind: 'puzzle' }
  | { readonly kind: 'help' };

export interface PaletteCommand {
  /** Unique and stable: the option's id in the list is made from it. */
  readonly key: string;
  readonly label: string;
  readonly group: string;
  /** A short note shown beside the label ("Now on", "Opens its card"). */
  readonly hint: string;
  readonly keywords: readonly string[];
  readonly action: PaletteAction;
}

export interface PaletteAgent {
  readonly id: string;
  readonly name: string;
  readonly project: string;
  /** Why it looks stuck (already privacy-safe), when it does. */
  readonly stuck?: string | null;
}

export interface PaletteChoice {
  readonly value: string;
  readonly label: string;
  readonly current: boolean;
}

/** Plain facts about the page; a missing part means the page does not offer it. */
export interface PaletteInput {
  readonly agents: readonly PaletteAgent[];
  /** Conversations open on this computer only, and never in privacy mode. */
  readonly conversations: boolean;
  readonly items: readonly { readonly id: string; readonly label: string }[];
  readonly lighting: readonly PaletteChoice[];
  readonly pageThemes: readonly PaletteChoice[];
  readonly moods: readonly PaletteChoice[];
  /** Office worlds (none on phones). */
  readonly worlds: readonly PaletteChoice[];
  /** null when privacy can't be switched here (phones keep it on). */
  readonly privacy: boolean | null;
  /** null when there is no replay here (phones). */
  readonly replay: boolean | null;
  readonly stats: boolean;
  readonly settings: boolean;
  /** "What happened while I was away" (not on phones or in the demo). */
  readonly away?: boolean;
  /** The workflow board (helper runs), where the page has one. */
  readonly workflow?: boolean;
  /** "This week" insights (this computer only: not on phones or in the demo). */
  readonly insights?: boolean;
  /** The daily budget field (the cost guard), where the page has settings. */
  readonly budget?: boolean;
  /** The office level card, once the office said its level. */
  readonly level?: boolean;
  /** "Everything unlocked": on or off, or null where there is no such switch. */
  readonly unlockAll?: boolean | null;
  /** Coffee talk (agents chat on breaks): on or off, or null where there is no such switch. */
  readonly coffeeTalk?: boolean | null;
  /** Surprises (desk bell, plumber, trophy...): on or off, or null where there is no switch. */
  readonly surprises?: boolean | null;
  /** A morning paper lies on the boss desk today. */
  readonly morning?: boolean;
  /** The games add-on: on or off, or null where there is no such switch (phones). */
  readonly games?: boolean | null;
  /** Bug Hunt (games on only): on or off, or null while there is no such switch. */
  readonly bugHunt?: boolean | null;
  /** The games' shop is in the office now. */
  readonly shop?: boolean;
  /** The arcade cabinet is in the office now. */
  readonly arcade?: boolean;
  /** Today's puzzle can be opened. */
  readonly puzzle?: boolean;
}

const cmd = (
  key: string,
  label: string,
  group: string,
  action: PaletteAction,
  hint = '',
  keywords: readonly string[] = [],
): PaletteCommand => ({ key, label, group, hint, keywords, action });

/** Stuck agents first: "Why is Ada stuck?" opens its monitor, which says why. */
const stuckCommands = (input: PaletteInput): PaletteCommand[] =>
  input.agents
    .filter((a) => a.stuck)
    .map((a) =>
      cmd(
        `stuck:${a.id}`,
        `Why is ${a.name} stuck?`,
        'Agents',
        { kind: 'monitor', id: a.id },
        a.stuck ?? '',
        ['stuck', 'failing', 'loop', 'help', a.project],
      ),
    );

function agentCommands(input: PaletteInput): PaletteCommand[] {
  const watch = input.agents.map((a) =>
    cmd(`monitor:${a.id}`, `Watch ${a.name}`, 'Agents', { kind: 'monitor', id: a.id }, a.project, [
      'agent',
      'monitor',
      'jump',
      a.project,
    ]),
  );
  const stuck = stuckCommands(input);
  if (!input.conversations) return [...stuck, ...watch];
  const talk = input.agents.map((a) =>
    cmd(
      `conversation:${a.id}`,
      `Conversation with ${a.name}`,
      'Conversations',
      { kind: 'conversation', id: a.id },
      a.project,
      ['chat', 'transcript', 'messages', a.project],
    ),
  );
  return [...stuck, ...watch, ...talk];
}

const choices = (
  prefix: string,
  group: string,
  list: readonly PaletteChoice[],
  action: (value: string) => PaletteAction,
  keywords: readonly string[],
): PaletteCommand[] =>
  list.map((c) =>
    cmd(
      `${prefix}:${c.value}`,
      `${group}: ${c.label}`,
      'Look',
      action(c.value),
      c.current ? 'Now on' : '',
      keywords,
    ),
  );

function viewCommands(input: PaletteInput): PaletteCommand[] {
  const out: PaletteCommand[] = [];
  if (input.privacy !== null)
    out.push(
      cmd(
        'privacy',
        input.privacy ? 'Turn privacy mode off' : 'Turn privacy mode on',
        'View',
        { kind: 'privacy' },
        'P',
        ['hide', 'screen share', 'private'],
      ),
    );
  if (input.settings)
    out.push(
      cmd('settings', 'Open settings', 'View', { kind: 'settings' }, '', [
        'preferences',
        'opt-ins',
        'autostart',
        'background',
        'stuck alerts',
      ]),
    );
  if (input.replay !== null)
    out.push(
      cmd('replay', input.replay ? 'Leave replay' : 'Open replay', 'View', { kind: 'replay' }, '', [
        'history',
        'past',
        'timeline',
      ]),
    );
  if (input.stats)
    out.push(cmd('stats', "Open today's stats", 'View', { kind: 'stats' }, '', ['day', 'report']));
  if (input.insights)
    out.push(
      cmd('insights', 'Open this week', 'View', { kind: 'insights' }, '', [
        'week',
        'weekly',
        'insights',
        'trends',
        'compare',
        'last week',
      ]),
    );
  if (input.away)
    out.push(
      cmd('away', 'What happened while I was away', 'View', { kind: 'away' }, '', [
        'away',
        'missed',
        'summary',
        'catch up',
        'since',
      ]),
    );
  if (input.workflow)
    out.push(
      cmd('workflow', 'Open the workflow board', 'View', { kind: 'workflow' }, '', [
        'workflow',
        'helpers',
        'subagents',
        'fan-out',
        'parallel',
        'progress',
      ]),
    );
  if (input.budget)
    out.push(
      cmd('budget', 'Set a daily budget', 'View', { kind: 'budget' }, 'Cost guard', [
        'budget',
        'cost',
        'spend',
        'limit',
        'money',
        'guard',
      ]),
    );
  return [...out, ...levelCommands(input), ...officeCommands(input)];
}

function levelCommands(input: PaletteInput): PaletteCommand[] {
  const out: PaletteCommand[] = [];
  if (input.level)
    out.push(
      cmd('level', 'Open the office level', 'View', { kind: 'level' }, '', [
        'level',
        'grow',
        'progress',
        'unlock',
        'xp',
        'points',
      ]),
    );
  if (input.unlockAll !== undefined && input.unlockAll !== null)
    out.push(
      cmd(
        'unlock-all',
        input.unlockAll ? 'Turn everything unlocked off' : 'Turn everything unlocked on',
        'Look',
        { kind: 'unlock-all' },
        'Settings',
        ['unlock', 'level', 'worlds', 'decor', 'all'],
      ),
    );
  return out;
}

function officeCommands(input: PaletteInput): PaletteCommand[] {
  const out: PaletteCommand[] = [];
  if (input.coffeeTalk !== undefined && input.coffeeTalk !== null)
    out.push(
      cmd(
        'coffee-talk',
        input.coffeeTalk ? 'Turn coffee talk off' : 'Turn coffee talk on',
        'View',
        { kind: 'coffee-talk' },
        'Settings',
        ['coffee', 'talk', 'chat', 'break', 'speech', 'bubbles', 'sofa'],
      ),
    );
  return [...out, ...surpriseCommands(input), ...gameCommands(input)];
}

function gameCommands(input: PaletteInput): PaletteCommand[] {
  const out: PaletteCommand[] = [];
  if (input.games !== undefined && input.games !== null)
    out.push(
      cmd(
        'games',
        input.games ? 'Turn games off' : 'Turn on games',
        'View',
        { kind: 'games' },
        'Settings',
        ['games', 'play', 'coins', 'shop', 'add-on', 'fun'],
      ),
    );
  if (input.bugHunt !== undefined && input.bugHunt !== null)
    out.push(
      cmd(
        'bug-hunt',
        input.bugHunt ? 'Turn bug hunt off' : 'Turn on bug hunt',
        'View',
        { kind: 'bug-hunt' },
        'Games',
        ['bugs', 'bug hunt', 'squash', 'failures', 'game'],
      ),
    );
  if (input.shop)
    out.push(
      cmd('shop', 'Open the shop', 'View', { kind: 'shop' }, 'Games', [
        'shop',
        'coins',
        'buy',
        'store',
        'upgrades',
      ]),
    );
  if (input.arcade)
    out.push(
      cmd('arcade', 'Play arcade games', 'View', { kind: 'arcade' }, 'Games', [
        'arcade',
        'play',
        'merge conflict',
        'deploy dash',
        'bug squash',
        'high scores',
      ]),
    );
  if (input.puzzle)
    out.push(
      cmd('puzzle', "Solve today's puzzle", 'View', { kind: 'puzzle' }, 'Games', [
        'puzzle',
        'daily',
        'quiz',
        'regex',
        'git',
        'shell',
      ]),
    );
  return out;
}

function surpriseCommands(input: PaletteInput): PaletteCommand[] {
  const out: PaletteCommand[] = [];
  if (input.morning)
    out.push(
      cmd('morning', 'Read the morning paper', 'View', { kind: 'morning' }, 'Boss desk', [
        'morning',
        'paper',
        'newspaper',
        'yesterday',
        'news',
      ]),
    );
  if (input.surprises !== undefined && input.surprises !== null)
    out.push(
      cmd(
        'surprises',
        input.surprises ? 'Turn surprises off' : 'Turn surprises on',
        'View',
        { kind: 'surprises' },
        'Settings',
        ['surprise', 'bell', 'plumber', 'trophy', 'pizza', 'morning', 'paper'],
      ),
    );
  return out;
}

/** Every command the page offers now: agents first, then items, the view and the look. */
export function paletteCommands(input: PaletteInput): PaletteCommand[] {
  const items = input.items.map((i) =>
    cmd(`item:${i.id}`, i.label, 'Office items', { kind: 'item', id: i.id }, 'Opens its card', [
      'card',
      'item',
    ]),
  );
  return [
    ...agentCommands(input),
    ...items,
    ...viewCommands(input),
    ...choices('lighting', 'Lighting', input.lighting, (value) => ({ kind: 'lighting', value }), [
      'time of day',
      'theme',
    ]),
    ...choices(
      'page-theme',
      'Page theme',
      input.pageThemes,
      (value) => ({ kind: 'page-theme', value }),
      ['dark', 'light', 'colours'],
    ),
    ...choices('mood', 'Office colours', input.moods, (value) => ({ kind: 'mood', value }), [
      'mood',
      'colors',
    ]),
    ...choices('world', 'Office world', input.worlds, (value) => ({ kind: 'world', value }), [
      'world',
      'room',
      'theme',
    ]),
    cmd('help', 'Show keyboard shortcuts', 'Help', { kind: 'help' }, '?', ['keys', 'help']),
  ];
}
