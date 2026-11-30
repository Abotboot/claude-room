/**
 * Coffee talk, part 2: turns facts into short lines from fixed templates. Nothing an agent
 * wrote is ever shown, only counts and a short topic. Privacy gets generic chit-chat. Pure.
 */
import type { TalkFacts } from './coffee-facts';

/** How a line feels, so the reply can match it. */
export type Tone = 'proud' | 'tough' | 'calm';

export interface TalkLine {
  readonly text: string;
  readonly tone: Tone;
}

/** Small talk for privacy mode, or when neither agent has done anything worth telling yet. */
export const CHIT_CHAT: readonly (readonly [string, string])[] = [
  ['Good coffee today', 'Just what I needed'],
  ['Nice to stretch my legs', 'Same here'],
  ['How is your day going?', 'Busy, but good'],
  ['Short break, then back to it', 'Sounds like a plan'],
  ['This sofa is comfy', 'Best seat in the office'],
  ['Busy day, huh?', 'Never a dull moment'],
];

/** Answers to someone else's news, by its tone. */
export const REPLIES: Record<Tone, readonly string[]> = {
  proud: ['Nice one!', 'Well done!', 'Love to hear it'],
  tough: ['Oof. Hang in there', 'Been there', 'You will get it'],
  calm: ['Same here', 'Ha, true', 'Totally'],
};

const ORDINAL = ['', 'First', 'Second', 'Third', 'Fourth', 'Fifth'];

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const pick = <T>(list: readonly T[], seed: number): T => list[Math.abs(seed) % list.length] as T;

const line = (tone: Tone, ...texts: string[]) => ({ tone, texts });

function tryLine(count: number, topic: string): string {
  const nth = ORDINAL[count];
  return nth ? `${nth} try on ${topic}…` : `Lost count of tries on ${topic}`;
}

/** Every line the facts support, most interesting first. Each has a few ways to say it. */
export function candidates(f: TalkFacts): { tone: Tone; texts: string[] }[] {
  const out: { tone: Tone; texts: string[] }[] = [];
  if (f.fixedTests)
    out.push(line('proud', 'Finally got the tests green', 'Tests are green again. Phew'));
  if (f.stillFailing && f.retries)
    out.push(line('tough', tryLine(f.retries.count, f.retries.topic)));
  else if (f.stillFailing) out.push(line('tough', `Still fighting ${f.stillFailing}`));
  else if (f.retries)
    out.push(
      line('proud', `Took ${plural(f.retries.count, 'try', 'tries')} on ${f.retries.topic}`),
    );
  if (f.longTestMin > 0)
    out.push(line('tough', `That test run took ${plural(f.longTestMin, 'minute')}`));
  if (f.pushes > 0) out.push(line('proud', 'Pushed my work. Feels good', 'Just pushed my changes'));
  if (f.files >= 3)
    out.push(line('calm', `Touched ${f.files} files today`, `${f.files} files changed so far`));
  if (f.finished >= 2) out.push(line('proud', `Wrapped up ${f.finished} tasks so far`));
  else if (f.finished === 1) out.push(line('calm', 'Just finished a task'));
  if (f.commits > 0)
    out.push(line('calm', f.commits === 1 ? 'Made a commit' : `Made ${f.commits} commits`));
  if (f.buildsOk > 0) out.push(line('proud', 'The build is green'));
  if (f.testsPassed > 0 && !f.fixedTests) out.push(line('calm', 'Tests passed, nice and calm'));
  return out;
}

/**
 * Which of the top lines a seed picks: the best news half the time, the next two a quarter
 * each, so lines vary but stay on what matters most.
 */
const TOP_ROLL = [0, 0, 1, 2] as const;

/**
 * One line for an agent: from its own facts, or chit-chat when it has none or privacy is on.
 * `seed` picks among the top lines and their wordings, so the same pair can say new things.
 * `avoid` drops news the other agent just said, so nobody repeats it word for word.
 */
export function lineFor(facts: TalkFacts | null, seed: number, avoid = ''): TalkLine {
  const list = facts ? candidates(facts).filter((c) => !c.texts.includes(avoid)) : [];
  if (list.length === 0) return { text: pick(CHIT_CHAT, seed)[0], tone: 'calm' };
  const chosen = list[Math.min(pick(TOP_ROLL, seed), list.length - 1)] ?? list[0];
  if (!chosen) return { text: pick(CHIT_CHAT, seed)[0], tone: 'calm' };
  return { text: pick(chosen.texts, seed >> 3), tone: chosen.tone };
}

/** Said back when the other agent has the very same news. */
export const ME_TOO = 'Me too!';

/**
 * The other agent's turn: its own news when it has some (and privacy is off), "Me too!" when
 * its only news is the same, otherwise a reply that fits the first line's tone.
 */
export function replyFor(first: TalkLine, facts: TalkFacts | null, seed: number): TalkLine {
  const own = facts ? candidates(facts) : [];
  if (own.some((c) => !c.texts.includes(first.text))) return lineFor(facts, seed, first.text);
  if (own.length > 0) return { text: ME_TOO, tone: 'calm' };
  return { text: pick(REPLIES[first.tone], seed), tone: 'calm' };
}

/** Who opens (0: the first agent, 1: the second) and the two lines, in speaking order. */
export interface Exchange {
  readonly opener: 0 | 1;
  readonly lines: readonly [string, string];
}

/** A whole exchange: two agents' facts (null each in privacy mode) give two lines. */
export function exchange(
  first: TalkFacts | null,
  second: TalkFacts | null,
  seed: number,
): Exchange {
  const hasNews = (f: TalkFacts | null) => !!f && candidates(f).length > 0;
  if (!hasNews(first) && !hasNews(second)) return { opener: 0, lines: pick(CHIT_CHAT, seed) };
  // The one with news speaks first.
  const opener = hasNews(first) ? 0 : 1;
  const [a, b] = opener === 0 ? [first, second] : [second, first];
  const opening = lineFor(a, seed);
  return { opener, lines: [opening.text, replyFor(opening, b, seed + 1).text] };
}
