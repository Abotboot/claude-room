/**
 * What the people in the room wear: the shirt colour of each project, the character editor's
 * settings, and (in a drawn world) the drawn frames, freed again as people leave.
 */
import { emptyConfig, resolveLook, type Look, type RoomConfig } from '../../../src/shared/config';
import { hatFor } from '../../../src/shared/models';
import type { Agent } from '../../../src/shared/state';
import type { Character } from './Character';
import { ShirtPicker } from './shirts';
import type { PeopleSource, SpriteSet } from './sprites';

export class Wardrobe {
  /** One shirt colour per project, shared with the activity log. */
  private readonly shirts = new ShirtPicker();
  /** A drawn world's people; null draws the painted Classic people. */
  private people: PeopleSource | null = null;
  config: RoomConfig = emptyConfig();

  constructor(private readonly sprites: SpriteSet) {}

  /** The world's shirt colours; `spread` in drawn worlds (see shirts.ts). */
  setShirts(shirts: readonly number[], spread: boolean): void {
    this.shirts.setShirts(shirts, spread);
  }

  /** The projects in the office now. True when someone's colour changed. */
  setProjects(projects: Iterable<string>): boolean {
    return this.shirts.setProjects(projects);
  }

  shirtFor(project: string): number {
    return this.shirts.shirtFor(project);
  }

  setPeople(people: PeopleSource | null): void {
    this.people = people;
  }

  /** The frames this character is drawn with. */
  dress(char: Character): void {
    const s = this.sprites;
    const skin = this.people?.skinFor(char.agentId, char.helper) ?? null;
    if (skin) char.setSkin(skin.frames, skin.mask);
    else if (char.helper) char.setSkin(s.junior, null);
    else char.setSkin(s.agent, s.agentMask);
  }

  /** Everyone not in `live` has left: their drawn frames may go. */
  keep(live: ReadonlySet<string>): void {
    this.people?.keep(live);
  }

  /** A project's look without the model hat (room sign, portraits). */
  projectLook(project: string): Look {
    return resolveLook(this.config, project, { shirt: this.shirtFor(project), hat: null });
  }

  lookFor(agent: Agent): Look {
    // The model hat is the default; the editor's hat override (incl. 'none') wins.
    return resolveLook(this.config, agent.project, {
      shirt: this.shirtFor(agent.project),
      hat: agent.parentId === null ? hatFor(agent.model) : null,
    });
  }
}
