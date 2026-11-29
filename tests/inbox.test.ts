import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInbox, MAX_SESSIONS, WAITING_TTL_MS, type Answer } from '../src/server/inbox';
import { cleanMessage, INBOX_HISTORY, MESSAGE_MAX, wakeText } from '../src/shared/inbox';

const POLL = 1_000;
let t = 1_000_000;
const now = () => t;

beforeEach(() => {
  vi.useFakeTimers();
  t = 1_000_000;
});
afterEach(() => vi.useRealTimers());

const make = () => {
  const ends: Array<[string, string, string]> = [];
  const changes: string[] = [];
  const inbox = createInbox({
    now,
    pollMs: POLL,
    onChange: (s) => changes.push(s),
    onEnd: (s, item, outcome) => ends.push([s, item.text, outcome]),
  });
  return { inbox, ends, changes };
};

const alive = () => true;

describe('inbox: hand-over between the page and the message hook', () => {
  it('delivers at once to a hook that is already waiting', async () => {
    const { inbox, ends } = make();
    const l = inbox.listen('s1', t, alive);
    expect(inbox.view('s1').listening).toBe(true);
    const sent = inbox.send('s1', 'run the tests');
    expect(sent).toMatchObject({ ok: true, delivered: true });
    const a = await l.wait;
    expect(a).toMatchObject({
      kind: 'message',
      item: { text: 'run the tests', status: 'delivered' },
    });
    expect(ends).toEqual([['s1', 'run the tests', 'delivered']]);
    expect(inbox.view('s1').listening).toBe(false);
  });

  it('keeps a message for a busy agent until its next turn ends', async () => {
    const { inbox } = make();
    const sent = inbox.send('s1', 'also update the docs');
    expect(sent).toMatchObject({ ok: true, delivered: false });
    expect(inbox.view('s1').items[0]?.status).toBe('waiting');
    const a = await inbox.listen('s1', t, alive).wait;
    expect(a.kind).toBe('message');
    expect(inbox.view('s1').items[0]?.status).toBe('delivered');
  });

  it('holds one waiting message per session', () => {
    const { inbox } = make();
    expect(inbox.send('s1', 'one').ok).toBe(true);
    expect(inbox.send('s1', 'two')).toEqual({ ok: false, why: 'busy' });
    expect(inbox.send('s2', 'other session').ok).toBe(true);
  });

  it('answers "nothing" after one poll and still counts as listening while the hook re-polls', async () => {
    const { inbox } = make();
    const l = inbox.listen('s1', t, alive);
    vi.advanceTimersByTime(POLL);
    expect(await l.wait).toEqual({ kind: 'nothing' });
    expect(inbox.view('s1').listening).toBe(true);
    t += 5_000;
    expect(inbox.view('s1').listening).toBe(false);
  });

  it('never hands a message to a hook whose connection is gone', async () => {
    const { inbox } = make();
    let up = true;
    const l = inbox.listen('s1', t, () => up);
    up = false;
    expect(inbox.send('s1', 'hi')).toMatchObject({ ok: true, delivered: false });
    l.stop();
    expect(await l.wait).toEqual({ kind: 'gone' });
    expect(inbox.view('s1').items[0]?.status).toBe('waiting');
  });

  it('withdraws a waiting message when the user types in the terminal', () => {
    const { inbox, ends } = make();
    inbox.send('s1', 'delete the old migrations');
    inbox.hangUp('s1');
    expect(inbox.view('s1').items[0]?.status).toBe('cancelled');
    expect(ends).toEqual([['s1', 'delete the old migrations', 'cancelled']]);
  });

  it('withdraws a message nobody picked up within the hour', async () => {
    const { inbox, ends } = make();
    inbox.send('s1', 'stale by now');
    t += WAITING_TTL_MS - 1;
    expect(inbox.view('s1').items[0]?.status).toBe('waiting');
    t += 1;
    const l = inbox.listen('s1', t, alive);
    expect(inbox.view('s1').items[0]?.status).toBe('cancelled');
    expect(ends[0]?.[2]).toBe('cancelled');
    vi.advanceTimersByTime(POLL);
    expect(await l.wait).toEqual({ kind: 'nothing' });
  });

  it('marks hooks stale even when the user types before the hook first polls', async () => {
    const { inbox } = make();
    const started = t;
    t += 10;
    inbox.hangUp('fresh');
    expect(await inbox.listen('fresh', started, alive).wait).toEqual({ kind: 'gone' });
  });

  it('never hands a waiting message to a poll whose connection already died', async () => {
    const { inbox } = make();
    inbox.send('s1', 'keep me');
    expect(await inbox.listen('s1', t, () => false).wait).toEqual({ kind: 'gone' });
    expect(inbox.view('s1').items[0]?.status).toBe('waiting');
  });

  it('never forgets a session with a waiting message or a listening hook', async () => {
    const { inbox } = make();
    inbox.send('keeps-message', 'hold on');
    const l = inbox.listen('keeps-hook', t, alive);
    for (let i = 0; i < MAX_SESSIONS + 5; i++) inbox.hangUp(`quiet-${i}`);
    expect(inbox.view('keeps-message').items[0]?.status).toBe('waiting');
    inbox.send('keeps-hook', 'still delivered');
    expect((await l.wait).kind).toBe('message');
  });

  it('stops the waiting hook when the user types in the terminal', async () => {
    const { inbox } = make();
    const l = inbox.listen('s1', t - 10, alive);
    inbox.hangUp('s1');
    expect(await l.wait).toEqual({ kind: 'gone' });
    // The same (old) hook polling again is told to stop for good.
    expect(await inbox.listen('s1', t - 10, alive).wait).toEqual({ kind: 'gone' });
    inbox.send('s1', 'later');
    // A hook started after that turn gets a message sent after the prompt.
    t += 60_000;
    expect((await inbox.listen('s1', t, alive).wait).kind).toBe('message');
  });

  it('lets a newer hook take over from an older one', async () => {
    const { inbox } = make();
    const old = inbox.listen('s1', t, alive);
    const fresh = inbox.listen('s1', t + 5, alive);
    expect(await old.wait).toEqual({ kind: 'gone' });
    expect(await inbox.listen('s1', t, alive).wait).toEqual({ kind: 'gone' });
    inbox.send('s1', 'for the new one');
    expect((await fresh.wait).kind).toBe('message');
  });

  it('withdraws a waiting message, and only a waiting one', async () => {
    const { inbox, ends } = make();
    const sent = inbox.send('s1', 'never mind');
    if (!sent.ok) throw new Error('not sent');
    expect(inbox.cancel('s1', sent.item.id)?.status).toBe('cancelled');
    expect(inbox.cancel('s1', sent.item.id)).toBeNull();
    expect(ends).toEqual([['s1', 'never mind', 'cancelled']]);
    const l = inbox.listen('s1', t, alive);
    vi.advanceTimersByTime(POLL);
    expect(await l.wait).toEqual({ kind: 'nothing' });
  });

  it('withdraws the waiting message and stops listening when the session ends', async () => {
    const { inbox, ends } = make();
    inbox.send('s1', 'too late');
    const l = inbox.listen('s2', t, alive);
    inbox.endSession('s1');
    expect(inbox.view('s1').items[0]?.status).toBe('cancelled');
    expect(ends[0]?.[2]).toBe('cancelled');
    inbox.endSession('s2');
    expect(await l.wait).toEqual({ kind: 'gone' });
  });

  it('keeps a short history and a bounded number of sessions', async () => {
    const { inbox } = make();
    for (let i = 0; i < INBOX_HISTORY + 3; i++) {
      inbox.send('s1', `m${i}`);
      await inbox.listen('s1', t, alive).wait;
    }
    expect(inbox.view('s1').items).toHaveLength(INBOX_HISTORY);
    for (let i = 0; i < MAX_SESSIONS + 5; i++) inbox.hangUp(`x${i}`);
    expect(inbox.view('s1').items).toHaveLength(0);
  });

  it('closeAll ends every waiting hook', async () => {
    const { inbox } = make();
    const ls = ['a', 'b'].map((s) => inbox.listen(s, t, alive));
    inbox.closeAll();
    const answers: Answer[] = await Promise.all(ls.map((l) => l.wait));
    expect(answers.every((a) => a.kind === 'gone')).toBe(true);
  });
});

