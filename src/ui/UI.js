import {
  Activity,
  Calendar,
  Car,
  CheckCircle2,
  ChevronRight,
  CircleUserRound,
  CircleDot,
  Clock,
  Copy,
  createIcons,
  FastForward,
  FolderOpen,
  Gauge,
  History,
  Info,
  LogOut,
  MapPin,
  Mountain,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Rewind,
  Route,
  Save,
  Scan,
  Settings,
  Split,
  Target,
  TrafficCone,
  Trash2,
  Trophy,
  Turtle,
  Users,
  Waves,
  Waypoints,
  X,
  Zap,
  ZoomIn,
  ZoomOut
} from 'lucide';
import { LEVELS, MODES } from '../game/constants.js';
import { CITY_MAPS } from '../maps/realCityMaps.js';

const THREE_CAMERA_FOV_RADIANS = 38 * (Math.PI / 180);

const LUCIDE_ICONS = {
  Activity,
  Calendar,
  Car,
  CheckCircle2,
  ChevronRight,
  CircleUserRound,
  CircleDot,
  Clock,
  Copy,
  FastForward,
  FolderOpen,
  Gauge,
  History,
  Info,
  LogOut,
  MapPin,
  Mountain,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Rewind,
  Route,
  Save,
  Scan,
  Settings,
  Split,
  Target,
  TrafficCone,
  Trash2,
  Trophy,
  Turtle,
  Users,
  Waves,
  Waypoints,
  X,
  Zap,
  ZoomIn,
  ZoomOut
};

const ICONS = {
  road: 'route',
  arterial: 'split',
  motorway: 'zap',
  light: 'traffic-cone',
  roundabout: 'circle-dot',
  delete: 'trash-2',
  zoomIn: 'zoom-in',
  zoomOut: 'zoom-out',
  fit: 'scan',
  rotateLeft: 'rotate-ccw',
  rotateRight: 'rotate-cw',
  resetView: 'scan',
  speedSlow: 'rewind',
  speedNormal: 'play',
  speedFast: 'fast-forward',
  pause: 'pause',
  save: 'save',
  load: 'folder-open',
  new: 'refresh-cw',
  settings: 'settings',
  replay: 'history',
  account: 'circle-user-round',
  challenge: 'trophy',
  shareChallenge: 'copy'
};

const TOOL_DEFINITIONS = [
  ['road', 'Road', 'R'],
  ['arterial', 'High-capacity road', 'A'],
  ['motorway', 'Overbridge', 'B'],
  ['light', 'Traffic light', 'L'],
  ['roundabout', 'Roundabout', 'O'],
  ['delete', 'Delete path', 'X']
];

const RESOURCE_DEFINITIONS = [
  ['roads', 'Road tiles', 'route'],
  ['bridges', 'Bridges', 'waves'],
  ['tunnels', 'Tunnels', 'mountain'],
  ['motorways', 'Overbridges', 'zap'],
  ['lights', 'Lights', 'traffic-cone'],
  ['roundabouts', 'Roundabouts', 'circle-dot']
];

