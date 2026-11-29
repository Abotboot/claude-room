import { Container } from 'pixi.js';
import { bubbleApproval, type PendingApproval } from '../../../src/shared/approvals';
import type { BubbleChoice } from './Bubble';
import { emptyConfig, resolveLook, type Look, type RoomConfig } from '../../../src/shared/config';
import { hatFor } from '../../../src/shared/models';
import type { Note } from '../../../src/shared/notes';
import type { Agent, RoomState } from '../../../src/shared/state';
import { liftToAvoid, sameBoxes, type BubbleBox } from './bubbleLayout';
import { Character } from './Character';
import { Handoffs } from './errands';
import { childrenOf } from './links';
import { LAYOUT, tileCenter, toTile, walkableGrid, type Point } from './layout';
import type { Office } from './Office';
import { FxDirector } from './FxDirector';
import { ShirtPicker } from './shirts';
import { findPath } from './pathfinding';
import type { PeopleSource, SpriteSet } from './sprites';
import { assignTargets, type Target } from './targets';
import { TeamLayer } from './TeamLayer';
import { screenMode } from './screen-mode';
import { DESTROY_DEEP } from './dispose';

/** Minimum time at a spot before a non-urgent move, so quick tool calls don't cause jitter. */
const DWELL_MS = 1_500;
/** How often idle breaks are re-planned between events. */
const REPLAN_MS = 5_000;
const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;

/** Keeps one Character per agent and moves them toward where the state says they belong. */
export class Director {
  private readonly chars = new Map<string, Character>();
  private readonly committed = new Map<string, Target>();
  private desired = new Map<string, Target>();
  private readonly grid = walkableGrid(LAYOUT);
  /** Juniors fetching their brief from the senior, and bringing the report back. */
  private readonly handoffs = new Handoffs(
    this.grid,
    (from, to) => {
      const tiles = findPath(this.grid, toTile(from), toTile(to));
      return [...(tiles ? tiles.map((t) => tileCenter(t)).slice(0, -1) : []), to];
    },
    LAYOUT.door,
  );
  private state: RoomState | null = null;
  /** Who sits at each desk, worked out once per state instead of every frame. */
  private deskOwners: ReadonlyMap<number, string> = new Map();
  private config: RoomConfig = emptyConfig();
  /** One shirt colour per project, shared with the activity log. */
  private readonly shirts = new ShirtPicker();
  /** A drawn world's people; null draws the painted Classic people. */
  private people: PeopleSource | null = null;
  private approvals: readonly PendingApproval[] = [];
  /** Only the approval the queue card shows in full gets bubble buttons. */
  private cardApproval: string | null = null;
  private onDecide: ((id: string, choice: BubbleChoice) => void) | null = null;
  private readonly actions = new Map<string, (c: BubbleChoice) => void>();
  /** Agents already in the office when the page opens appear in place instead of walking in. */
  private firstSync = true;
  private wander = true;
  private sinceReplan = 0;
  private energyVisible = true;
  private selected: string | null = null;
  /** Celebrations and couriers; add `fx.layer` to the scene above the actors. */
  readonly fx: FxDirector;
  private readonly team = new TeamLayer();
  private hovered: string | null = null;
  /** Last bubble layout: a still room reuses it instead of re-solving every frame. */
  private lastBoxes: readonly BubbleBox[] = [];
  private lastLifts: readonly number[] = [];

  constructor(
    private readonly actors: Container,
    private readonly bubbles: Container,
    private readonly office: Office,
    private readonly sprites: SpriteSet,
    private readonly onPick: (agentId: string) => void = () => undefined,
  ) {
    for (const front of office.deskFronts) actors.addChild(front);
    this.fx = new FxDirector(actors, sprites, this.grid);
    bubbles.addChildAt(this.team, 0);
  }

  /** Mark the selected character (null clears the mark). */
  select(agentId: string | null): void {
    this.selected = agentId;
    for (const [id, char] of this.chars) char.setSelected(id === agentId);
  }

