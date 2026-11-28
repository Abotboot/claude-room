import { ALL_ROOMS, type RoomSummary } from '../scene/rooms';

const KEY = 'claude-room.room';
const MAX_LEN = 200;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** The room this viewer picked last time (a per-browser convenience; All when unknown). */
export function loadRoom(store: Store): string {
  try {
    const v = store.getItem(KEY);
    return v && v.length <= MAX_LEN ? v : ALL_ROOMS;
  } catch {
    return ALL_ROOMS;
  }
}

export function saveRoom(store: Store, room: string): void {
  try {
    store.setItem(KEY, room);
  } catch {
    // Remembering the room is optional.
  }
}

/** Room tabs and the overview only earn their space with two or more projects. */
export const showRooms = (rooms: readonly RoomSummary[]): boolean =>
  rooms.filter((r) => r.id !== ALL_ROOMS).length >= 2;

export const tabText = (r: RoomSummary): string => `${r.label} · ${r.count}`;