export class UI {
  constructor(root, game) {
    this.root = root;
    this.game = game;
    root.innerHTML = `
      <main class="game-shell">
        <div class="viewport"></div>

        <header class="top-hud">
          <section class="hud-panel brand-panel">
            <span class="brand-mark"><i data-lucide="route"></i></span>
            <span>
              <strong>Artery City</strong>
              <small><span data-mode-label>Classic</span> / <span data-level-label>Level 1</span> / District <span data-district>01</span></small>
            </span>
          </section>

          <section class="hud-panel top-stats" aria-label="Live city statistics">
            ${this.statItem('users', 'POP', 'population')}
            ${this.statItem('car', 'CARS', 'vehicles')}
            ${this.statItem('activity', 'CONGESTION', 'congestion', 'warn')}
            ${this.statItem('clock', 'COMMUTE', 'avgTravel')}
            ${this.statItem('route', 'TRIPS', 'trips', 'good')}
            ${this.statItem('calendar', 'WEEK', 'week')}
          </section>

          <section class="hud-panel header-actions">
            ${this.commandButton('save', 'Save city')}
            ${this.commandButton('challenge', 'Challenge rankings')}
            ${this.commandButton('account', 'Player profile')}
            ${this.commandButton('settings', 'Settings')}
          </section>
        </header>

        <aside class="left-hud">
          <section class="hud-panel tool-stack" aria-label="Construction tools">
            ${TOOL_DEFINITIONS.map(([id, label, hotkey]) => this.toolButton(id, label, hotkey)).join('')}
          </section>
          <section class="hud-panel resource-panel" aria-label="Available resources">
            ${RESOURCE_DEFINITIONS.map(([id, label, icon]) => `
              <div class="resource-row" ${['bridges', 'tunnels'].includes(id) ? `draggable="true" data-drag-asset="${id}" data-mobile-resource="${id}" role="button" tabindex="0" title="Drag or tap to place ${label.toLowerCase()}"` : ''}>
                <span><i data-lucide="${icon}"></i>${label}</span>
                <strong data-resource="${id}">0</strong>
              </div>
            `).join('')}
          </section>
          <section class="hud-panel camera-stack" aria-label="Camera controls">
            ${this.commandButton('zoomIn', 'Zoom in')}
            ${this.commandButton('zoomOut', 'Zoom out')}
            ${this.commandButton('fit', 'Fit city')}
            ${this.commandButton('rotateLeft', 'Rotate view left', 'Q')}
            ${this.commandButton('rotateRight', 'Rotate view right', 'E')}
            ${this.commandButton('resetView', 'Reset 3D view')}
          </section>
        </aside>

        <aside class="right-hud">
          <section class="hud-panel overload-alert" aria-live="assertive">
            <header>
              <span><i data-lucide="activity"></i><strong>Destination pressure</strong></span>
              <em data-overload-count>0</em>
            </header>
            <div class="overload-list"></div>
          </section>
          <section class="hud-panel missions-panel">
            <header class="section-heading">
              <span><i data-lucide="target"></i><strong>Missions</strong></span>
              <small><span data-active-missions>3 active</span> / <span data-mission-catalog-count>0 city ops</span></small>
            </header>
            <div class="district-goal">
              <span><i data-lucide="waypoints"></i><strong>Next district</strong></span>
              <small data-expansion-goal>Complete missions first</small>
              <div><i data-expansion-progress></i></div>
            </div>
            <div class="mission-list"></div>
          </section>
          <section class="hud-panel multiplayer-panel">
            <header class="section-heading">
              <span><i data-lucide="users"></i><strong>Co-build</strong></span>
              <small data-multiplayer-status>Offline</small>
            </header>
            <div class="multiplayer-fields">
              <label>Relay<input type="text" data-multiplayer-relay value="ws://127.0.0.1:8787" maxlength="80"></label>
              <label>Room<input type="text" data-multiplayer-room value="artery-city" maxlength="32"></label>
              <label>Name<input type="text" data-multiplayer-name value="Planner" maxlength="24"></label>
            </div>
            <div class="multiplayer-actions">
              <button type="button" data-multiplayer-connect>Connect</button>
              <button type="button" data-multiplayer-disconnect>Leave</button>
            </div>
            <div class="player-legend" data-player-legend></div>
            <div class="friend-card">
              <small>Your code <b data-friend-code>----</b></small>
              <label>Friend code<input type="text" data-friend-code-input maxlength="24" placeholder="FRIEND CODE"></label>
              <label>Friend name<input type="text" data-friend-name-input maxlength="24" placeholder="Planner"></label>
              <button type="button" data-friend-add>Add friend</button>
              <div class="friend-list" data-friend-list></div>
            </div>
          </section>
        </aside>

        <footer class="bottom-hud">
          <section class="hud-panel speed-panel">
            ${this.commandButton('pause', 'Pause or resume', 'Space')}
            <span class="hud-divider"></span>
            ${this.commandButton('speedSlow', 'Slow speed', '1')}
            ${this.commandButton('speedNormal', 'Normal speed', '2')}
            ${this.commandButton('speedFast', 'Fast speed', '3')}
          </section>

          <section class="hud-panel tip-panel">
            <small>TIP</small>
            <span data-tip>Connect matching colors and serve every rooftop map pin before its ring expires.</span>
            <i data-lucide="chevron-right"></i>
          </section>

          <section class="hud-panel minimap-panel" aria-label="Mini-map controls">
            <button class="minimap-surface" type="button" data-minimap aria-label="Move camera using mini-map">
              <span>MINI-MAP</span>
              <canvas class="minimap-canvas" width="416" height="268"></canvas>
            </button>
          </section>
        </footer>

        <nav class="mobile-hud-dock hud-panel" aria-label="Mobile game panels">
          <button type="button" data-mobile-panel="tools" aria-label="Construction controls" aria-expanded="false">
            <i data-lucide="route"></i>
          </button>
          <button type="button" data-mobile-panel="stats" aria-label="City statistics" aria-expanded="false">
            <i data-lucide="gauge"></i>
          </button>
          <button type="button" data-mobile-panel="missions" aria-label="Missions" aria-expanded="false">
            <i data-lucide="target"></i>
            <em data-mobile-mission-count>0</em>
          </button>
          <button type="button" data-mobile-panel="pressure" aria-label="Destination pressure" aria-expanded="false">
            <i data-lucide="activity"></i>
            <em data-mobile-pressure-count>0</em>
          </button>
          <button type="button" data-mobile-panel="speed" aria-label="Speed controls" aria-expanded="false">
            <i data-lucide="play"></i>
          </button>
        </nav>

        <aside class="hud-panel settings-drawer" aria-label="Game settings">
          <header class="section-heading">
            <span><i data-lucide="settings"></i><strong>Game settings</strong></span>
            <button class="drawer-close" type="button" data-command="settings" aria-label="Close settings"><i data-lucide="x"></i></button>
          </header>
          <label class="field-label" for="mode-select">Game mode</label>
          <select id="mode-select" class="mode-select">
            ${Object.entries(MODES).map(([key, mode]) => `<option value="${key}">${mode.label}</option>`).join('')}
          </select>
          <label class="field-label" for="map-select">City map</label>
          <select id="map-select" class="map-select">
            ${Object.entries(CITY_MAPS).map(([key, map]) => (
              `<option value="${key}">${map.label} - ${map.location}</option>`
            )).join('')}
          </select>
          <p class="map-description" data-map-description></p>
          <a class="map-attribution" data-map-attribution href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
            Map data &copy; OpenStreetMap contributors
          </a>
          <label class="field-label" for="level-select">Gameplay level</label>
          <select id="level-select" class="level-select">
            ${Object.entries(LEVELS).map(([key, level]) => (
              `<option value="${key}">${level.label} - ${level.title}</option>`
            )).join('')}
          </select>
          <p class="level-description" data-level-description></p>
          <fieldset class="audio-settings">
            <legend>Audio mixer</legend>
            <label class="audio-toggle">
              <span>Mute all audio</span>
              <input type="checkbox" data-audio="muted">
            </label>
            ${this.audioSlider('master', 'Master')}
            ${this.audioSlider('ambient', 'Ambient city')}
            ${this.audioSlider('traffic', 'Vehicle traffic')}
            ${this.audioSlider('ui', 'Interface')}
          </fieldset>
          <div class="settings-actions">
            <button type="button" data-command="new"><i data-lucide="refresh-cw"></i>New city</button>
            <button type="button" data-command="load"><i data-lucide="folder-open"></i>Load save</button>
          </div>
          <button type="button" class="tutorial-restart replay-open" data-command="replay">
            <i data-lucide="history"></i>Open city replay
          </button>
          <button type="button" class="tutorial-restart" data-tutorial="restart">
            <i data-lucide="info"></i>Restart guided tutorial
          </button>
          <p>Pan with middle-click or Shift-drag. Orbit the 3D city with Alt-drag. Use the mouse wheel to zoom.</p>
        </aside>

        <aside class="hud-panel account-drawer" aria-label="Player account">
          <header class="section-heading">
            <span><i data-lucide="circle-user-round"></i><strong>Player profile</strong></span>
            <button class="drawer-close" type="button" data-command="account" aria-label="Close player profile"><i data-lucide="x"></i></button>
          </header>

          <section class="account-guest">
            <div class="account-tabs" role="tablist">
              <button type="button" class="active" data-auth-tab="signin">Sign in</button>
              <button type="button" data-auth-tab="register">Register</button>
            </div>
            <form class="account-form active" data-auth-form="signin">
              <label>Email<input type="email" name="email" autocomplete="email" required></label>
              <label>Password<input type="password" name="password" autocomplete="current-password" minlength="6" required></label>
              <button type="submit" class="primary-action">Sign in</button>
            </form>
            <form class="account-form" data-auth-form="register">
              <label>Display name<input type="text" name="displayName" autocomplete="nickname" minlength="2" maxlength="28" required></label>
              <label>Email<input type="email" name="email" autocomplete="email" required></label>
              <label>Password<input type="password" name="password" autocomplete="new-password" minlength="6" required></label>
              <button type="submit" class="primary-action">Create profile</button>
            </form>
            <p class="account-note">Profiles are stored locally in this browser.</p>
          </section>

          <section class="account-profile">
            <div class="profile-identity">
              <span data-player-avatar>AC</span>
              <div><strong data-player-name>Player</strong><small data-player-email></small></div>
            </div>
            <div class="profile-stats">
              <span><strong data-profile-stat="bestTrips">0</strong><small>BEST TRIPS</small></span>
              <span><strong data-profile-stat="bestWeek">1</strong><small>BEST WEEK</small></span>
              <span><strong data-profile-stat="totalTrips">0</strong><small>TOTAL TRIPS</small></span>
              <span><strong data-profile-stat="gamesStarted">0</strong><small>CITIES</small></span>
              <span><strong data-profile-stat="citiesSaved">0</strong><small>SAVES</small></span>
              <span><strong data-profile-stat="playTime">0m</strong><small>PLAY TIME</small></span>
            </div>
            <form class="profile-rename" data-auth-form="rename">
              <label>Display name<input type="text" name="displayName" minlength="2" maxlength="28" required></label>
              <button type="submit">Update</button>
            </form>
            <button type="button" class="profile-signout" data-player-action="signout">
              <i data-lucide="log-out"></i>Sign out
            </button>
          </section>
          <p class="account-error" role="alert"></p>
        </aside>

        <aside class="hud-panel challenge-drawer" aria-label="Challenge rankings">
          <header class="section-heading">
            <span><i data-lucide="trophy"></i><strong>Challenge board</strong></span>
            <button class="drawer-close" type="button" data-command="challenge" aria-label="Close challenge rankings"><i data-lucide="x"></i></button>
          </header>
          <section class="challenge-identity">
            <span><small data-challenge-mode>NO ACTIVE CHALLENGE</small><strong data-challenge-seed>Select Daily or Weekly</strong></span>
            <button class="icon-button" type="button" data-command="shareChallenge" title="Copy challenge seed" aria-label="Copy challenge seed">
              <i data-lucide="copy"></i>
            </button>
          </section>
          <p class="challenge-note" data-challenge-note>Daily and weekly modes use shared deterministic city seeds.</p>
          <ol class="challenge-ranking"></ol>
        </aside>

        <aside class="hud-panel tutorial-panel" aria-live="polite">
          <header>
            <span><i data-lucide="info"></i><small>GUIDED CITY</small></span>
            <button type="button" data-tutorial="skip" aria-label="Close tutorial"><i data-lucide="x"></i></button>
          </header>
          <strong data-tutorial-title></strong>
          <p data-tutorial-copy></p>
          <div class="tutorial-progress" aria-label="Tutorial progress"></div>
          <button type="button" class="tutorial-action" data-tutorial="next">Continue</button>
        </aside>

        <aside class="hud-panel replay-panel" aria-label="City replay controls">
          <header>
            <span><i data-lucide="history"></i><small>CITY REPLAY</small></span>
            <button type="button" data-command="replay" aria-label="Exit replay"><i data-lucide="x"></i></button>
          </header>
          <div class="replay-event">
            <strong data-replay-title>City start</strong>
            <small data-replay-time>Week 01 / 0.0s</small>
          </div>
          <input type="range" min="0" max="0" value="0" data-replay-seek aria-label="Replay timeline">
          <div class="replay-footer">
            <span data-replay-position>0 / 0</span>
            <div class="replay-controls">
              <button type="button" data-command="replayBack" aria-label="Previous replay event"><i data-lucide="rewind"></i></button>
              <button type="button" data-command="replayPlay" aria-label="Play replay"><i data-lucide="play"></i></button>
              <button type="button" data-command="replayForward" aria-label="Next replay event"><i data-lucide="fast-forward"></i></button>
              <button type="button" data-command="replaySpeed" aria-label="Change replay speed"><strong data-replay-speed>1x</strong></button>
            </div>
          </div>
        </aside>

        <div class="reward-modal">
          <section class="hud-panel dialog">
            <small>WEEKLY CHOICE</small>
            <h2>Pick one upgrade</h2>
            <div class="reward-options"></div>
          </section>
        </div>

        <div class="game-over">
          <section class="hud-panel dialog">
            <small>CITY STATUS</small>
            <h2>Destination failed</h2>
            <p>No matching vehicle arrived before its two-minute service ring expired.</p>
            <button type="button" class="primary-action" data-command="new">Start another city</button>
          </section>
        </div>

        <div class="toast"></div>
      </main>
    `;

    this.viewport = root.querySelector('.viewport');
    this.missionList = root.querySelector('.mission-list');
    this.rewardModal = root.querySelector('.reward-modal');
    this.rewardOptions = root.querySelector('.reward-options');
    this.gameOver = root.querySelector('.game-over');
    this.settingsDrawer = root.querySelector('.settings-drawer');
    this.accountDrawer = root.querySelector('.account-drawer');
    this.challengeDrawer = root.querySelector('.challenge-drawer');
    this.toast = root.querySelector('.toast');
    this.modeSelect = root.querySelector('.mode-select');
    this.mapSelect = root.querySelector('.map-select');
    this.levelSelect = root.querySelector('.level-select');
    this.minimapCanvas = root.querySelector('.minimap-canvas');
    this.tutorialPanel = root.querySelector('.tutorial-panel');
    this.replayPanel = root.querySelector('.replay-panel');
    this.overloadList = root.querySelector('.overload-list');
    this.multiplayerStatus = root.querySelector('[data-multiplayer-status]');
    this.multiplayerRelay = root.querySelector('[data-multiplayer-relay]');
    this.multiplayerRoom = root.querySelector('[data-multiplayer-room]');
    this.multiplayerName = root.querySelector('[data-multiplayer-name]');
    this.playerLegend = root.querySelector('[data-player-legend]');
    this.friendCode = root.querySelector('[data-friend-code]');
    this.friendCodeInput = root.querySelector('[data-friend-code-input]');
    this.friendNameInput = root.querySelector('[data-friend-name-input]');
    this.friendList = root.querySelector('[data-friend-list]');
    this.tutorialStep = localStorage.getItem('artery-city-tutorial') === 'complete' ? -1 : 0;
    this.installCollapsiblePanels();
    this.bind();
    this.syncAudioControls();
    this.renderTutorial();
    createIcons({ icons: LUCIDE_ICONS });
  }

