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
import { loadSprites } from './scene/sprites';
import { ReplayMode } from './replay/ReplayMode';
import { CanvasRecorder } from './stats/Recorder';
import { StatsPanel } from './stats/StatsPanel';
import { InsightsPanel, fetchInsights } from './stats/InsightsPanel';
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
import { mountNewspaper } from './ui/mountNewspaper';
import { mountSurprises } from './ui/mountSurprises';
import { LAYOUT, walkableGrid } from './scene/layout';
import { bindKonami } from './ui/konami';
import { mountGames } from './ui/mountGames';
import { CameraRig } from './scene/CameraRig';
import { collectStaleTextKeys } from './scene/text-gc';
import { deskCard } from './ui/desk-card';
import { DeskView } from './ui/DeskView';
import { CompactWindow } from './ui/CompactWindow';
import { GeneralSettings } from './ui/GeneralSettings';
import { mountBudget } from './ui/mountBudget';
import { OfficeSettings } from './ui/OfficeSettings';
import { HOLIDAYS, clutterFor, hasEmployeeFrame } from './scene/office-look';
import { AchievementTracker } from './ui/AchievementTracker';
import { emptyProgress } from '../../src/shared/achievements';
import { createRooms } from './ui/room-feed';
import { exposeTestHook } from './test-hook';
import { mountWorlds } from './worlds/mountWorlds';
import { bindSwitch } from './ui/switches';
import { mountCoffeeTalk } from './ui/mountCoffeeTalk';
import { SettingsPanel } from './ui/settings';
import { Sidebar } from './ui/sidebar';
import { Selection, deskOf, taskAgent, wallAgent } from './ui/selection';
import { bindSoundControls } from './ui/soundControls';
import { TasksPanel } from './ui/tasks';
import { ConversationPanel } from './ui/ConversationPanel';
import { mountPortrait } from './ui/mountPortrait';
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
import { mountWorkflow } from './ui/mountWorkflow';
import { WORKFLOW_ITEM } from './scene/hotspots';
import { mountPalette } from './ui/mountPalette';
import { mountLevel } from './ui/mountLevel';
import { mountAway, type MountedAway } from './ui/mountAway';
import { scrollBehavior } from './ui/motion';
import { OptInsSection } from './ui/OptInsSection';
import { showWelcome, welcomeSeen } from './ui/Welcome';
import { shouldWelcome } from './ui/welcome-steps';

