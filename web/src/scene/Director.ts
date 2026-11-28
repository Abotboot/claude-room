import { Container } from 'pixi.js';
import { emptyConfig, resolveLook, type Look, type RoomConfig } from '../../../src/shared/config';
import type { Agent, RoomState } from '../../../src/shared/state';
import { Character } from './Character';
import { LAYOUT, tileCenter, toTile, walkableGrid, type Point } from './layout';
import type { Office } from './Office';
import { SHIRTS, pickBy } from './palette';
import { findPath } from './pathfinding';
import type { SpriteSet } from './sprites';
import { assignTargets, type Target } from './targets';

/** Minimum time at a spot before a non-urgent move, so quick tool calls don't cause jitter. */
const DWELL_MS = 1_500;
const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;

/** Keeps one Character per agent and moves them toward where the state says they belong. */
export class Director {
  private readonly chars = new Map<string, Character>();
  private readonly committed = new Map<string, Target>();
  private desired = new Map<string, Target>();
  private readonly grid = walkableGrid(LAYOUT);
  private state: RoomState | null = null;
  private config: RoomConfig = emptyConfig();
  /** Agents already in the office when the page opens appear in place instead of walking in. */
  private firstSync = true;

  constructor(
    private readonly actors: Container,
    private readonly bubbles: Container,
    private readonly office: Office,
    private readonly sprites: SpriteSet,
  ) {
    for (const front of office.deskFronts) actors.addChild(front);
  }

  sync(state: RoomState): void {
    this.state = state;
    this.desired = assignTargets(state, LAYOUT);
    for (const agent of Object.values(state.agents)) {
      let char = this.chars.get(agent.id);
      if (!char) {
        const target = this.firstSync ? this.desired.get(agent.id) : undefined;
        char = new Character(
          agent,
          target?.point ?? LAYOUT.door,
          this.sprites,
          this.lookFor(agent),
        );
        if (target) {
          this.committed.set(agent.id, target);
          char.pose = target.pose;
          char.seated = target.seated;
        }
        this.chars.set(agent.id, char);
        this.actors.addChild(char);
        this.bubbles.addChild(char.bubble);
      }
      char.setInfo(agent);
    }
    for (const [id, char] of this.chars) if (!(id in state.agents)) char.fadeOut();
    this.firstSync = false;
  }

  /** Character editor settings changed: restyle everyone in place. */
  setConfig(config: RoomConfig): void {
    this.config = config;
    const agents = this.state?.agents ?? {};
    for (const [id, char] of this.chars) {
      const agent = agents[id];
      if (agent) char.setLook(this.lookFor(agent));
    }
  }

  private lookFor(agent: Agent): Look {
    // No model hat yet: the editor's hat override is the only source of hats for now.
    return resolveLook(this.config, agent.project, {
      shirt: pickBy(SHIRTS, agent.project),
      hat: null,
    });
  }

  update(dtMs: number): void {
    for (const [id, char] of this.chars) {
      this.steer(id, char);
      if (!char.update(dtMs)) {
        char.bubble.destroy({ children: true });
        char.destroy({ children: true });
        this.chars.delete(id);
        this.committed.delete(id);
        continue;
      }
      const head = char.headPoint;
      char.bubble.placeAt(head.x, head.y, LAYOUT.width);
      char.bubble.alpha = char.alpha;
    }
    this.updateMonitors();
  }

  /** Read-only view of every character, used by the end-to-end tests (`?test`). */
  snapshot(): Array<{
    id: string;
    x: number;
    y: number;
    walking: boolean;
    pose: string;
    seated: boolean;
  }> {
    return [...this.chars.values()].map((c) => ({
      id: c.agentId,
      x: Math.round(c.x),
      y: Math.round(c.y),
      walking: c.walking,
      pose: c.pose,
      seated: c.seated,
    }));
  }

  private steer(id: string, char: Character): void {
    const want = this.desired.get(id);
    if (!want) return;
    const current = this.committed.get(id);
    if (current && same(current.point, want.point)) {
      if (!char.walking) {
        char.pose = want.pose;
        char.seated = want.seated;
      }
      this.committed.set(id, want);
      return;
    }
    const canSwitch =
      !current || want.urgent || current.urgent || char.walking || char.dwellMs > DWELL_MS;
    if (!canSwitch) return;
    this.committed.set(id, want);
    char.pose = want.pose;
    char.seated = want.seated;
    const tiles = findPath(this.grid, toTile(char.point), toTile(want.point));
    const path = tiles ? tiles.map((t) => tileCenter(t)) : [];
    // Finish exactly on the spot rather than on the cell center.
    char.walk([...path.slice(0, -1), want.point]);
  }

  private updateMonitors(): void {
    LAYOUT.desks.forEach((desk, i) => {
      const owner = this.state && Object.values(this.state.agents).find((a) => a.deskIndex === i);
      const char = owner ? this.chars.get(owner.id) : undefined;
      const atDesk = char && !char.walking && same(char.point, desk.chair);
      this.office.setMonitor(
        i,
        !owner ? 'off' : atDesk && char.pose === 'sit-type' ? 'code' : 'idle',
      );
    });
  }
}