  statItem(icon, label, key, tone = '') {
    return `
      <div class="stat-item ${tone}">
        <i data-lucide="${icon}"></i>
        <span><strong data-stat="${key}">0</strong><small>${label}</small></span>
      </div>
    `;
  }

  toolButton(key, label, hotkey) {
    return `
      <button class="icon-button tool-button" draggable="true" data-drag-asset="${key}" data-tool="${key}" title="${label} (${hotkey})" aria-label="${label}" data-label="${label}">
        <i data-lucide="${ICONS[key]}"></i>
        <kbd>${hotkey}</kbd>
      </button>
    `;
  }

  commandButton(command, label, hotkey = '') {
    return `
      <button class="icon-button command-button" data-command="${command}" title="${label}${hotkey ? ` (${hotkey})` : ''}" aria-label="${label}" data-label="${label}">
        <i data-lucide="${ICONS[command]}"></i>
      </button>
    `;
  }

  audioSlider(key, label) {
    return `
      <label class="audio-slider">
        <span>${label}<output data-audio-output="${key}">0</output></span>
        <input type="range" min="0" max="1" step="0.05" data-audio="${key}">
      </label>
    `;
  }

  installCollapsiblePanels() {
    const selectors = [
      '.top-stats',
      '.header-actions',
      '.tool-stack',
      '.resource-panel',
      '.camera-stack',
      '.overload-alert',
      '.missions-panel',
      '.multiplayer-panel',
      '.speed-panel',
      '.tip-panel',
      '.minimap-panel'
    ];
    const saved = JSON.parse(localStorage.getItem('artery-city-collapsed-panels') ?? '{}');
    for (const selector of selectors) {
      const panel = this.root.querySelector(selector);
      if (!panel) continue;
      const panelId = selector.slice(1);
      panel.classList.add('collapsible-panel');
      panel.classList.toggle('collapsed', Boolean(saved[panelId]));
      const label = panel.getAttribute('aria-label') ?? panelId.replaceAll('-', ' ');
      panel.insertAdjacentHTML('beforeend', `
        <button class="panel-collapse" type="button" data-collapse-panel="${panelId}"
          aria-label="Collapse ${label}" aria-expanded="${!saved[panelId]}" title="Collapse ${label}">
          <i data-lucide="chevron-right"></i>
        </button>
      `);
    }
  }

