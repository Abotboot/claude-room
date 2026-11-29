import type { RoomState } from '../../../src/shared/state';
import type { Director } from '../scene/Director';
import type { RoomDecor } from '../scene/RoomDecor';
import {
  ALL_ROOMS,
  resolveRoom,
  roomMembers,
  roomSummaries,
  roomView,
  type RoomView,
} from '../scene/rooms';
import { loadRoom, saveRoom } from './room-choice';
import { RoomPicker } from './rooms';
import type { Sidebar } from './sidebar';

/** Keeps the selected room and feeds the scene and sidebar a room-filtered view. */
export function createRooms(
  director: Director,
  sidebar: Sidebar,
  decor: RoomDecor,
  /** Kiosk and overlay have no room tabs, so they always show the whole office. */
  allOnly: boolean,
  onRoomState: (state: RoomState, room: string) => void,
) {
  const storage = (): Storage | null => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  };
  const saved = storage();
  let selected = saved && !allOnly ? loadRoom(saved) : ALL_ROOMS;
  let last: RoomState | null = null;
  let view: RoomView | undefined;
  const show = (state: RoomState): void => {
    last = state;
    const room = resolveRoom(state, selected);
    // A room that emptied falls back to All for good, so it doesn't jump back later.
    if (Object.keys(state.agents).length > 0) selected = room;
    if (view && view.room !== room) director.reset();
    view = roomView(state, room, view);
    director.sync(view.state, view.guests);
    if (room === ALL_ROOMS) decor.show(null, 0);
    else {
      const look = director.roomLook(room);
      decor.show(look.name, look.color);
    }
    sidebar.setState(state, view);
    picker.render(roomSummaries(state), room);
    onRoomState(roomMembers(view), room);
  };
  const picker = new RoomPicker((room) => {
    selected = room;
    const store = storage();
    if (store) saveRoom(store, room);
    if (last) show(last);
  });
  return { show };
}
