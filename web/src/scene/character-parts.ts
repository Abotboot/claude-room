/**
 * Pieces of a Character that need none of its state: the pixel text it shows, which still
 * animation a pose plays, and the energy bar. Kept apart so Character.ts stays small.
 */
import { Text, type Graphics } from 'pixi.js';
import type { Agent, AgentStatus } from '../../../src/shared/state';
import type { BubbleStyle } from './Bubble';
import { ENERGY_BAR, barFill, energyColor, tiredAnim } from './energy';
import { C } from './palette';
import type { AnimName } from './sprites';
import type { Pose } from './targets';

const ASK_TAP_MS = 30_000;
const ASK_SLEEP_MS = 120_000;
const REST_SLEEP_MS = 45_000;
/** An idle teammate looks around on the sofa for a moment before dozing off. */
const NAP_DOZE_MS = 6_000;

const STILL_ANIM: Record<Pose, AnimName> = {
  'sit-type': 'sit_typing',
  'sit-think': 'sit_typing',
  'sit-idle': 'sit_typing',
  read: 'reading',
  terminal: 'at_terminal',
  browse: 'look_window',
  plan: 'look_window',
  ask: 'asking',
  rest: 'idle',
  nap: 'sleeping',
  coffee: 'coffee',
  error: 'error',
  leave: 'idle',
  handoff: 'idle',
};

/** Small pixel text with a dark outline (name tag, energy tip, "stuck?"). */
export function tagText(text: string, fill: number = C.cream): Text {
  return new Text({
    text,
    resolution: 3,
    style: {
      fontFamily: "'Pixelify Sans', monospace",
      fontSize: 11,
      fill,
      stroke: { color: C.ink, width: 3 },
    },
  });
}

/** Walking (or carrying a document) toward the next point. */
export function walkAnim(dx: number, dy: number, carrying: boolean): AnimName {
  const kind = carrying ? 'carry' : 'walk';
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? `${kind}_right` : `${kind}_left`;
  return dy > 0 ? `${kind}_down` : `${kind}_up`;
}

export interface StillState {
  readonly agent: Agent;
  readonly pose: Pose;
  readonly seated: boolean;
  readonly energyLeft: number | null;
  /** The character's own clock (ms). */
  readonly t: number;
  readonly now: number;
}

/** What someone standing or sitting still plays: tired, waiting, dozing, or the pose's own. */
export function stillAnim(s: StillState): AnimName {
  const tired = tiredAnim(s.energyLeft, s.pose, s.seated, s.t);
  if (tired) return tired;
  const { agent, pose, now } = s;
  if (pose === 'ask') {
    const waited = now - (agent.waitingSince ?? now);
    return waited > ASK_SLEEP_MS ? 'sleeping' : waited > ASK_TAP_MS ? 'foot_tap' : 'asking';
  }
  if (pose === 'rest' && now - agent.updatedAt > REST_SLEEP_MS) return 'sleeping';
  if (pose === 'nap' && now - agent.updatedAt < NAP_DOZE_MS) return 'idle';
  if (pose === 'leave') return 'walk_up';
  return STILL_ANIM[pose];
}

/** The energy bar (origin: bottom-centre of its frame); hidden without a reading. */
export function drawEnergyBar(g: Graphics, left: number | null, shown: boolean): void {
  g.clear();
  g.visible = shown && left !== null;
  if (!g.visible || left === null) return;
  const { w, h, pad, frame } = ENERGY_BAR;
  g.rect(-w / 2 - pad, -h - pad * 2, w + pad * 2, h + pad * 2).fill(frame);
  const fill = barFill(left);
  if (fill > 0) g.rect(-w / 2, -h - pad, fill, h).fill(energyColor(left));
}

/** The bubble's look for a status: asking, error and done stand out. */
export function bubbleStyle(status: AgentStatus): BubbleStyle {
  if (status === 'asking') return 'ask';
  if (status === 'error' || status === 'done') return status;
  return 'normal';
}