  bind() {
    this.root.addEventListener('click', (event) => {
      const collapseButton = event.target.closest('[data-collapse-panel]');
      if (collapseButton) {
        event.stopPropagation();
        const panel = collapseButton.closest('.collapsible-panel');
        const collapsed = panel.classList.toggle('collapsed');
        collapseButton.setAttribute('aria-expanded', String(!collapsed));
        collapseButton.setAttribute('aria-label', `${collapsed ? 'Expand' : 'Collapse'} panel`);
        collapseButton.title = `${collapsed ? 'Expand' : 'Collapse'} panel`;
        const state = {};
        this.root.querySelectorAll('[data-collapse-panel]').forEach((button) => {
          state[button.dataset.collapsePanel] = button.closest('.collapsible-panel').classList.contains('collapsed');
        });
        localStorage.setItem('artery-city-collapsed-panels', JSON.stringify(state));
        return;
      }
      const minimap = event.target.closest('[data-minimap]');
      if (minimap) {
        this.focusFromMinimap(event, minimap);
        return;
      }
      const tutorialButton = event.target.closest('[data-tutorial]');
      if (tutorialButton) {
        this.handleTutorial(tutorialButton.dataset.tutorial);
        return;
      }
      const authTab = event.target.closest('[data-auth-tab]');
      if (authTab) {
        this.switchAuthTab(authTab.dataset.authTab);
        return;
      }
      if (event.target.closest('[data-player-action="signout"]')) {
        this.game.signOutPlayer();
        return;
      }
      const toolButton = event.target.closest('[data-tool]');
      if (toolButton) {
        this.game.setTool(toolButton.dataset.tool);
        this.closeMobilePanels();
        return;
      }
      const mobileResource = event.target.closest('[data-mobile-resource]');
      if (
        mobileResource
        && matchMedia('(max-width: 900px) and (pointer: coarse), (max-width: 760px)').matches
      ) {
        this.game.setTool(mobileResource.dataset.mobileResource);
        this.closeMobilePanels();
        return;
      }
      const mobilePanelButton = event.target.closest('[data-mobile-panel]');
      if (mobilePanelButton) {
        this.toggleMobilePanel(mobilePanelButton.dataset.mobilePanel);
        return;
      }
      const commandButton = event.target.closest('[data-command]');
      const multiplayerConnect = event.target.closest('[data-multiplayer-connect]');
      if (multiplayerConnect) {
        this.game.multiplayer.connect(this.multiplayerRoom.value, this.multiplayerName.value, this.multiplayerRelay.value);
        return;
      }
      const multiplayerDisconnect = event.target.closest('[data-multiplayer-disconnect]');
      if (multiplayerDisconnect) {
        this.game.multiplayer.disconnect();
        return;
      }
      const friendAdd = event.target.closest('[data-friend-add]');
      if (friendAdd) {
        const added = this.game.multiplayer.addFriend(this.friendCodeInput.value, this.friendNameInput.value);
        this.message(added ? 'Friend saved.' : 'Enter a different friend code.');
        if (added) {
          this.friendCodeInput.value = '';
          this.friendNameInput.value = '';
        }
        return;
      }
      const friendInvite = event.target.closest('[data-friend-invite]');
      if (friendInvite) {
        const room = this.game.multiplayer.inviteFriend(friendInvite.dataset.friendInvite);
        if (room) {
          this.multiplayerRoom.value = room;
          this.game.multiplayer.connect(room, this.multiplayerName.value, this.multiplayerRelay.value);
          this.message(`Joining friend room: ${room}`);
        }
        return;
      }
      const friendRemove = event.target.closest('[data-friend-remove]');
      if (friendRemove) {
        this.game.multiplayer.removeFriend(friendRemove.dataset.friendRemove);
        this.message('Friend removed.');
        return;
      }
      if (!commandButton) return;
      const command = commandButton.dataset.command;
      if (command === 'settings') {
        this.settingsDrawer.classList.toggle('open');
        this.accountDrawer.classList.remove('open');
        this.challengeDrawer.classList.remove('open');
        return;
      }
      if (command === 'account') {
        this.accountDrawer.classList.toggle('open');
        this.settingsDrawer.classList.remove('open');
        this.challengeDrawer.classList.remove('open');
        return;
      }
      if (command === 'challenge') {
        this.challengeDrawer.classList.toggle('open');
        this.settingsDrawer.classList.remove('open');
        this.accountDrawer.classList.remove('open');
        if (this.challengeDrawer.classList.contains('open')) this.game.refreshChallengeBoard();
        return;
      }
      if (command === 'shareChallenge') {
        this.game.shareChallenge();
        return;
      }
      this.game.command(command);
    });
    this.modeSelect.addEventListener('change', (event) => (
      this.game.newGame(event.target.value, this.levelSelect.value, this.mapSelect.value)
    ));
    this.mapSelect.addEventListener('change', (event) => (
      this.game.newGame(this.modeSelect.value, this.levelSelect.value, event.target.value)
    ));
    this.levelSelect.addEventListener('change', (event) => (
      this.game.newGame(this.modeSelect.value, event.target.value, this.mapSelect.value)
    ));
    this.root.querySelectorAll('[data-auth-form]').forEach((form) => {
      form.addEventListener('submit', (event) => this.submitAccountForm(event));
    });
    this.root.querySelectorAll('[data-drag-asset]').forEach((item) => {
      item.addEventListener('dragstart', (event) => {
        event.dataTransfer.effectAllowed = 'copy';
        event.dataTransfer.setData('application/x-artery-asset', item.dataset.dragAsset);
        this.game.beginAssetDrag(item.dataset.dragAsset);
      });
      item.addEventListener('dragend', () => this.game.cancelAssetDrag());
    });
    this.root.querySelectorAll('[data-audio]').forEach((control) => {
      control.addEventListener('input', () => {
        const value = control.type === 'checkbox' ? control.checked : Number(control.value);
        this.game.audio.setSetting(control.dataset.audio, value);
        this.syncAudioControls();
      });
    });
    this.root.querySelector('[data-replay-seek]').addEventListener('input', (event) => {
      this.game.replay.playing = false;
      this.game.seekReplay(Number(event.target.value));
    });
  }