const LOG_KEEP = 200;
const $el = (id: string) => document.getElementById(id) as HTMLElement;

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
  const paper =
    view.overlay || phone.phone
      ? null
      : mountNewspaper(scene, actors, () => privacy || phone.forcePrivacy || view.kiosk);

  // GitHub in the office: the rack and mail tray (never in the stream overlay).
  const github = view.overlay ? null : mountGithub(scene, actors);
  // The workflow board: a flip chart while a helper run is on show (never in the overlay).
  const workflow = view.overlay
    ? null
    : mountWorkflow(scene, actors, (up) => {
        mounted?.setWorkflow(up);
        mounted?.items.refresh();
      });

  // Camera: fits the whole office, or glides into one desk (click a desk to zoom in).
  let focusDesk: number | null = null;
  const camera = new CameraRig(app, world);

  // A click on a character selects it and opens the monitor zoom with its real code, read from
  // the state on screen (privacy-filtered, or the replayed moment); privacy is checked again.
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
  // Idle breaks, desk clutter and rare moments follow the real clock: they pause in replay.
  let inReplay = false;
  // A drawn world with its own view draws its own weather: no Classic rain or window visitors.
  let windowClassic = true;
  // The world's extras animation (set once the worlds are mounted below).
  let worldFx: { setEnabled(on: boolean): void } | null = null;
  const applyExtras = () => {
    director.fx.setEnabled(fxOn && !focus);
    director.setWander(!focus && !inReplay);
    director.fx.setLive(!inReplay);
    rain.setEnabled(!focus && windowClassic);
    visitors.setEnabled(!focus);
    visitors.setOutdoor(windowClassic);
    worldFx?.setEnabled(!focus);
  };
  bindFxToggle((on) => {
    fxOn = on;
    applyExtras();
  });
  bindSwitch('settings-focus', focus, (on) => {
    focus = on;
    saveFocus(on);
    applyExtras();
  });
  bindKonami(() => director.party());
  office.setBackdrop(!view.overlay);
  // Phones are read-only: they never get an approver (the server refuses them anyway).
  const pageFetch = (url: string, init?: RequestInit) => fetch(url, init);
  // One page token for both: Allow / Deny clicks and messages to agents (this computer only).
  const pageToken = createPageToken(pageFetch);
  const approver = phone.phone ? null : createApprover(pageFetch, pageToken);
  const sidebar = new Sidebar(select, (target, decision) =>
    approver ? approver.decide(target, decision) : Promise.resolve('error'),
  );
  // Office worlds: Classic (the painted office) or a world drawn from a recipe.
  const worlds = mountWorlds({
    office,
    scene,
    director,
    sprites,
    sidebar,
    whiteboard,
    github: github?.props ?? null,
    overlay: view.overlay,
    phone: phone.phone,
    changed: (classic, window) => {
      windowClassic = window;
      applyExtras();
      mounted?.setLayers(classic ? sceneLayers : []);
      portrait?.setFramed(classic && hasEmployeeFrame(sceneLayers));
      level?.sync();
      if (latest) rooms.show(latest);
    },
  });
  windowClassic = worlds.classicWindow();
  worldFx = worlds.fx;
  applyExtras();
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
  new GeneralSettings();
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
  // Only agents at a real desk get the Desk button; the desk is looked up again on click.
  const deskButton = (id: string): (() => void) | null => {
    if (deskOf(roomState, id, LAYOUT.desks.length) === null) return null;
    return () => {
      const desk = deskOf(roomState, id, LAYOUT.desks.length);
      if (desk !== null) zoomDesk(desk);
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
      owner && !view.overlay ? deskButton(owner.id) : null,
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
    // Seasons, holidays, upgrades, posters and clutter are Classic-only kit layers.
    mounted?.setLayers(worlds.classic() ? layers : []);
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
  const portrait =
    view.overlay || phone.phone
      ? null
      : mountPortrait(scene, actors, sprites, (p) => director.projectLook(p));
  if (portrait) officeLook.onFrame = (framed) => portrait.setFramed(framed && worlds.classic());
  let shownTheme: Theme = sprites.firstTheme;
  const setOfficeEmpty = bindThemeButtons((theme) => {
    shownTheme = theme;
    officeLook.setTheme(theme);
    visitors.setTheme(theme);
    portrait?.setTheme(theme);
    github?.props.setTheme(theme);
  });
  bindMetersToggle((on) => director.setEnergyVisible(on));
  bindLookSettings((m) => mood.set(m));
  // The office level: badge, card, decor and desks it opens, worlds it unlocks (not the overlay).
  const level = view.overlay
    ? null
    : mountLevel({
        actors,
        live: !phone.phone && !params.has('demo'),
        classic: () => worlds.classic(),
        theme: () => office.sceneTheme(),
        toast: (text) => toasts.note(text),
        party: () => director.party(),
      });
  let shownRoom: string | null = null;
  const rooms = createRooms(director, sidebar, decor, view.kiosk || view.overlay, (s, room) => {
    roomState = s;
    // Desk numbers are the room's own: a zoomed desk means a different desk in another room.
    if (shownRoom !== null && room !== shownRoom && focusDesk !== null) zoomDesk(null);
    shownRoom = room;
    level?.setAgents(Object.values(s.agents));
    // Desk numbers here are the room's own, so clutter lands on the right desks.
    officeLook.setClutter(
      inReplay ? [] : clutterFor(Object.values(s.agents), Date.now(), officeLook.currentClutter),
    );
    showTasks();
  });
  const costToday = new CostToday();
  window.addEventListener('pagehide', () => costToday.flush());
  let costTodayUsd: number | null = null;
  // "This week" is counted on the computer running the office: not on phones or in the demo.
  const insights = phone.phone || params.has('demo') ? null : new InsightsPanel(() => privacy);
  const openWeek = insights ? () => void insights.open() : null;
  const statsPanel = new StatsPanel(
    document.getElementById('stats-toggle') as HTMLElement,
    () => costTodayUsd,
    () => achievements?.progress ?? emptyProgress(),
    () => privacy || phone.forcePrivacy,
    (text) => toasts.note(text),
    openWeek,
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
    monitor.follow(v);
    // Shirt colours are spread over every project in the office, whichever room is shown.
    director.setProjects(Object.values(v.agents).map((a) => a.project));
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
    camera.focus = desk;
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
  // Set once the away card is mounted below (privacy applies before that).
  let away: MountedAway | null = null;
  let gamesPrivacy: (() => void) | null = null;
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
    away?.refresh();
    insights?.refresh();
    gamesPrivacy?.();
  }, phone.forcePrivacy);
  // Stuck alerts: a toast (and a notification with the bell on) when an agent looks stuck.
  let stuckAlerts = loadStuckAlerts();
  // The phone view gets no stuck notifications (it stays as it was).
  notifier.setStuckAlerts(stuckAlerts && !phone.phone);
  bindSwitch('settings-stuck', stuckAlerts, (on) => {
    stuckAlerts = on;
    notifier.setStuckAlerts(on && !phone.phone);
    saveStuckAlerts(on);
  });
  // Coffee talk: agents on a break swap a line about their real work (not on phones).
  mountCoffeeTalk(director.talk, {
    log: () => liveLog,
    hidden: () => privacy || phone.forcePrivacy || view.kiosk || view.overlay,
    live: () => !phone.phone && !inReplay,
  });
  bindSwitch('settings-hide-names', hideNames, (on) => {
    hideNames = on;
    saveHideNames(on);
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
    (text) => toasts.note(text),
  );

  const demo = params.has('demo');
  const applyConfig = (config: RoomConfig) => {
    director.setConfig(config);
    // Room colours and names come from the character editor: refresh the bunting and plate.
    if (latest) rooms.show(latest);
    sidebar.setConfig(config);
    settings.setConfig(config);
    budget.guard.setConfig(config);
    games.setConfig(config);
    portrait?.show();
  };
  // The demo has no server to save to: changes only apply to this tab.
  const save = demo
    ? (config: RoomConfig) => Promise.resolve(config).then((c) => (applyConfig(c), c))
    : putConfig;
  const settings = new SettingsPanel(save);
  // Cost guard: a daily budget kept in the office's config. It never stops an agent.
  const budget = mountBudget({
    scene,
    above: actors,
    overlay: view.overlay,
    mood,
    save,
    toast: (text) => toasts.note(text),
    notify: (n) => notifier.sendNow(n),
    privacy: () => privacy || phone.forcePrivacy,
  });
  // Games add-on: off until Settings > Games is on; then its code loads on demand.
  const stage = host.closest<HTMLElement>('.stage') ?? document.body;
  const games = mountGames({
    allowed: !phone.phone && !view.overlay,
    save,
    page: () => ({
      ...{ actors, stage, readOnly: view.kiosk, demo, toast: (text: string) => toasts.note(text) },
      theme: () => office.sceneTheme(),
      classic: () => worlds.classic(),
      setItem: (id, spot, open) => mounted?.setExtra(id, spot, open),
      cue: (c) => sound?.blip(c),
      room: () => roomState && forShow(roomState),
      everyone: () => latest && forShow(latest),
      privacy: () => privacy || phone.forcePrivacy,
      hideNames: named,
      live: () => !inReplay,
      monitor: pick,
    }),
  });
  gamesPrivacy = () => games.privacyChanged();
  // Opt-ins are status only: asked from the office each time the panel opens.
  const optIns = new OptInsSection($el('settings-optins'), demo ? 'demo' : 'live');
  settings.onOpen = () => void optIns.refresh();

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
        escBlocked: () =>
          monitor.isOpen || !!paper?.isOpen || statsPanel.isOpen || !!insights?.isOpen,
        github: () => github?.view() ?? null,
        githubWhere: phone.phone ? 'phone' : demo ? 'demo' : 'local',
        workflows: () => workflow?.boards() ?? [],
      },
      {
        opened: () => {
          if (focusDesk !== null) zoomDesk(null);
        },
        select: (id) => whiteboard.onOpen(id),
        review: () => sidebar.review(),
        paper: (weeksBack) => paper?.open(weeksBack),
        replay: () => void replay.enter(),
        stats: () => void statsPanel.open(),
        setPosters: (on) => officeLook.setPosters(on),
        setPlant: (spot, plant) => officeLook.setPlant(spot, plant),
      },
    );
    // Under the whiteboard: while a list is pinned up, clicking it still picks its owner and
    // shows the Tasks panel; the Whiteboard card opens from its frame and the Items menu.
    scene.addChildAt(mounted.layer, scene.getChildIndex(whiteboard));
    mounted.setLayers(worlds.classic() ? sceneLayers : []);
    const items = mounted.items;
    window.setInterval(() => items.refresh(), 5_000);
  }

  // "While you were away": the live office on this computer only (no kiosk, overlay, phone, demo).
  away =
    view.overlay || view.kiosk || phone.phone || demo
      ? null
      : mountAway({
          host: host.closest<HTMLElement>('.stage') ?? document.body,
          privacy: () => privacy || phone.forcePrivacy,
          agents: () => (liveState ? Object.values(liveState.agents) : []),
          github: () => github?.view() ?? null,
          costToday: () => costTodayUsd,
          canOpenAgent: (a) => !!latest?.agents[a.id] || (!!talk && !privacy),
          openAgent: (a) => {
            if (latest?.agents[a.id]) return pick(a.id);
            if (talk && !privacy) talk.open(a.sessionId, a.name, a.sub);
          },
          openGithub: () => {
            const spot = mounted?.items.list.find((s) => s.id === 'github-rack');
            return spot ? () => mounted?.items.open(spot) : null;
          },
          openStats: () => void statsPanel.open(),
        });

  // Ctrl+K / Cmd+K and "?": not on the wall display or the stream overlay (no controls there).
  if (!view.overlay && !view.kiosk)
    mountPalette({
      agents: () => (latest ? Object.values(latest.agents) : []),
      monitor: pick,
      conversation: talkFor,
      items: () => mounted?.items.list ?? [],
      openItem: (spot) => mounted?.items.open(spot),
      controls: !phone.phone,
      away: away ? () => away?.open() : null,
      workflow: mounted ? () => mounted?.items.open(WORKFLOW_ITEM) : null,
      insights: openWeek,
      budget: phone.phone ? null : () => budget.guard.focus(),
      level: level?.open ?? null,
      morning: () => paper?.openMorning ?? null,
      shop: () => games.shop(),
      arcade: () => games.arcade(),
      puzzle: () => games.puzzle(),
    });

  // Surprises tied to real events: desk bell, plumber, morning paper, trophy, Friday pizza.
  const surprises = mountSurprises({
    fx: director.fx,
    visitors,
    sound,
    paper,
    note: (text) => toasts.note(text),
    live: () => !inReplay && fxOn && !focus && !view.overlay && !phone.phone,
    weekHours: insights ? async () => (await fetchInsights()).week.activeHours : null,
  });
  const handlers: FeedHandlers = surprises.wrap({
    onState: (s) => {
      liveState = s;
      costTodayUsd = costToday.update(s);
      sidebar.setCostToday(costTodayUsd);
      budget.guard.setCost(costTodayUsd);
      sound?.onState(s);
      notifier.setState(named() ? anonymizeState(s) : s);
      // A kiosk is a wall display: never show permission questions there.
      toasts.update(forShow(s), privacy || phone.forcePrivacy || view.kiosk, stuckAlerts && !focus);
      compact.update(forShow(s));
      settings.setState(s);
      if (!replay.active) showState(s);
      away?.ready();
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
    onWorkflows: (boards) => workflow?.set(boards),
    onGithub: (v) => {
      github?.set(v);
      mounted?.items.refresh();
      renderDesk();
    },
  });

  // Every frame while something moves, a few a second while the room is calm.
  const pacer = new FramePacer(
    app.ticker,
    host,
    () =>
      camera.moving ||
      director.moving ||
      visitors.moving ||
      rain.visible ||
      whiteboard.moving ||
      replay.playing ||
      recorder.recording,
  );
  app.renderer.on('resize', () => pacer.poke());
  if (params.has('test')) {
    exposeTestHook({
      app,
      director,
      camera,
      pacer,
      visitors,
      whiteboard,
      rain,
      mood,
      selection,
      github,
      layers: () => sceneLayers,
      items: () => mounted,
      workflow,
      budget,
      surprises: () => ({ ...surprises.snapshot(), paper: paper?.morningDay() ?? null }),
    });
  }
  // The demo script (and its copy of the reducer) loads only for ?demo.
  if (demo)
    void import('./net/demo')
      .then((m) => m.startDemo(handlers))
      .catch(() => handlers.onStatus('offline'));
  else connectLive(handlers);
  // Phones have no event history (the server keeps it to this computer).
  if (params.has('replay') && !phone.phone) void replay.enter();
  // First visit: a short welcome (never in the overlay, kiosk, phone view or demo).
  const firstVisit = { overlay: view.overlay, kiosk: view.kiosk, phone: phone.phone, demo };
  if (shouldWelcome({ ...firstVisit, seen: welcomeSeen() }))
    showWelcome(host.closest<HTMLElement>('.stage') ?? document.body);
  app.ticker.add((t) => {
    camera.update(t.deltaMS);
    office.update(t.deltaMS);
    worlds.fx.update(t.deltaMS);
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

boot().catch((err: unknown) => {
  console.error('[claude-room] failed to start', err);
  document.body.textContent = 'Claude Room could not start. Your browser needs WebGL or WebGPU.';
});
