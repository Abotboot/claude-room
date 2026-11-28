import { Container } from 'pixi.js';
import type { RoomState } from '../../../src/shared/state';
import { Character } from './Character';
import { LAYOUT, walkableGrid, type Tile } from './layout';
import type { Office } from './Office';
import { findPath } from './pathfinding';
import { assignTargets, type Target } from './targets';

/** Minimum time at a spot before a non-urgent move, so quick tool calls don't cause jitter. */
const DWELL_MS = 2_500;
const same = (a: Tile, b: Tile) => a.x === b.x && a.y === b.y;

/** Keeps one Character per agent and moves them toward where the state says they belong. */
export class Director {
  private readonly chars = new Map<string, Character>();
  private readonly committed = new Map<string, Target>();
  private desired = new Map<string, Target>();
  private readonly grid = walkableGrid(LAYOUT);
  private state: RoomState | null = null;

  constructor(
    private readonly stage: Container,
    private readonly office: Office,
  ) {}

  sync(state: RoomState): void {
    this.state = state;
    this.desired = assignTargets(state, LAYOUT);
    for (const agent of Object.values(state.agents)) {
      let char = this.chars.get(agent.id);
      if (!char) {
        char = new Character(agent, LAYOUT.door, LAYOUT.tile);
        this.chars.set(agent.id, char);
        this.stage.addChild(char);
      }
      char.setInfo(agent);
    }
    for (const [id, char] of this.chars) if (!(id in state.agents)) char.fadeOut();
  }

  update(dtMs: number): void {
    for (const [id, char] of this.chars) {
      this.steer(id, char);
      if (!char.update(dtMs)) {
        char.destroy({ children: true });
        this.chars.delete(id);
        this.committed.delete(id);
      }
    }
    this.updateMonitors();
  }

  private steer(id: string, char: Character): void {
    const want = this.desired.get(id);
    if (!want) return;
    const current = this.committed.get(id);
    if (current && same(current.tile, want.tile)) {
      if (!char.walking) char.pose = want.pose;
      this.committed.set(id, want);
      return;
    }
    const canSwitch =
      !current || want.urgent || current.urgent || char.walking || char.dwellMs > DWELL_MS;
    if (!canSwitch) return;
    this.committed.set(id, want);
    char.pose = want.pose;
    const path = findPath(this.grid, char.tile, want.tile) ?? [want.tile];
    char.walk(path);
  }

  private updateMonitors(): void {
    LAYOUT.desks.forEach((desk, i) => {
      const owner = this.state && Object.values(this.state.agents).find((a) => a.deskIndex === i);
      const char = owner ? this.chars.get(owner.id) : undefined;
      const seated = char && !char.walking && same(char.tile, desk.seat);
      this.office.setMonitor(
        i,
        !owner ? 'off' : seated && char.pose === 'sit-type' ? 'code' : 'idle',
      );
    });
  }
}