  toggleMobilePanel(panel) {
    const shell = this.root.querySelector('.game-shell');
    const className = `mobile-panel-${panel}`;
    const willOpen = !shell.classList.contains(className);
    this.closeMobilePanels();
    if (willOpen) shell.classList.add(className);
    this.root.querySelectorAll('[data-mobile-panel]').forEach((button) => {
      button.setAttribute('aria-expanded', String(
        willOpen && button.dataset.mobilePanel === panel
      ));
    });
  }

  closeMobilePanels() {
    const shell = this.root.querySelector('.game-shell');
    [...shell.classList]
      .filter((className) => className.startsWith('mobile-panel-'))
      .forEach((className) => shell.classList.remove(className));
    this.root.querySelectorAll('[data-mobile-panel]').forEach((button) => {
      button.setAttribute('aria-expanded', 'false');
    });
  }

  syncAudioControls() {
    const settings = this.game.audio.settings;
    this.root.querySelectorAll('[data-audio]').forEach((control) => {
      const value = settings[control.dataset.audio];
      if (control.type === 'checkbox') control.checked = Boolean(value);
      else control.value = String(value);
    });
    for (const key of ['master', 'ambient', 'traffic', 'ui']) {
      const output = this.root.querySelector(`[data-audio-output="${key}"]`);
      if (output) output.textContent = `${Math.round(settings[key] * 100)}%`;
    }
  }

  switchAuthTab(tab) {
    this.root.querySelectorAll('[data-auth-tab]').forEach((button) => {
      button.classList.toggle('active', button.dataset.authTab === tab);
    });
    this.root.querySelectorAll('[data-auth-form]').forEach((form) => {
      if (form.dataset.authForm === 'rename') return;
      form.classList.toggle('active', form.dataset.authForm === tab);
    });
    this.showAccountError('');
  }

  async submitAccountForm(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    this.showAccountError('');
    try {
      if (form.dataset.authForm === 'register') {
        await this.game.registerPlayer(data);
        this.message('Player profile created.');
      } else if (form.dataset.authForm === 'signin') {
        await this.game.signInPlayer(data);
        this.message('Welcome back.');
      } else if (form.dataset.authForm === 'rename') {
        await this.game.renamePlayer(data.displayName);
        this.message('Profile updated.');
      }
      form.reset();
    } catch (error) {
      this.showAccountError(error.message);
    } finally {
      submit.disabled = false;
    }
  }

  showAccountError(message) {
    this.root.querySelector('.account-error').textContent = message;
  }

  updatePlayer(profile) {
    const drawer = this.accountDrawer;
    drawer.classList.toggle('has-player', Boolean(profile));
    const accountButton = this.root.querySelector('[data-command="account"]');
    accountButton.classList.toggle('has-player', Boolean(profile));
    accountButton.title = profile ? `${profile.displayName} profile` : 'Player profile';
    if (!profile) {
      this.showAccountError('');
      return;
    }
    const initials = profile.displayName
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('');
    this.root.querySelector('[data-player-avatar]').textContent = initials || 'AC';
    this.root.querySelector('[data-player-name]').textContent = profile.displayName;
    this.root.querySelector('[data-player-email]').textContent = profile.email;
    this.root.querySelector('[data-auth-form="rename"] [name="displayName"]').value = profile.displayName;
    const values = {
      bestTrips: profile.stats.bestTrips,
      bestWeek: profile.stats.bestWeek,
      totalTrips: profile.stats.totalTrips,
      gamesStarted: profile.stats.gamesStarted,
      citiesSaved: profile.stats.citiesSaved,
      playTime: `${Math.floor(profile.stats.playSeconds / 60)}m`
    };
    for (const [key, value] of Object.entries(values)) {
      this.root.querySelector(`[data-profile-stat="${key}"]`).textContent = value;
    }
    this.showAccountError('');
  }

  updateChallenge(challenge, scores = [], profile = null) {
    const mode = this.root.querySelector('[data-challenge-mode]');
    const seed = this.root.querySelector('[data-challenge-seed]');
    const note = this.root.querySelector('[data-challenge-note]');
    const list = this.root.querySelector('.challenge-ranking');
    const share = this.root.querySelector('[data-command="shareChallenge"]');
    share.disabled = !challenge;
    if (!challenge) {
      mode.textContent = 'NO ACTIVE CHALLENGE';
      seed.textContent = 'Select Daily or Weekly';
      note.textContent = 'Daily and weekly modes use shared deterministic city seeds.';
      list.innerHTML = '';
      return;
    }
    mode.textContent = `${challenge.mode.toUpperCase()} / ${challenge.level.toUpperCase()}`;
    seed.textContent = `Seed ${challenge.seed}`;
    const playerEntry = scores.find((score) => score.playerId === profile?.id);
    note.textContent = profile
      ? playerEntry ? `Personal best: rank ${playerEntry.rank}` : 'Finish this challenge to enter the local ranking.'
      : 'Sign in to record a personal challenge score.';
    list.innerHTML = scores.length
      ? scores.map((score) => `
          <li class="${score.playerId === profile?.id ? 'current-player' : ''}">
            <strong>${score.rank}</strong>
            <span><b>${escapeText(score.displayName)}</b><small>Week ${score.week} / ${score.avgTravel.toFixed(1)}s commute</small></span>
            <em>${score.trips}</em>
          </li>
        `).join('')
      : '<li class="challenge-empty"><span><b>No scores yet</b><small>Be the first local player on this seed.</small></span></li>';
  }

