import { resumeCommand } from '../../../src/shared/resume';
import { createMessenger } from '../net/messenger';
import { LAYOUT } from '../scene/layout';
import { AchievementTracker } from '../ui/AchievementTracker';
import { CompactWindow } from '../ui/CompactWindow';
import { ConversationPanel } from '../ui/ConversationPanel';
import { GeneralSettings } from '../ui/GeneralSettings';
import { Toasts } from '../ui/Toasts';
import { WaitNotifier } from '../ui/bell';
import { scrollBehavior } from '../ui/motion';
import { deskOf, taskAgent, wallAgent } from '../ui/selection';
import { TasksPanel } from '../ui/tasks';
import { hidden, type Base } from './context';
import type { People } from './people';
import type { Side } from './side';

export interface Panels {
  readonly notifier: WaitNotifier;
  readonly compact: CompactWindow;
  readonly toasts: Toasts;
  readonly achievements: AchievementTracker | null;
  readonly tasks: TasksPanel;
  readonly talk: ConversationPanel | null;
  readonly talkFor: (id: string) => (() => void) | null;
}

/** Bell, mini window, toasts, achievements, tasks and the conversation panel. */
export function wirePanels(b: Base, people: People, side: Side): Panels {
  const { page, s, late } = b;
  const { view, phone, params } = page;
  const notifier = new WaitNotifier();
  const compact = new CompactWindow(
    document.getElementById('compact-toggle') as HTMLButtonElement,
    () => s.privacy || phone.forcePrivacy || view.kiosk,
    (id) => people.selection.set(id),
  );
  const toasts = new Toasts(document.getElementById('toasts') as HTMLElement, (id) =>
    people.selection.set(id),
  );
  new GeneralSettings();
  // Phones have no event history; achievements live on this computer's browser.
  const achievements = phone.phone ? null : new AchievementTracker((text) => toasts.note(text));
  const tasks = new TasksPanel();
  // An agent's conversation, live from its transcript: this computer only, never in privacy mode.
  const talk =
    view.overlay || view.kiosk || phone.phone || params.has('demo')
      ? null
      : new ConversationPanel(document.body, createMessenger(side.pageFetch, side.pageToken));
  const talkFor = (id: string): (() => void) | null => {
    if (!talk || hidden(b)) return null;
    return () => {
      const a = s.latest?.agents[id];
      if (a) talk.open(a.sessionId, a.name, a.parentId !== null);
    };
  };
  late.talkFor = talkFor;
  return { notifier, compact, toasts, achievements, tasks, talk, talkFor };
}

/** Only agents at a real desk get the Desk button; the desk is looked up again on click. */
function deskButton({ s, late }: Base, id: string): (() => void) | null {
  if (deskOf(s.roomState, id, LAYOUT.desks.length) === null) return null;
  return () => {
    const desk = deskOf(s.roomState, id, LAYOUT.desks.length);
    if (desk !== null) late.zoomDesk(desk);
  };
}

/** The tasks panel and whiteboard follow the selected agent in the room on screen. */
export function wireTasks(b: Base, people: People, side: Side, panels: Panels): () => void {
  const { page, st, s } = b;
  const { selection } = people;
  const showTasks = () => {
    if (!s.latest || !s.roomState) return;
    if (selection.id && !(selection.id in s.latest.agents)) selection.set(null);
    const owner = taskAgent(s.roomState, selection.id);
    const wall = wallAgent(s.roomState, selection.id);
    st.whiteboard.show(wall?.id ?? null, wall?.todos ?? []);
    const resume = owner && !hidden(b) ? resumeCommand(owner.cwd, owner.sessionId) : null;
    panels.tasks.render(
      owner,
      owner !== null && owner.id === selection.id,
      resume,
      owner ? panels.talkFor(owner.id) : null,
      owner && !page.view.overlay ? deskButton(b, owner.id) : null,
    );
  };
  // Clicking the wall whiteboard picks its owner and brings the Tasks panel into view.
  st.whiteboard.onOpen = (ownerId) => {
    selection.set(ownerId);
    const panel = document.getElementById('tasks');
    if (!panel || panel.hidden) return;
    panel.scrollIntoView({ behavior: scrollBehavior(), block: 'nearest' });
    panel.classList.remove('flash');
    void panel.offsetWidth; // restart the animation
    panel.classList.add('flash');
  };
  selection.subscribe((id) => {
    people.director.select(id);
    side.sidebar.setSelected(id);
    showTasks();
  });
  return showTasks;
}