describe('message text', () => {
  it('trims, keeps new lines and refuses empty, too long or control characters', () => {
    expect(cleanMessage('  hi\r\nthere\t! ')).toBe('hi\nthere\t!');
    expect(cleanMessage('   ')).toBeNull();
    expect(cleanMessage(42)).toBeNull();
    expect(cleanMessage('x'.repeat(MESSAGE_MAX))).toHaveLength(MESSAGE_MAX);
    expect(cleanMessage('x'.repeat(MESSAGE_MAX + 1))).toBeNull();
    expect(cleanMessage('red \u001b[31m text')).toBeNull();
    expect(cleanMessage('bell \u0007')).toBeNull();
    expect(cleanMessage('emoji ok 🎉')).toBe('emoji ok 🎉');
    // Emoji sequences and Persian need the zero-width joiners.
    expect(cleanMessage('family 👨\u200d👩\u200d👧')).not.toBeNull();
    expect(cleanMessage('می\u200cخواهم')).not.toBeNull();
    for (const hidden of ['\u202e', '\u200b', '\u2066', '\u2028', '\ufeff', '\u{e0041}'])
      expect(cleanMessage(`looks fine${hidden} but is not`)).toBeNull();
  });

  it('says where the message came from', () => {
    expect(wakeText('run the tests')).toMatch(
      /Claude Room page on this computer:\n\nrun the tests$/,
    );
  });
});