  focusFromMinimap(event, minimap) {
    const rect = minimap.getBoundingClientRect();
    const sim = this.game.sim;
    const padding = 10;
    const px = Math.max(0, Math.min(1, (event.clientX - rect.left - padding) / Math.max(1, rect.width - padding * 2)));
    const pz = Math.max(0, Math.min(1, (event.clientY - rect.top - padding) / Math.max(1, rect.height - padding * 2)));
    const x = sim.city.min + px * (sim.city.max - sim.city.min);
    const z = sim.city.min + pz * (sim.city.max - sim.city.min);
    this.game.renderer.focusGrid(x, z);
  }

  update(sim, activeTool, paused, timeScale = 0.35, replay = { active: false }) {
    const stats = sim.stats();
    const values = {
      population: stats.population.toLocaleString(),
      vehicles: stats.vehicles.toLocaleString(),
      congestion: `${stats.congestion}%`,
      avgTravel: `${stats.avgTravel.toFixed(1)}s`,
      trips: stats.trips.toLocaleString(),
      week: String(stats.week).padStart(2, '0')
    };
    for (const [key, value] of Object.entries(values)) {
      const target = this.root.querySelector(`[data-stat="${key}"]`);
      if (target) target.textContent = value;
    }
    for (const [key, value] of Object.entries(sim.resources)) {
      const target = this.root.querySelector(`[data-resource="${key}"]`);
      if (target) target.textContent = value;
    }

    const missions = sim.missionState();
    const catalog = sim.missionCatalogState?.();
    const activeMissionCount = missions.filter((mission) => !mission.complete).length;
    this.root.querySelector('[data-active-missions]').textContent = `${activeMissionCount} active`;
    const catalogCount = this.root.querySelector('[data-mission-catalog-count]');
    if (catalogCount && catalog) catalogCount.textContent = `${catalog.total}+ city ops`;
    this.root.querySelector('[data-mobile-mission-count]').textContent = activeMissionCount;
    const missionSignature = JSON.stringify(missions.map((mission) => [mission.id, mission.progress, mission.complete]));
    if (missionSignature !== this.missionSignature) {
      this.missionSignature = missionSignature;
      this.missionList.innerHTML = missions.map((mission) => {
        const percent = Math.min(100, Math.round((mission.progress / mission.target) * 100));
        const missionIcon = {
          'starter-trips': 'car',
          'smooth-flow': 'gauge',
          'city-link': 'waypoints'
        }[mission.id] ?? 'target';
        const rewardIcon = {
          roads: 'route',
          bridges: 'waves',
          tunnels: 'mountain',
          motorways: 'zap',
          lights: 'traffic-cone',
          roundabouts: 'circle-dot'
        }[mission.reward.key] ?? 'target';
        return `
          <article class="mission ${mission.complete ? 'complete' : ''}">
            <header>
              <span class="mission-icon" title="${mission.title}" aria-label="${mission.title}">
                <i data-lucide="${mission.complete ? 'check-circle-2' : missionIcon}"></i>
              </span>
              <em title="+${mission.reward.amount} ${mission.reward.key}" aria-label="+${mission.reward.amount} ${mission.reward.key}">
                <i data-lucide="${rewardIcon}"></i><b>+${mission.reward.amount}</b>
              </em>
            </header>
            <p>${mission.text}</p>
            <div class="mission-progress">
              <span><i style="width:${percent}%"></i></span>
              <small>${mission.progress}/${mission.target}</small>
            </div>
          </article>
        `;
      }).join('');
      createIcons({ icons: LUCIDE_ICONS, attrs: { 'aria-hidden': 'true' } });
    }
    const expansion = stats.expansionRequirements;
    const expansionLabel = expansion.missionsComplete
      ? `${stats.trips}/${expansion.trips} trips / ${sim.playerRoadTiles}/${expansion.roads} roads`
      : `${missions.filter((mission) => !mission.complete).length} missions remaining`;
    this.root.querySelector('[data-expansion-goal]').textContent = expansionLabel;
    this.root.querySelector('[data-expansion-progress]').style.width = `${Math.round(stats.expansionProgress * 100)}%`;

    const mode = MODES[sim.mode];
    const level = LEVELS[sim.level];
    this.root.querySelector('[data-mode-label]').textContent = mode?.label ?? sim.mode;
    this.root.querySelector('[data-level-label]').textContent = level?.label ?? sim.level;
    this.root.querySelector('[data-district]').textContent = String(stats.districtLevel).padStart(2, '0');
    this.modeSelect.value = sim.mode;
    this.mapSelect.value = sim.mapId;
    this.levelSelect.value = sim.level;
    this.root.querySelector('[data-map-description]').textContent =
      CITY_MAPS[sim.mapId]?.description ?? '';
    this.root.querySelector('[data-map-attribution]').hidden =
      CITY_MAPS[sim.mapId]?.source !== 'OpenStreetMap';
    this.root.querySelector('[data-level-description]').textContent = level?.description ?? '';
    this.root.querySelector('[data-tip]').textContent = sim.gameOver
      ? 'The city is overloaded. Start a new city or load your last save.'
      : stats.worstDemand > 8
        ? 'Demand is rising. Add alternate routes or improve the busiest intersections.'
        : 'Connect matching colors and serve every rooftop map pin before its ring expires.';
    this.drawMinimap(sim);
    this.updateTutorial(sim);
    this.updateOverloadWarnings(sim);
    this.updateReplay(replay);

    this.root.querySelectorAll('[data-tool]').forEach((button) => {
      button.classList.toggle('active', button.dataset.tool === activeTool);
    });
    this.root.querySelectorAll('[data-mobile-resource]').forEach((resource) => {
      resource.classList.toggle('active', resource.dataset.mobileResource === activeTool);
    });
    this.root.querySelector('[data-command="pause"]').classList.toggle('active', paused);
    this.root.querySelector('[data-command="speedSlow"]').classList.toggle('active', timeScale <= 0.35);
    this.root.querySelector('[data-command="speedNormal"]').classList.toggle('active', timeScale > 0.35 && timeScale < 1);
    this.root.querySelector('[data-command="speedFast"]').classList.toggle('active', timeScale >= 1);
    this.gameOver.classList.toggle('open', sim.gameOver);
    this.updateMultiplayer(this.game.multiplayer?.state?.());
  }

