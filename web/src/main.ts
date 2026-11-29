import { Application, Container } from 'pixi.js';
// Pixi's no-eval build: the page's content security policy forbids eval and new Function.
import 'pixi.js/unsafe-eval';
import { SoundBoard } from './audio/SoundBoard';
import type { PendingApproval } from '../../src/shared/approvals';
import type { RoomConfig } from '../../src/shared/config';
import type { LogEntry } from '../../src/shared/log';
import { privateLog, privateState } from '../../src/shared/privacy';
import type { RoomState } from '../../src/shared/state';
import { MonitorModal } from './monitor/MonitorModal';
import { createApprover } from './net/approver';
import { createMessenger } from './net/messenger';
import { createPageToken } from './net/page-token';
import { putConfig } from './net/config';
import { connectLive, type FeedHandlers } from './net/socket';
import { Director } from './scene/Director';
import { FramePacer } from './scene/FramePacer';
import { Office } from './scene/Office';
import { Whiteboard } from './scene/Whiteboard';
import { C } from './scene/palette';
import {
  ALL_ROOMS,
  resolveRoom,
  roomMembers,
  roomSummaries,
  roomView,
  type RoomView,
} from './scene/rooms';
import { loadSprites } from './scene/sprites';
import { ReplayMode } from './replay/ReplayMode';
import { CanvasRecorder } from './stats/Recorder';
import { StatsPanel } from './stats/StatsPanel';
import { WaitNotifier } from './ui/bell';
import { CostToday } from './ui/costToday';
import { applyViewMode } from './ui/kiosk';
import { bindMetersToggle } from './ui/meters';
import { bindFxToggle } from './ui/fxToggle';
import { phoneView } from './ui/phone';
import { bindPrivacyToggle } from './ui/privacy';
import { Toasts } from './ui/Toasts';
import { anonymizeLog, anonymizeState } from '../../src/shared/anonymize';
import { resumeCommand } from '../../src/shared/resume';
import { RoomDecor } from './scene/RoomDecor';
import { Rain } from './scene/Rain';
import { Visitors } from './scene/Visitors';
import { NewspaperProp } from './scene/NewspaperProp';
import { NewspaperDialog } from './ui/NewspaperDialog';
import { LAYOUT, walkableGrid } from './scene/layout';
import { konamiStep } from './scene/rare';
import { cameraFor, deskRect, stepCamera, type Camera } from './scene/camera';
import { countNodes } from './scene/scene-size';
import { collectStaleTextKeys } from './scene/text-gc';
import { deskCard } from './ui/desk-card';
import { DeskView } from './ui/DeskView';
import { CompactWindow } from './ui/CompactWindow';
import { GeneralSettings } from './ui/GeneralSettings';
import { OfficeSettings } from './ui/OfficeSettings';
import { HOLIDAYS, clutterFor } from './scene/office-look';
import { AchievementTracker } from './ui/AchievementTracker';
import { emptyProgress } from '../../src/shared/achievements';
import { loadRoom, saveRoom } from './ui/room-choice';
import { RoomPicker } from './ui/rooms';
import { SettingsPanel } from './ui/settings';
import { Sidebar } from './ui/sidebar';
import { Selection, taskAgent, wallAgent } from './ui/selection';
import { bindSoundControls } from './ui/soundControls';
import { TasksPanel } from './ui/tasks';
import { ConversationPanel } from './ui/ConversationPanel';
import { EmployeePortrait } from './scene/EmployeePortrait';
import { bindThemeButtons, loadChoice, resolveTheme } from './ui/theme';
import { applySavedPageTheme, bindLookSettings } from './look/PageLook';
import { MoodFilter } from './look/mood-filter';
import { mountItems, windowView, type MountedItems } from './ui/mountItems';
import { formatUsd } from '../../src/shared/pricing';
import type { Theme } from './scene/office-look';
import { parseViewMode } from './ui/viewMode';
import {
  loadFocus,
  loadHideNames,
  loadStuckAlerts,
  saveFocus,
  saveHideNames,
  saveStuckAlerts,
} from './ui/local-prefs';
import { mountGithub } from './ui/mountGithub';
import { prefersReducedMotion, scrollBehavior } from './ui/motion';

const LOG_KEEP = 200;

