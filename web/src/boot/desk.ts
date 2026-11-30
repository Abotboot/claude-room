import { DeskView } from '../ui/DeskView';
import { deskCard } from '../ui/desk-card';
import { hidden, type Base } from './context';
import type { Panels } from './panels';
import type { People, Props } from './people';
import type { Shown } from './show';

/** Desk zoom: click a desk to glide in and see the whole workspace beside it. */
export function wireDesk(
  b: Base,
  people: People,
  { github }: Props,
  { talk, talkFor }: Panels,
  { viewLog }: Shown,
): void {
  const { page, st, s, late } = b;
  const deskView = new DeskView(
    page.stage,
    () => zoomDesk(null),
    (id) => people.pick(id),
    () => (talk && !hidden(b) ? (id) => talkFor(id)?.() : null),
  );
  function renderDesk(): void {
    if (s.focusDesk === null || !s.latest) return;
    // The room's own state: in a project room, desks are numbered within that room.
    const prFor = (cwd: string) => (hidden(b) ? null : (github?.prFor(cwd) ?? null));
    deskView.show(
      deskCard(
        s.roomState ?? s.latest,
        s.focusDesk,
        viewLog(s.shownLog),
        s.privacy,
        Date.now(),
        prFor,
      ),
    );
  }
  function zoomDesk(desk: number | null): void {
    s.focusDesk = desk;
    people.camera.focus = desk;
    document.body.classList.toggle('desk-zoom', desk !== null);
    // Bubbles are huge at desk zoom and the card says the same thing.
    st.bubbles.visible = desk === null;
    if (desk === null) deskView.hide();
    else {
      late.mounted?.items.close();
      renderDesk();
    }
  }
  late.renderDesk = renderDesk;
  late.zoomDesk = zoomDesk;
  st.office.onDesk = (desk) => zoomDesk(desk === s.focusDesk ? null : desk);
  st.office.onFloor = () => {
    if (s.focusDesk !== null) zoomDesk(null);
  };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && s.focusDesk !== null && !people.monitor.isOpen) zoomDesk(null);
  });
}