  updateMultiplayer(state) {
    if (!state || !this.multiplayerStatus) return;
    this.multiplayerStatus.textContent = state.status;
    this.multiplayerStatus.classList.toggle('online', state.connected);
    if (document.activeElement !== this.multiplayerRelay) this.multiplayerRelay.value = state.relayUrl;
    if (document.activeElement !== this.multiplayerRoom) this.multiplayerRoom.value = state.room;
    if (document.activeElement !== this.multiplayerName) this.multiplayerName.value = state.self.name;
    this.playerLegend.innerHTML = state.players.map((player) => `
      <span class="${player.id === state.self.id ? 'self' : ''}">
        <i style="background:${player.color}"></i>
        <b>${escapeText(player.name)}</b>
      </span>
    `).join('');
    this.friendCode.textContent = state.self.friendCode;
    this.friendList.innerHTML = state.friends.length
      ? state.friends.map((friend) => `
          <article>
            <span><b>${escapeText(friend.name)}</b><small>${escapeText(friend.code)}</small></span>
            <button type="button" data-friend-invite="${escapeText(friend.code)}">Invite</button>
            <button type="button" data-friend-remove="${escapeText(friend.code)}" aria-label="Remove ${escapeText(friend.name)}">x</button>
          </article>
        `).join('')
      : '<small>No friends saved yet.</small>';
  }

  updateOverloadWarnings(sim) {
    const warnings = sim.destinationWarnings();
    const alert = this.root.querySelector('.overload-alert');
    alert.classList.toggle('open', warnings.length > 0);
    this.root.querySelector('[data-overload-count]').textContent = warnings.length;
    const mobileCount = this.root.querySelector('[data-mobile-pressure-count]');
    mobileCount.textContent = warnings.length;
    mobileCount.classList.toggle('active', warnings.length > 0);
    const signature = JSON.stringify(warnings.map((warning) => [
      warning.id,
      Math.ceil(warning.remaining),
      warning.severity,
      warning.recovering,
      warning.failed
    ]));
    if (signature === this.overloadSignature) return;
    this.overloadSignature = signature;
    this.overloadList.innerHTML = warnings.slice(0, 3).map((warning) => `
      <div class="overload-item ${warning.severity}">
        <span aria-label="${warning.demand} arrivals required">
          <i style="background:${warningColor(warning.color)}"></i>${Array.from(
            { length: Math.min(8, warning.demand) },
            () => '<svg class="demand-pin" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>'
          ).join('')}
        </span>
        <strong>${warning.failed ? 'FAILED' : `${Math.ceil(warning.remaining)}s`}</strong>
      </div>
    `).join('');
  }

  updateReplay(replay) {
    this.root.querySelector('.game-shell').classList.toggle('replay-active', replay.active);
    this.replayPanel.classList.toggle('open', replay.active);
    if (replay.active) this.settingsDrawer.classList.remove('open');
    const openButton = this.root.querySelector('.replay-open');
    openButton.disabled = this.game.sim.replayEvents.length === 0;
    if (!replay.active) return;
    const event = replay.event;
    const title = event ? replayEventLabel(event) : 'City start';
    this.root.querySelector('[data-replay-title]').textContent = title;
    this.root.querySelector('[data-replay-time]').textContent = event
      ? `Week ${String(event.week).padStart(2, '0')} / ${event.time.toFixed(1)}s`
      : 'Week 01 / 0.0s';
    this.root.querySelector('[data-replay-position]').textContent = `${replay.index} / ${replay.total}`;
    this.root.querySelector('[data-replay-speed]').textContent = `${replay.speed}x`;
    const seek = this.root.querySelector('[data-replay-seek]');
    seek.max = String(replay.total);
    seek.value = String(replay.index);
    if (this.replayPlaying !== replay.playing) {
      this.replayPlaying = replay.playing;
      const playButton = this.root.querySelector('[data-command="replayPlay"]');
      playButton.innerHTML = `<i data-lucide="${replay.playing ? 'pause' : 'play'}"></i>`;
      playButton.setAttribute('aria-label', replay.playing ? 'Pause replay' : 'Play replay');
      createIcons({ icons: LUCIDE_ICONS, attrs: { 'aria-hidden': 'true' } });
    }
  }

  handleTutorial(action) {
    if (action === 'restart') {
      localStorage.removeItem('artery-city-tutorial');
      this.tutorialStep = 0;
      this.renderTutorial();
      this.settingsDrawer.classList.remove('open');
      return;
    }
    if (action === 'skip') {
      this.completeTutorial();
      return;
    }
    if (action === 'next' && this.tutorialStep === 0) {
      this.tutorialStep = 1;
      this.tutorialCameraBaseline = null;
      this.renderTutorial();
      return;
    }
    if (action === 'next' && [4, 5].includes(this.tutorialStep)) {
      this.tutorialStep += 1;
      this.renderTutorial();
      return;
    }
    if (action === 'next' && this.tutorialStep === 6) this.completeTutorial();
  }

  updateTutorial(sim) {
    const renderer = this.game.renderer;
    if (this.tutorialStep === 1 && renderer) {
      if (!this.tutorialCameraBaseline) {
        this.tutorialCameraBaseline = {
          yaw: renderer.cameraYaw,
          pitch: renderer.cameraPitch,
          viewSize: renderer.viewSize
        };
      }
      const changed = Math.abs(renderer.cameraYaw - this.tutorialCameraBaseline.yaw) > 0.08
        || Math.abs(renderer.cameraPitch - this.tutorialCameraBaseline.pitch) > 0.05
        || Math.abs(renderer.viewSize - this.tutorialCameraBaseline.viewSize) > 2;
      if (changed) {
        this.tutorialStep = 2;
        this.renderTutorial();
      }
    }
    if (this.tutorialStep === 2 && sim.playerRoadTiles > 0) {
      this.tutorialStep = 3;
      this.renderTutorial();
    }
    if (this.tutorialStep === 3 && sim.trips > 0) {
      this.tutorialStep = 4;
      this.renderTutorial();
    }
  }

  completeTutorial() {
    localStorage.setItem('artery-city-tutorial', 'complete');
    this.tutorialStep = -1;
    this.renderTutorial();
  }