async function boot(): Promise<void> {
  const host = document.getElementById('canvas') as HTMLElement;
  applySavedPageTheme();
  const params = new URLSearchParams(location.search);
  const view = parseViewMode(location.search);
  applyViewMode(view);
  const phone = phoneView(location.hostname, location.search);
  document.body.classList.toggle('phone', phone.phone);
  const app = new Application();
  const [sprites] = await Promise.all([
    // Only the time of day the page opens on is loaded now; the others when first shown.
    loadSprites(resolveTheme(loadChoice(), false)),
    document.fonts.load("14px 'Pixelify Sans'").catch(() => []),
    app.init({
      background: C.bg,
      backgroundAlpha: view.overlay ? 0 : 1,
      resizeTo: host,
      antialias: false,
      roundPixels: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
    }),
  ]);
  host.appendChild(app.canvas);
  collectStaleTextKeys(app.renderer);

  const world = new Container();
  const office = new Office(sprites);
  const whiteboard = new Whiteboard();
  const actors = new Container();
  actors.sortableChildren = true;
  const bubbles = new Container();
  // The stream overlay shows only characters and bubbles, so the whiteboard stays out of it.
  const decor = new RoomDecor();
  const rain = new Rain(params.has('rain'));
  const visitors = new Visitors(
    actors,
    sprites.visitors,
    walkableGrid(LAYOUT),
    params.has('visitors'),
  );
  // The scene (room and people) takes the colour mood as one filter; bubbles stay true colour.
  const scene = new Container();
  scene.addChild(
    office,
    ...(view.overlay ? [] : [visitors.outside, rain, decor, whiteboard]),
    actors,
  );
  world.addChild(scene, bubbles);
  app.stage.addChild(world);
  const mood = new MoodFilter(scene);

  // The weekly newspaper on the boss desk (not on phones, which have no history, or the overlay).
  let openPaper: (weeksBack: number) => void = () => {};
  let paperOpen = () => false;
  if (!view.overlay && !phone.phone) {
    const paper = new NewspaperDialog(
      () => prop.setUnread(false),
      () => privacy || phone.forcePrivacy || view.kiosk,
    );
    const prop = new NewspaperProp(() => void paper.open());
    prop.setUnread(paper.unread());
    openPaper = (weeksBack) => void paper.open(weeksBack);
    paperOpen = () => paper.isOpen;
    scene.addChildAt(prop, scene.getChildIndex(actors));
    setInterval(() => prop.setUnread(paper.unread()), 60 * 60_000);
  }

  // GitHub in the office: the rack and mail tray (never in the stream overlay).
  const github = view.overlay ? null : mountGithub(scene, actors);

  // Camera: fits the whole office, or glides into one desk (click a desk to zoom in).
  const NARROW = 900;
  const DESK_CARD_W = 380;
  let focusDesk: number | null = null;
  // Worked out only when the window size or the zoomed desk changes.
  let cachedTarget: { key: string; cam: Camera } | null = null;
  const cameraTarget = (): Camera => {
    const key = `${app.screen.width}x${app.screen.height}:${focusDesk}`;
    if (cachedTarget?.key === key) return cachedTarget.cam;
    const cam = computeTarget();
    cachedTarget = { key, cam };
    return cam;
  };
  const computeTarget = (): Camera => {
    const narrow = app.screen.width < NARROW;
    const view = {
      w: app.screen.width,
      h: narrow && focusDesk !== null ? app.screen.height * 0.5 : app.screen.height,
    };
    return cameraFor(
      view,
      focusDesk === null ? null : deskRect(focusDesk),
      narrow ? 0 : DESK_CARD_W,
    );
  };
  let camera = cameraTarget();
  const applyCamera = (c: Camera) => {
    world.scale.set(c.scale);
    world.position.set(Math.round(c.x), Math.round(c.y));
  };
  app.renderer.on('resize', () => {
    camera = cameraTarget();
    applyCamera(camera);
  });
  applyCamera(camera);

  // Clicking a character selects it (tasks panel, whiteboard) and opens the monitor zoom
  // with its real code. The monitor reads the state on screen (privacy-filtered, or the
  // replayed moment), and checks privacy again as a second guard.
  let privacy = false;
  let latest: RoomState | null = null;
  // The tasks panel and whiteboard follow the room on screen (no guests from other rooms).
  let roomState: RoomState | null = null;
  // The talkFor closure is defined further down; it only runs on a click.
  const monitor = new MonitorModal(
    () => privacy,
    (agent) => talkFor(agent.id),
  );
  const selection = new Selection();
  const select = (id: string) => selection.toggle(id);
  const pick = (id: string) => {
    selection.set(id);
    const agent = latest?.agents[id];
    if (agent) monitor.open(agent);
  };
  const director = new Director(actors, bubbles, office, sprites, pick);
  world.addChildAt(director.fx.layer, world.getChildIndex(bubbles));
  // The OBS overlay is transparent: a dark flicker box would show on stream.
  if (!view.overlay) world.addChildAt(director.fx.flicker, world.getChildIndex(bubbles));
  // Focus mode: no effects, rare moments, idle breaks or rain (the Effects choice is kept).
  let fxOn = true;
  // `?focus` turns the extras off for this page only (tests, demos), without saving it.
  let focus = params.has('focus') || loadFocus();
  // Replay shows the past: idle breaks, desk clutter and rare moments follow the real clock,
  // so they pause while replaying.
  let inReplay = false;
  const applyExtras = () => {
    director.fx.setEnabled(fxOn && !focus);
    director.setWander(!focus && !inReplay);
    director.fx.setLive(!inReplay);
    rain.setEnabled(!focus);
    visitors.setEnabled(!focus);
    const sw = document.getElementById('settings-focus');
    sw?.setAttribute('aria-pressed', String(focus));
    if (sw) sw.textContent = focus ? 'On' : 'Off';
  };
  bindFxToggle((on) => {
    fxOn = on;
    applyExtras();
  });
  document.getElementById('settings-focus')?.addEventListener('click', () => {
    focus = !focus;
    saveFocus(focus);
    applyExtras();
  });
  // The secret: ↑ ↑ ↓ ↓ ← → ← → B A throws an office party.
  let konami = 0;
  document.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    const r = konamiStep(konami, e.key);
    konami = r.pos;
    if (r.done) director.party();
  });
  office.setBackdrop(!view.overlay);
  // Phones are read-only: they never get an approver (the server refuses them anyway).
  const pageFetch = (url: string, init?: RequestInit) => fetch(url, init);
  // One page token for both: Allow / Deny clicks and messages to agents (this computer only).
  const pageToken = createPageToken(pageFetch);
  const approver = phone.phone ? null : createApprover(pageFetch, pageToken);
  const sidebar = new Sidebar(select, (target, decision) =>
    approver ? approver.decide(target, decision) : Promise.resolve('error'),
  );
  let approvals: readonly PendingApproval[] = [];
  let cardApproval: string | null = null;
  // Set once privacy and replay exist below; until then nothing is hidden.
  let approvalsHidden = () => false;
  // The bubble never allows: Review brings the boss to the full request on the card.
  const onBubble = (id: string, choice: 'review' | 'deny') =>
    choice === 'review' ? sidebar.review() : void sidebar.decide('deny', id);
  /**
   * Allow / Deny only on the live office with full detail: never on a phone, in privacy mode
   * (the detail is hidden) or during replay (the scene is not the present).
   */
  const refreshApprovals = () => {
    const visible = approver && !approvalsHidden() ? approvals : [];
    sidebar.setApprovals(visible);
    director.setApprovals(visible, cardApproval, onBubble);
    mounted?.items.refresh();
  };
  sidebar.onCardChange((id) => {
    cardApproval = id;
    director.setApprovals(approver && !approvalsHidden() ? approvals : [], cardApproval, onBubble);
  });
  const notifier = new WaitNotifier();
  const compact = new CompactWindow(
    document.getElementById('compact-toggle') as HTMLButtonElement,
    () => privacy || phone.forcePrivacy || view.kiosk,
    (id) => selection.set(id),
  );
  const toasts = new Toasts(document.getElementById('toasts') as HTMLElement, (id) =>
    selection.set(id),
  );
  const general = new GeneralSettings((text) => toasts.note(text));
  // Phones have no event history; achievements live on this computer's browser.
  const achievements = phone.phone ? null : new AchievementTracker((text) => toasts.note(text));
  const tasks = new TasksPanel();
  // An agent's conversation, live from its transcript: this computer only, never in privacy mode.
  const talk =
    view.overlay || view.kiosk || phone.phone || params.has('demo')
      ? null
      : new ConversationPanel(document.body, createMessenger(pageFetch, pageToken));
  const talkFor = (id: string): (() => void) | null => {
    if (!talk || privacy || phone.forcePrivacy) return null;
    return () => {
      const a = latest?.agents[id];
      if (a) talk.open(a.sessionId, a.name, a.parentId !== null);
    };
  };
  const showTasks = () => {
    if (!latest || !roomState) return;
    if (selection.id && !(selection.id in latest.agents)) selection.set(null);
    const owner = taskAgent(roomState, selection.id);
    const wall = wallAgent(roomState, selection.id);
    whiteboard.show(wall?.id ?? null, wall?.todos ?? []);
    const resume =
      owner && !privacy && !phone.forcePrivacy ? resumeCommand(owner.cwd, owner.sessionId) : null;
    tasks.render(
      owner,
      owner !== null && owner.id === selection.id,
      resume,
      owner ? talkFor(owner.id) : null,
      owner && !view.overlay ? () => zoomDesk(owner.deskIndex) : null,
    );
  };
  // Clicking the wall whiteboard picks its owner and brings the Tasks panel into view.
  whiteboard.onOpen = (ownerId) => {
    selection.set(ownerId);
    const panel = document.getElementById('tasks');
    if (!panel || panel.hidden) return;
    panel.scrollIntoView({ behavior: scrollBehavior(), block: 'nearest' });
    panel.classList.remove('flash');
    void panel.offsetWidth; // restart the animation
    panel.classList.add('flash');
  };
  selection.subscribe((id) => {
    director.select(id);
    sidebar.setSelected(id);
    showTasks();
  });
  let sceneLayers: readonly string[] = [];
  let mounted: MountedItems | null = null;
  const officeLook = new OfficeSettings((theme, layers) => {
    sceneLayers = layers;
    mounted?.setLayers(layers);
    void office.setScene(theme, layers);
  }, sprites.firstTheme);
  const holidayParam = params.get('holiday');
  officeLook.forcedHoliday = HOLIDAYS.find((h) => h === holidayParam) ?? null;
  achievements?.onChange((p) => officeLook.setProgress(p));
  director.fx.onDecor = (name, ms) => {
    officeLook.showEvent(name, ms);
    // A merge party brings a client over to shake hands at the boss desk.
    if (name === 'party') visitors.call('client', ms);
  };
  // Employee of the month: the busiest project of the last 30 days, framed on the wall.
  const portrait = view.overlay || phone.phone ? null : new EmployeePortrait(sprites);
  let employee: string | null = null;
  const showEmployee = () => portrait?.setLook(employee ? director.projectLook(employee) : null);
  if (portrait) {
    scene.addChildAt(portrait, scene.getChildIndex(actors));
    officeLook.onFrame = (framed) => portrait.setFramed(framed);
    const pickEmployee = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch('/api/employee');
        const body: unknown = res.ok ? await res.json() : null;
        const project = (body as { project?: unknown } | null)?.project;
        employee = typeof project === 'string' ? project : null;
      } catch {
        employee = null; // history is off: the frame stays empty
      }
      showEmployee();
    };
    window.setTimeout(() => void pickEmployee(), 5_000);
    window.setInterval(() => void pickEmployee(), 6 * 60 * 60_000);
  }
  let shownTheme: Theme = sprites.firstTheme;
  const setOfficeEmpty = bindThemeButtons((theme) => {
    shownTheme = theme;
    officeLook.setTheme(theme);
    visitors.setTheme(theme);
    portrait?.setTheme(theme);
  });
  bindMetersToggle((on) => director.setEnergyVisible(on));
  bindLookSettings((m) => mood.set(m));
  let shownRoom: string | null = null;
  const rooms = createRooms(director, sidebar, decor, view.kiosk || view.overlay, (s, room) => {
    roomState = s;
    // Desk numbers are the room's own: a zoomed desk means a different desk in another room.
    if (shownRoom !== null && room !== shownRoom && focusDesk !== null) zoomDesk(null);
    shownRoom = room;
    // Desk numbers here are the room's own, so clutter lands on the right desks.
    officeLook.setClutter(
      inReplay ? [] : clutterFor(Object.values(s.agents), Date.now(), officeLook.currentClutter),
    );
    showTasks();
  });
  const costToday = new CostToday();
  window.addEventListener('pagehide', () => costToday.flush());
  let costTodayUsd: number | null = null;
  const statsPanel = new StatsPanel(
    document.getElementById('stats-toggle') as HTMLElement,
    () => costTodayUsd,
    () => achievements?.progress ?? emptyProgress(),
    () => privacy || phone.forcePrivacy,
  );

  // Privacy mode is a view over the same data: keep the raw feed, render a redacted copy.
  // Replay owns the scene while active; the live feed is remembered and restored on exit.
  let liveState: RoomState | null = null;
  let liveLog: readonly LogEntry[] = [];
  let shownState: RoomState | null = null;
  let shownLog: readonly LogEntry[] = [];
  // "Hide project names" (in settings) goes one step further than privacy mode.
  let hideNames = loadHideNames();
  const named = () => (privacy || phone.forcePrivacy) && hideNames;
  /** What may be shown of a live state: privacy-filtered, and with names hidden if asked. */
  const forShow = (s: RoomState): RoomState => {
    const v = privacy ? privateState(s) : s;
    return named() ? anonymizeState(v) : v;
  };
  const viewLog = (entries: readonly LogEntry[]) => {
    const v = privacy ? privateLog(entries) : entries;
    return named() ? anonymizeLog(v) : v;
  };
  const showState = (s: RoomState | null) => {
    shownState = s;
    if (!s) return;
    const v = forShow(s);
    latest = v;
    setOfficeEmpty(Object.keys(v.agents).length === 0);
    rooms.show(v);
    renderDesk();
    mounted?.items.refresh();
  };
  const showLog = (entries: readonly LogEntry[]) => {
    shownLog = entries;
    sidebar.setLog(viewLog(entries));
    renderDesk();
  };

  // Desk zoom: click a desk to glide in and see the whole workspace beside it.
  const deskView = new DeskView(
    host.closest('.stage') ?? document.body,
    () => zoomDesk(null),
    (id) => pick(id),
    () => (talk && !privacy && !phone.forcePrivacy ? (id) => talkFor(id)?.() : null),
  );
  function renderDesk(): void {
    if (focusDesk === null || !latest) return;
    // The room's own state: in a project room, desks are numbered within that room.
    const hidden = privacy || phone.forcePrivacy;
    const prFor = (cwd: string) => (hidden ? null : (github?.prFor(cwd) ?? null));
    deskView.show(
      deskCard(roomState ?? latest, focusDesk, viewLog(shownLog), privacy, Date.now(), prFor),
    );
  }
  function zoomDesk(desk: number | null): void {
    focusDesk = desk;
    document.body.classList.toggle('desk-zoom', desk !== null);
    // Bubbles are huge at desk zoom and the card says the same thing.
    bubbles.visible = desk === null;
    if (desk === null) deskView.hide();
    else {
      mounted?.items.close();
      renderDesk();
    }
  }
  office.onDesk = (desk) => zoomDesk(desk === focusDesk ? null : desk);
  office.onFloor = () => {
    if (focusDesk !== null) zoomDesk(null);
  };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && focusDesk !== null && !monitor.isOpen) zoomDesk(null);
  });
  let sound: SoundBoard | null = null;
  const prefs = bindSoundControls((p) => sound?.setPrefs(p));
  sound = new SoundBoard(prefs);
  bindPrivacyToggle((on) => {
    privacy = on;
    if (on) talk?.close();
    showTasks();
    monitor.refresh();
    showState(shownState);
    sidebar.setLog(viewLog(shownLog));
    refreshApprovals();
  }, phone.forcePrivacy);
  // Stuck alerts: a toast when an agent starts going in circles (the tag shows regardless).
  let stuckAlerts = loadStuckAlerts();
  const stuckSwitch = document.getElementById('settings-stuck');
  const renderStuck = () => {
    stuckSwitch?.setAttribute('aria-pressed', String(stuckAlerts));
    if (stuckSwitch) stuckSwitch.textContent = stuckAlerts ? 'On' : 'Off';
  };
  renderStuck();
  stuckSwitch?.addEventListener('click', () => {
    stuckAlerts = !stuckAlerts;
    saveStuckAlerts(stuckAlerts);
    renderStuck();
  });
  const hideSwitch = document.getElementById('settings-hide-names');
  const renderHideNames = () => {
    hideSwitch?.setAttribute('aria-pressed', String(hideNames));
    if (hideSwitch) hideSwitch.textContent = hideNames ? 'On' : 'Off';
  };
  renderHideNames();
  hideSwitch?.addEventListener('click', () => {
    hideNames = !hideNames;
    saveHideNames(hideNames);
    renderHideNames();
    monitor.refresh();
    showState(shownState);
    sidebar.setLog(viewLog(shownLog));
  });
  const replay = new ReplayMode({
    showState: (s, at) => {
      if (!inReplay) {
        inReplay = true;
        applyExtras();
      }
      sidebar.setNow(() => at);
      showState(s);
      refreshApprovals();
    },
    showLog,
    restoreLive: () => {
      inReplay = false;
      applyExtras();
      sidebar.setNow(Date.now);
      showLog(liveLog);
      showState(liveState);
      refreshApprovals();
    },
  });
  approvalsHidden = () => privacy || replay.active;
  const recorder = new CanvasRecorder(
    app,
    document.getElementById('record-toggle') as HTMLButtonElement,
    document.getElementById('record-format') as HTMLButtonElement,
    () => replay,
  );

  const demo = params.has('demo');
  const applyConfig = (config: RoomConfig) => {
    director.setConfig(config);
    // Room colours and names come from the character editor: refresh the bunting and plate.
    if (latest) rooms.show(latest);
    sidebar.setConfig(config);
    settings.setConfig(config);
    showEmployee();
  };
  // The demo has no server to save to: changes only apply to this tab.
  const save = demo
    ? (config: RoomConfig) => Promise.resolve(config).then((c) => (applyConfig(c), c))
    : putConfig;
  const settings = new SettingsPanel(save);

  // The clickable office: every item opens a card (not in the stream overlay).
  if (!view.overlay) {
    mounted = mountItems(
      host.closest('.stage') ?? document.body,
      {
        state: () => roomState,
        approvals: () => (approver && !approvalsHidden() ? approvals : []),
        privacy: () => privacy || phone.forcePrivacy,
        hideNames: named,
        readOnly: view.kiosk || phone.phone,
        noHistory: phone.phone
          ? 'Past days stay on the computer running the office.'
          : demo
            ? 'The demo has no history.'
            : null,
        lighting: loadChoice,
        theme: () => shownTheme,
        raining: () => rain.visible,
        season: () => officeLook.currentSeason,
        focus: () => focus,
        wander: () => !focus && !inReplay,
        cost: () => (costTodayUsd === null ? null : formatUsd(costTodayUsd)),
        progress: () => achievements?.progress ?? emptyProgress(),
        posters: () => officeLook.postersOn,
        plant: (spot) => officeLook.plantAt(spot),
        picture: () => windowView(app, world, [bubbles, ...(mounted ? [mounted.layer] : [])]),
        // Esc closes the dialog on top (monitor, newspaper, stats) before the card under it.
        escBlocked: () => monitor.isOpen || paperOpen() || statsPanel.isOpen,
        github: () => github?.view() ?? null,
        githubWhere: phone.phone ? 'phone' : demo ? 'demo' : 'local',
      },
      {
        opened: () => {
          if (focusDesk !== null) zoomDesk(null);
        },
        select: (id) => whiteboard.onOpen(id),
        review: () => sidebar.review(),
        paper: (weeksBack) => openPaper(weeksBack),
        replay: () => void replay.enter(),
        stats: () => void statsPanel.open(),
        setPosters: (on) => officeLook.setPosters(on),
        setPlant: (spot, plant) => officeLook.setPlant(spot, plant),
      },
    );
    // Under the whiteboard: while a list is pinned up, clicking it still picks its owner and
    // shows the Tasks panel; the Whiteboard card opens from its frame and the Items menu.
    scene.addChildAt(mounted.layer, scene.getChildIndex(whiteboard));
    mounted.setLayers(sceneLayers);
    const items = mounted.items;
    window.setInterval(() => items.refresh(), 5_000);
  }

  const handlers: FeedHandlers = {
    onState: (s) => {
      liveState = s;
      costTodayUsd = costToday.update(s);
      sidebar.setCostToday(costTodayUsd);
      general.setCost(costTodayUsd);
      sound?.onState(s);
      notifier.setState(named() ? anonymizeState(s) : s);
      // A kiosk is a wall display: never show permission questions there.
      toasts.update(forShow(s), privacy || phone.forcePrivacy || view.kiosk, stuckAlerts && !focus);
      compact.update(forShow(s));
      settings.setState(s);
      if (!replay.active) showState(s);
      // The plumber comes while any agent is stuck and leaves once nobody is.
      visitors.hold(
        'plumber',
        Object.values(s.agents).some((a) => a.stuck !== null),
      );
    },
    onLog: (entries, replace) => {
      liveLog = (replace ? entries : [...liveLog, ...entries]).slice(-LOG_KEEP);
      if (replay.active) return;
      if (replace) return showLog(liveLog);
      shownLog = liveLog;
      sidebar.addLog(viewLog(entries));
    },
    onNote: (note) => director.sendNote(note),
    onConfig: applyConfig,
    onStatus: (s) => sidebar.setStatus(s),
    onApprovals: (items) => {
      approvals = items;
      refreshApprovals();
    },
    onGithub: (v) => {
      github?.set(v);
      mounted?.items.refresh();
      renderDesk();
    },
  };

  let testHook: Record<string, unknown> | null = null;
  if (params.has('test')) {
    // Read-only hook for the end-to-end tests; exposes positions and frame timing only.
    let frames = 0;
    app.ticker.add(() => void frames++);
    testHook = {
      chars: () => director.snapshot(),
      frames: () => frames,
      planes: () => director.planesInFlight,
      camera: () => ({ ...camera }),
      layers: () => [...sceneLayers],
      visitors: () => visitors.present(),
      item: () => mounted?.items.openId ?? null,
      selected: () => selection.id,
      wall: () => whiteboard.owner,
      mood: () => ({ mood: mood.mood, matrix: mood.matrix }),
      github: () => github?.snapshot() ?? null,
      // How many things are on the stage: the soak script watches it for leaks.
      sceneSize: () => countNodes(app.stage),
    };
    Object.assign(window, { __claudeRoom: testHook });
  }
  // The demo script (and its copy of the reducer) loads only for ?demo.
  if (demo)
    void import('./net/demo')
      .then((m) => m.startDemo(handlers))
      .catch(() => handlers.onStatus('offline'));
  else connectLive(handlers);
  // Phones have no event history (the server keeps it to this computer).
  if (params.has('replay') && !phone.phone) void replay.enter();

  // Every frame while something moves, a few a second while the room is calm.
  let cameraMoving = false;
  const pacer = new FramePacer(
    app.ticker,
    host,
    () =>
      cameraMoving ||
      director.moving ||
      visitors.moving ||
      rain.visible ||
      whiteboard.moving ||
      replay.playing ||
      recorder.recording,
  );
  app.renderer.on('resize', () => pacer.poke());
  if (testHook) {
    testHook.pace = () => pacer.fps;
    // What keeps the full frame rate on (for tests and for chasing a busy calm room).
    testHook.motion = () => ({
      camera: cameraMoving,
      people: director.moving,
      visitors: visitors.moving,
      rain: rain.visible,
      board: whiteboard.moving,
    });
  }
  app.ticker.add((t) => {
    const target = cameraTarget();
    cameraMoving = target !== camera;
    if (cameraMoving) {
      // Less motion: the zoom jumps to the desk instead of gliding.
      camera = prefersReducedMotion() ? target : stepCamera(camera, target, t.deltaMS);
      applyCamera(camera);
    }
    office.update(t.deltaMS);
    rain.update(t.deltaMS);
    if (!view.overlay) visitors.update(t.deltaMS);
    whiteboard.update(t.deltaMS);
    github?.props.update(t.deltaMS);
    director.update(t.deltaMS);
    sound?.tick(() => director.snapshot());
    replay.frame(t.deltaMS);
    recorder.refresh();
    pacer.frame(t.deltaMS);
  });
}

/** Keeps the selected room and feeds the scene and sidebar a room-filtered view. */
function createRooms(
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

boot().catch((err: unknown) => {
  console.error('[claude-room] failed to start', err);
  document.body.textContent = 'Claude Room could not start. Your browser needs WebGL or WebGPU.';
});
