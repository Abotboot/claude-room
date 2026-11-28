import type { Container } from 'pixi.js';
import type { Agent, AgentEffect } from '../../../src/shared/state';
import { newlyDone, type Todo } from '../../../src/shared/todos';
import { Celebrations } from './Celebrations';
import type { Character } from './Character';
import { Courier } from './Courier';
import { Flicker } from './Flicker';
import { dayKey, flickerOnArrival, pizzaDue } from './rare';
import { canDispatchCourier, courierStop, freshEffects, queueDelivery } from './fx';
import { LAYOUT, tileCenter, toTile, type Point } from './layout';
import { findPath } from './pathfinding';
import type { SpriteSet } from './sprites';

const CELEBRATE_MS = 1_800;
const PIZZA_KEY = 'claude-room.pizza-day';
const PARTY_DECOR_MS = 2 * 60_000;
const PIZZA_BOX_MS = 60 * 60_000;

function readPizzaDay(): string | null {
  try {
    return localStorage.getItem(PIZZA_KEY);
  } catch {
    return null;
  }
}
function writePizzaDay(day: string): void {
  try {
    localStorage.setItem(PIZZA_KEY, day);
  } catch {
    // Not remembered: at most one extra pizza.
  }
}
const ERROR_MS = 1_600;
/** Re-plan a courier's walk when the agent's spot moves at least this far. */
const REROUTE_PX = 30;

/**
 * Turns agent effects into on-screen moments: confetti, smoke, bell and thumbs-up pops, the push
 * rocket and MCP couriers. Can be switched off; then nothing new is shown.
 */
export class FxDirector {
  readonly layer = new Celebrations();
  private seen = new Map<string, number>();
  private readonly couriers = new Map<string, Courier>();
  /** Deliveries waiting until the agent's current courier has left. */
  private queued = new Map<string, string[]>();
  private todosOf = new Map<string, readonly Todo[]>();
  private enabled = true;
  /** Power flicker overlay; add it to the scene above the actors. */
  readonly flicker = new Flicker();
  /** Asks the office to put up an event's decorations (party, pizza box) for a while. */
  onDecor: (name: 'party' | 'pizza-box', ms: number) => void = () => {};
  private known = new Set<string>();
  private pizzaDay: string | null = readPizzaDay();