  /**
   * Show a (possibly room-filtered) state. `guests` are agents from other rooms that
   * are only shown because they wait at the shared boss desk; they are drawn see-through.
   */
  sync(state: RoomState, guests: ReadonlySet<string> = new Set()): void {
    this.state = state;
    // The first agent listed at a desk owns it (as before: several can share a desk number).
    this.deskOwners = new Map(
      Object.values(state.agents)
        .reverse()
        .map((a) => [a.deskIndex, a.id]),
    );
    this.desired = assignTargets(state, LAYOUT, Date.now(), this.wander);
    const fresh = new Set<string>();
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
        this.dress(char);
        char.setEnergyVisible(this.energyVisible);
        const id = agent.id;
        char.on('pointertap', () => this.onPick(id));
        char.setSelected(id === this.selected);
        char.on('pointerover', () => (this.hovered = id));
        char.on('pointerout', () => {
          if (this.hovered === id) this.hovered = null;
        });
        this.chars.set(agent.id, char);
        if (!this.firstSync) fresh.add(agent.id);
        this.actors.addChild(char);
        this.bubbles.addChild(char.bubble);
      }
      char.setInfo(agent);
      char.setLook(this.lookFor(agent));
      char.setGhost(guests.has(agent.id));
    }
    this.applyApprovals();
    this.handoffs.sync(Object.values(state.agents), new Set(this.chars.keys()), fresh);
    for (const [id, char] of this.chars)
      if (!(id in state.agents) && !this.handoffs.busy(id)) char.fadeOut();
    this.fx.sync(
      Object.values(state.agents),
      this.firstSync,
      this.chars,
      (id) => this.desired.get(id)?.point,
    );
    this.firstSync = false;
  }

  /** Energy bars over every character on or off (the Meters toggle). */
  setEnergyVisible(on: boolean): void {
    this.energyVisible = on;
    for (const char of this.chars.values()) char.setEnergyVisible(on);
  }

  /** Drop every character at once (switching rooms); the next sync places them in place. */
  reset(): void {
    this.handoffs.clear();
    for (const char of this.chars.values()) {
      char.bubble.destroy(DESTROY_DEEP);
      char.destroy(DESTROY_DEEP);
    }
    this.chars.clear();
    // A courier on its way to an agent of the old room must not walk on into the new one.
    this.fx.clear();
    this.committed.clear();
    this.desired = new Map();
    this.firstSync = true;
  }

  /** The world's shirt colours (one per project unless the editor picks one): restyle everyone. */
  setShirts(shirts: readonly number[]): void {
    this.shirts.setShirts(shirts);
    this.setConfig(this.config);
  }

  /** The shirt colour a project wears by default (two projects share one only when none is free). */
  shirtFor(project: string): number {
    return this.shirts.shirtFor(project);
  }

  /** The world's people (null: the painted ones): everyone in the room is redrawn in place. */
  setPeople(people: PeopleSource | null): void {
    this.people = people;
    for (const char of this.chars.values()) this.dress(char);
  }

  private dress(char: Character): void {
    const s = this.sprites;
    const skin = this.people?.skinFor(char.agentId, char.helper) ?? null;
    if (skin) char.setSkin(skin.frames, skin.mask);
    else if (char.helper) char.setSkin(s.junior, null);
    else char.setSkin(s.agent, s.agentMask);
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

  /** A project's colour and display name (character editor settings win over defaults). */
  roomLook(project: string): { color: number; name: string } {
    const look = resolveLook(this.config, project, {
      shirt: this.shirts.shirtFor(project),
      hat: null,
    });
    return { color: look.shirt, name: look.name ?? project };
  }

  /** How a project's main worker looks, without the model hat (for portraits). */
  projectLook(project: string): Look {
    return resolveLook(this.config, project, { shirt: this.shirts.shirtFor(project), hat: null });
  }

  private lookFor(agent: Agent): Look {
    // The model hat is the default; the editor's hat override (incl. 'none') wins.
    return resolveLook(this.config, agent.project, {
      shirt: this.shirts.shirtFor(agent.project),
      hat: agent.parentId === null ? hatFor(agent.model) : null,
    });
  }

  /** Review / Deny in the ask bubble of the agent whose approval the queue card shows. */
  setApprovals(
    approvals: readonly PendingApproval[],
    cardApproval: string | null,
    onDecide: (id: string, choice: BubbleChoice) => void,
  ): void {
    this.approvals = approvals;
    this.cardApproval = cardApproval;
    this.onDecide = onDecide;
    for (const key of this.actions.keys()) {
      if (!approvals.some((a) => a.id === key)) this.actions.delete(key);
    }
    this.applyApprovals();
  }

  private applyApprovals(): void {
    const decide = this.onDecide;
    for (const [id, char] of this.chars) {
      const shown = decide ? bubbleApproval(this.approvals, id, this.cardApproval) : null;
      char.bubble.setAction(
        shown && decide ? this.actionFor(shown.id, decide) : null,
        shown?.preview,
      );
    }
  }

  /** Stable per approval id, so the bubble only redraws when the approval changes. */
  private actionFor(id: string, decide: (id: string, c: BubbleChoice) => void) {
    let action = this.actions.get(id);
    if (!action) {
      action = (c: BubbleChoice) => decide(id, c);
      this.actions.set(id, action);
    }
    return action;
  }

  /** An office party for everyone in the room (the secret code). */
  party(): void {
    this.fx.party(this.chars);
  }

  /** Idle breaks on or off (focus mode turns them off). */
  setWander(on: boolean): void {
    this.wander = on;
    if (this.state) this.desired = assignTargets(this.state, LAYOUT, Date.now(), on);
  }

  update(dtMs: number): void {
    // Idle breaks change with time, not only with events: re-plan every few seconds.
    this.sinceReplan += dtMs;
    if (this.state && this.sinceReplan >= REPLAN_MS) {
      this.sinceReplan = 0;
      this.desired = assignTargets(this.state, LAYOUT, Date.now(), this.wander);
    }
    this.fx.update(dtMs, (id) => this.desired.get(id)?.point);
    const at = (id: string) => this.chars.get(id)?.point;
    for (const [id, char] of this.chars) {
      if (this.handoffs.drive(id, char, at, dtMs)) this.committed.delete(id);
      else this.steer(id, char);
      if (!char.update(dtMs)) {
        char.bubble.destroy(DESTROY_DEEP);
        char.destroy(DESTROY_DEEP);
        this.chars.delete(id);
        this.committed.delete(id);
        if (this.hovered === id) this.hovered = null;
        continue;
      }
      const head = char.headPoint;
      char.bubble.placeAt(head.x, head.y, LAYOUT.width);
      char.bubble.alpha = char.alpha;
    }
    this.unstackBubbles();
    this.updateMonitors();
    this.team.update(dtMs);
    this.drawLinks();
  }

  /** Lift bubbles that would cover each other (e.g. agents side by side in the boss queue). */
  private unstackBubbles(): void {
    // Only standing agents: a walker's bubble passing another must not jump up and down.
    const chars = [...this.chars.values()];
    const still = chars.filter((c) => !c.walking && c.bubble.visible).map((c) => c.bubble);
    const boxes = still.map((b) => b.box());
    if (!sameBoxes(boxes, this.lastBoxes)) {
      this.lastBoxes = boxes;
      this.lastLifts = liftToAvoid(boxes);
    }
    const lifts = this.lastLifts;
    chars.forEach((c) => c.bubble.lift(0));
    still.forEach((b, i) => b.lift(lifts[i] ?? 0));
  }

  /** Someone walking, fading, an effect or a paper plane: the room needs smooth frames. */
  get moving(): boolean {
    if (this.fx.moving || this.team.planeCount > 0) return true;
    for (const char of this.chars.values()) if (char.moving) return true;
    return false;
  }

  /** Paper planes in the air right now (for the end-to-end tests). */
  get planesInFlight(): number {
    return this.team.planeCount;
  }

  /** A paper plane from sender to recipient, or to the door when the recipient isn't here. */
  sendNote(note: Note): void {
    const from = this.chars.get(note.fromId);
    if (!from) return;
    const to = note.toId ? this.chars.get(note.toId) : undefined;
    const door = { x: LAYOUT.door.x, y: LAYOUT.door.y - 40 };
    this.team.send(from.chestPoint, () => (to && !to.destroyed ? to.chestPoint : door));
  }

  private drawLinks(): void {
    const parent = this.hovered ? this.chars.get(this.hovered) : undefined;
    if (!parent || !this.state || !this.hovered) return this.team.drawLinks(null, []);
    const kids = childrenOf(this.state, this.hovered)
      .map((id) => this.chars.get(id)?.chestPoint)
      .filter((p): p is Point => p !== undefined);
    this.team.drawLinks(parent.chestPoint, kids);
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
      const owner = this.deskOwners.get(i);
      const char = owner ? this.chars.get(owner) : undefined;
      const atDesk = char && !char.walking && same(char.point, desk.chair);
      this.office.setMonitor(i, screenMode(!!owner, !!atDesk, char?.pose === 'sit-type'));
    });
  }
}