  renderTutorial() {
    const steps = [
      {
        title: 'Welcome to Artery City',
        copy: 'Grow a voxel city by connecting matching homes and destinations before demand overwhelms the network.',
        action: 'Begin'
      },
      {
        title: 'Explore the 3D map',
        copy: 'Alt-drag to orbit, use the wheel to zoom, and middle-click or Shift-drag to pan.'
      },
      {
        title: 'Plant the first route',
        copy: 'Select roads and drag across voxel tiles between buildings of the same color.'
      },
      {
        title: 'Serve the first commute',
        copy: 'Finish the matching connection. A car must physically follow the road and reach its destination.'
      },
      {
        title: 'Drag infrastructure',
        copy: 'Drag a bridge onto water, a tunnel onto a mountain, an overbridge between road nodes, or a traffic tool onto a valid junction. Invalid previews turn red.',
        action: 'Next'
      },
      {
        title: 'Shape traffic flow',
        copy: 'Use lights and circular roundabouts at busy junctions. Right-click any placed road or upgrade to remove and refund it.',
        action: 'Next'
      },
      {
        title: 'Earn the next district',
        copy: 'Serve rooftop map pins, use time controls, choose weekly rewards, and finish every mission plus the road and trip targets before the map expands.',
        action: 'Finish'
      }
    ];
    const open = this.tutorialStep >= 0;
    this.tutorialPanel.classList.toggle('open', open);
    if (!open) {
      this.updateTutorialFocus();
      return;
    }
    const step = steps[this.tutorialStep];
    this.tutorialPanel.querySelector('[data-tutorial-title]').textContent = step.title;
    this.tutorialPanel.querySelector('[data-tutorial-copy]').textContent = step.copy;
    this.tutorialPanel.querySelector('.tutorial-progress').innerHTML = steps.map((_, index) => (
      `<i class="${index <= this.tutorialStep ? 'active' : ''}"></i>`
    )).join('');
    const action = this.tutorialPanel.querySelector('[data-tutorial="next"]');
    action.textContent = step.action ?? 'Waiting for city progress';
    action.hidden = !step.action;
    this.updateTutorialFocus();
  }

  updateTutorialFocus() {
    this.root.querySelectorAll('.tutorial-focus').forEach((element) => element.classList.remove('tutorial-focus'));
    const selector = {
      1: '.camera-stack',
      2: '.tool-stack',
      3: '.missions-panel',
      4: '.left-hud',
      5: '.tool-stack',
      6: '.missions-panel'
    }[this.tutorialStep];
    if (selector) this.root.querySelector(selector)?.classList.add('tutorial-focus');
  }

  drawMinimap(sim) {
    const renderer = this.game.renderer;
    const canvas = this.minimapCanvas;
    if (!renderer || !canvas) return;
    const ctx = canvas.getContext('2d');
    const width = canvas.width;
    const height = canvas.height;
    const padding = 18;
    const range = Math.max(1, sim.city.max - sim.city.min);
    const scaleX = (width - padding * 2) / range;
    const scaleZ = (height - padding * 2) / range;
    const mapX = (x) => padding + (x - sim.city.min) * scaleX;
    const mapZ = (z) => padding + (z - sim.city.min) * scaleZ;
    const cellW = Math.max(2, scaleX);
    const cellH = Math.max(2, scaleZ);

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#527758';
    ctx.fillRect(0, 0, width, height);

    const drawCells = (cells, color) => {
      ctx.fillStyle = color;
      for (const id of cells) {
        const [x, z] = id.split(',').map(Number);
        ctx.fillRect(mapX(x) - cellW / 2, mapZ(z) - cellH / 2, cellW + 1, cellH + 1);
      }
    };
    drawCells(sim.city.water, '#4d86a8');
    drawCells(sim.city.mountains, '#88867c');
    drawCells(sim.city.parks, '#69a974');

    ctx.lineCap = 'round';
    for (const edge of sim.graph.serialize()) {
      ctx.strokeStyle = edge.type === 'motorway' ? '#19272f' : edge.type === 'bridge' ? '#c18e50' : '#28343c';
      ctx.lineWidth = edge.type === 'motorway' ? 5 : 3;
      ctx.beginPath();
      ctx.moveTo(mapX(edge.a.x), mapZ(edge.a.z));
      ctx.lineTo(mapX(edge.b.x), mapZ(edge.b.z));
      ctx.stroke();
    }

    for (const building of sim.city.buildings) {
      ctx.fillStyle = building.color === 'white' ? '#f2f1e8' : ({
        red: '#dc4f56',
        blue: '#3b83c0',
        yellow: '#e5b945',
        green: '#54a56e',
        purple: '#8e64b8',
        orange: '#df7e3d',
        pink: '#d86ba6',
        black: '#28313d'
      }[building.color] ?? '#ffffff');
      const size = building.kind === 'destination' ? 7 : 5;
      ctx.fillRect(mapX(building.x) - size / 2, mapZ(building.z) - size / 2, size, size);
    }

    const centerX = renderer.cameraTarget.x / 4;
    const centerZ = renderer.cameraTarget.z / 4;
    canvas.dataset.cameraX = centerX.toFixed(2);
    canvas.dataset.cameraZ = centerZ.toFixed(2);
    const verticalWorld = 2 * renderer.viewSize * Math.tan(THREE_CAMERA_FOV_RADIANS / 2);
    const halfHeight = verticalWorld / 8;
    const halfWidth = halfHeight * (renderer.aspect ?? 1);
    ctx.strokeStyle = '#e9b949';
    ctx.lineWidth = 3;
    ctx.strokeRect(
      mapX(centerX - halfWidth),
      mapZ(centerZ - halfHeight),
      halfWidth * 2 * scaleX,
      halfHeight * 2 * scaleZ
    );
  }

  showRewards(choices, onPick) {
    this.rewardOptions.innerHTML = choices.map((choice, index) => `
      <button class="reward-card" data-index="${index}" type="button">
        <strong>${choice.label}</strong>
        <span>+${choice.amount}</span>
      </button>
    `).join('');
    this.rewardModal.classList.add('open');
    this.rewardOptions.onclick = (event) => {
      const card = event.target.closest('[data-index]');
      if (!card) return;
      this.rewardModal.classList.remove('open');
      onPick(choices[Number(card.dataset.index)]);
    };
  }

  message(text) {
    this.toast.textContent = text;
    this.toast.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.classList.remove('show'), 1900);
  }
}

function replayEventLabel(event) {
  const labels = {
    'road:add': `Built ${event.payload.type ?? 'road'}`,
    'road:remove': 'Removed road tile',
    'addon:place': `Placed ${event.payload.type}`,
    'addon:remove': `Removed ${event.payload.type}`,
    'reward:pick': `Selected ${event.payload.label ?? event.payload.key}`,
    'district:expand': `Unlocked district ${event.payload.level}`
  };
  return labels[event.type] ?? event.type;
}

function warningColor(color) {
  return {
    red: '#dc4f56',
    blue: '#3b83c0',
    yellow: '#e5b945',
    green: '#54a56e',
    purple: '#8e64b8',
    orange: '#df7e3d',
    pink: '#d86ba6',
    white: '#f2f1e8',
    black: '#28313d'
  }[color] ?? '#ffffff';
}

function escapeText(value) {
  const node = document.createElement('span');
  node.textContent = String(value);
  return node.innerHTML;
}