  constructor(
    private readonly actors: Container,
    private readonly sprites: SpriteSet,
    private readonly grid: boolean[][],
  ) {}

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) this.clear();
  }

  /** Remove everything on screen now (effects off, or the view switched to another room). */
  clear(): void {
    this.queued.clear();
    this.layer.clear();
    for (const c of this.couriers.values()) c.destroy({ children: true });
    this.couriers.clear();
  }

  /**
   * Call on every state sync with the current characters. `spotOf` gives where an agent is
   * heading, so a courier meets the agent there rather than where it last stood.
   */
  sync(
    agents: readonly Agent[],
    firstSync: boolean,
    chars: ReadonlyMap<string, Character>,
    spotOf: (agentId: string) => Point | undefined,
  ): void {
    const r = freshEffects(this.seen, agents, firstSync);
    this.seen = r.seen;
    const finished = this.finishedTasks(agents, firstSync);
    if (!this.enabled) return;
    for (const agentId of finished) {
      const char = chars.get(agentId);
      if (char) this.layer.confetti(char.headPoint);
    }
    for (const { agentId, effect } of r.fire) {
      const char = chars.get(agentId);
      if (effect.kind === 'party') this.party(chars);
      else if (char) this.show(agentId, effect, char, spotOf(agentId) ?? char.point);
    }
    this.rareMoments(agents, firstSync);
  }

  /** Agents that just moved a task into Done (a small confetti moment each). */
  private finishedTasks(agents: readonly Agent[], firstSync: boolean): string[] {
    const prev = this.todosOf;
    this.todosOf = new Map(agents.map((a) => [a.id, a.todos]));
    if (firstSync) return [];
    return agents.filter((a) => newlyDone(prev.get(a.id) ?? [], a.todos) > 0).map((a) => a.id);
  }

  /** `spotOf` lets couriers follow an agent that moved while they were walking in. */
  update(dtMs: number, spotOf: (agentId: string) => Point | undefined): void {
    this.layer.update(dtMs);
    this.flicker.update(dtMs);
    for (const [id, c] of this.couriers) {
      this.steer(c, spotOf(id));
      if (c.update(dtMs)) continue;
      c.destroy({ children: true });
      this.couriers.delete(id);
      // The next queued delivery for this agent comes now.
      const [next, ...rest] = this.queued.get(id) ?? [];
      if (rest.length > 0) this.queued.set(id, rest);
      else this.queued.delete(id);
      const spot = spotOf(id);
      if (next && spot && this.enabled) this.dispatch(id, next, spot);
    }
  }

  /** Office party (a merge, or the secret code): everyone celebrates under confetti. */
  party(chars: ReadonlyMap<string, Character>): void {
    if (!this.enabled) return;
    for (const char of chars.values()) {
      this.layer.confetti(char.headPoint);
      char.play('celebrate', CELEBRATE_MS);
    }
    this.onDecor('party', PARTY_DECOR_MS);
  }

  /** The power flicker on a rare arrival, and pizza night. */
  private rareMoments(agents: readonly Agent[], firstSync: boolean): void {
    const ids = new Set(agents.map((a) => a.id));
    const arrived = firstSync ? [] : agents.filter((a) => !this.known.has(a.id) && !a.parentId);
    this.known = ids;
    if (arrived.some((a) => flickerOnArrival(a.id))) this.flicker.start();
    const now = Date.now();
    if (!pizzaDue(agents, now, this.pizzaDay)) return;
    this.pizzaDay = dayKey(now);
    writePizzaDay(this.pizzaDay);
    const boss = LAYOUT.queue[0];
    if (boss) this.dispatch('pizza', 'pizza', boss);
    this.onDecor('pizza-box', PIZZA_BOX_MS);
  }

  private show(agentId: string, effect: AgentEffect, char: Character, spot: Point): void {
    const head = char.headPoint;
    switch (effect.kind) {
      case 'tests_pass':
        this.layer.confetti(head);
        char.play('celebrate', CELEBRATE_MS);
        return;
      case 'tests_fail':
        this.layer.smoke(head);
        char.play('error', ERROR_MS);
        return;
      case 'commit':
        this.layer.pop('bell', head);
        return;
      case 'build_ok':
        this.layer.pop('thumb', head);
        return;
      case 'push':
        this.layer.rocket();
        return;
      case 'courier': {
        const current = this.couriers.get(agentId);
        const label = effect.label ?? 'mcp';
        if (!current) return this.dispatch(agentId, label, spot);
        // Already on the way with this service: one more package. Otherwise, come again after.
        if (current.phase === 'in' && current.service === label) current.addPackage();
        else this.queued.set(agentId, queueDelivery(this.queued.get(agentId) ?? [], label));
        return;
      }
    }
  }

  private steer(c: Courier, agentSpot: Point | undefined): void {
    if (c.phase === 'out' && !c.homeBound) {
      c.goHome(this.walk(c.position, LAYOUT.door), LAYOUT.door);
      return;
    }
    if (c.phase !== 'in' || !agentSpot) return;
    const stop = courierStop(agentSpot, LAYOUT.width);
    if (Math.hypot(stop.x - c.goal.x, stop.y - c.goal.y) < REROUTE_PX) return;
    c.route(this.walk(c.position, stop), stop);
  }

  /** Grid walk from one point to another, ending exactly on `to`. */
  private walk(from: Point, to: Point): Point[] {
    const tiles = findPath(this.grid, toTile(from), toTile(to)) ?? [];
    return [...tiles.slice(0, -1).map((t) => tileCenter(t)), to];
  }

  private dispatch(agentId: string, label: string | null, target: Point): void {
    if (!canDispatchCourier(new Set(this.couriers.keys()), agentId)) return;
    const stop = courierStop(target, LAYOUT.width);
    const tiles = findPath(this.grid, toTile(LAYOUT.door), toTile(stop));
    if (!tiles) return;
    const path = [LAYOUT.door, ...tiles.slice(0, -1).map((t) => tileCenter(t)), stop];
    const courier = new Courier(agentId, this.sprites.courier, label, path);
    this.couriers.set(agentId, courier);
    this.actors.addChild(courier);
  }
}
