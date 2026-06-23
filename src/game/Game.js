import { gsap } from 'gsap';
import { Renderer } from './Renderer.js';
import { Simulation } from '../simulation/Simulation.js';
import { UI } from '../ui/UI.js';
import { SaveSystem } from '../save/SaveSystem.js';
import { AudioSystem } from '../audio/AudioSystem.js';
import { PlayerSystem } from '../player/PlayerSystem.js';
import { CITY_MAPS } from '../maps/realCityMaps.js';
import { fetchOpenStreetMapCity } from '../maps/osmMapLoader.js';
import { MultiplayerClient } from '../multiplayer/MultiplayerClient.js';
import { UI_3D_ENABLED } from '../game/constants.js';

export class Game {
  constructor(root) {
    this.root = root;
    this.sim = new Simulation('classic');
    this.audio = new AudioSystem();
    this.playerSystem = new PlayerSystem();
    this.playerProfile = null;
    this.saveSystem = new SaveSystem();
    this.multiplayer = new MultiplayerClient(this);
    this.ui = new UI(root, this);
    this.renderer = new Renderer(this.ui.viewport, this.sim);
    // Integrate 3D UI if enabled
    if (UI_3D_ENABLED) {
      // Lazy import to avoid circular dependency issues
      import('../ui/ThreeUI.js').then(({ ThreeUI }) => {
        const threeUI = new ThreeUI(this.renderer, this.ui);
        this.renderer.addThreeUI(threeUI);
        // Hide traditional HUD panels for desktop
        this.ui.root.querySelectorAll('.hud-panel, .top-hud, .bottom-hud, .mobile-hud-dock').forEach(el => {
          el.style.display = 'none';
        });
      });
    }
    this.tool = 'road';
    this.paused = false;
    this.timeScale = 0.35;
    this.dragStart = null;
    this.dragPath = [];
    this.overbridgeEdit = null;
    this.panStart = null;
    this.orbitStart = null;
    this.assetDrag = null;
    this.completedMissionIds = new Set();
    this.lastCityRevision = this.sim.cityRevision;
    this.lastDistrictLevel = this.sim.districtLevel;
    this.lastRewardWeek = 0;
    this.lastAutoSave = 0;
    this.lastProfileSync = 0;
    this.lastTrackedTrips = 0;
    this.challengeRecorded = false;
    this.replay = {
      active: false,
      index: 0,
      total: 0,
      playing: false,
      speed: 1,
      accumulator: 0,
      view: null,
      frame: null,
      wasPaused: false
    };
    this.bindInput();
  }

  start() {
    this.renderer.refreshStatic();
    this.renderer.fitCity();
    this.last = performance.now();
    requestAnimationFrame((time) => this.frame(time));
    this.ui.message('Drag from one grid point to another to build roads.');
    this.initializePlayer();
  }

  async initializePlayer() {
    try {
      this.playerProfile = await this.playerSystem.restoreSession();
      this.ui.updatePlayer(this.playerProfile);
      await this.refreshChallengeBoard();
    } catch {
      this.ui.updatePlayer(null);
      this.ui.updateChallenge(this.challengeIdentity(), [], null);
    }
  }

  bindInput() {
    const canvas = this.renderer.renderer.domElement;
    this.root.addEventListener('pointerdown', () => this.audio.unlock(), { once: true });
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      this.renderer.zoom(event.deltaY > 0 ? 1.12 : 0.88, event);
    }, { passive: false });
    canvas.addEventListener('dragover', (event) => this.updateAssetDrag(event));
    canvas.addEventListener('drop', (event) => this.dropAsset(event));
    canvas.addEventListener('dragleave', (event) => {
      if (!canvas.contains(event.relatedTarget)) this.clearAssetDragPreview();
    });
    canvas.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      this.audio.unlock();
      this.audio.blip(260);
      this.ui.closeMobilePanels();
      if (this.replay.active && event.button !== 1 && !event.shiftKey && !event.altKey) return;
      if (event.button === 2) {
        this.clearRoadTileAtPointer(event);
        return;
      }
      if (event.altKey) {
        this.orbitStart = { x: event.clientX, y: event.clientY };
        canvas.setPointerCapture(event.pointerId);
        return;
      }
      if (event.button === 1 || event.shiftKey) {
        this.panStart = { x: event.clientX, y: event.clientY };
        canvas.setPointerCapture(event.pointerId);
        return;
      }
      if (this.tool === 'motorway') {
        const endpoint = this.sim.findMotorwayEndpointNear(this.renderer.gridFloatFromEvent(event));
        if (endpoint) {
          this.overbridgeEdit = endpoint;
          this.dragStart = { ...endpoint.moving };
          this.dragPath = endpoint.endpoint === 'a'
            ? [{ ...endpoint.moving }, { ...endpoint.fixed }]
            : [{ ...endpoint.fixed }, { ...endpoint.moving }];
          this.renderer.setMotorwayPreview(this.dragPath[0], this.dragPath[1], true);
          canvas.classList.add('overbridge-editing');
          canvas.setPointerCapture(event.pointerId);
          return;
        }
      }
      this.dragStart = this.roadPointFromEvent(event);
      this.dragPath = this.dragStart ? [this.dragStart] : [];
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove', (event) => {
      if (this.orbitStart) {
        this.renderer.rotateBy(
          (event.clientX - this.orbitStart.x) * -0.008,
          (event.clientY - this.orbitStart.y) * 0.006
        );
        this.orbitStart = { x: event.clientX, y: event.clientY };
        return;
      }
      if (this.panStart) {
        const scale = this.renderer.viewSize / Math.max(1, canvas.clientHeight);
        this.renderer.panBy(-(event.clientX - this.panStart.x) * scale, -(event.clientY - this.panStart.y) * scale);
        this.panStart = { x: event.clientX, y: event.clientY };
        return;
      }
      if (!this.dragStart) {
        const endpoint = this.tool === 'motorway'
          ? this.sim.findMotorwayEndpointNear(this.renderer.gridFloatFromEvent(event))
          : null;
        canvas.classList.toggle('overbridge-endpoint-hover', Boolean(endpoint));
        return;
      }
      const point = this.roadPointFromEvent(event);
      if (this.overbridgeEdit) {
        if (!point) return;
        this.dragPath = this.overbridgeEdit.endpoint === 'a'
          ? [point, this.overbridgeEdit.fixed]
          : [this.overbridgeEdit.fixed, point];
        const valid = this.sim.validateMotorwayMove(this.overbridgeEdit, point).ok;
        this.renderer.setMotorwayPreview(this.dragPath[0], this.dragPath[1], valid);
        return;
      }
      if (this.tool === 'motorway') this.dragPath = point ? [this.dragStart, point] : [this.dragStart];
      else this.extendDragPath(point);
      const type = this.selectedRoadType();
      const valid = this.tool === 'delete'
        || (this.dragPath.length > 1 && this.sim.validateRoadPath(this.dragPath, type).ok);
      if (this.tool === 'motorway') {
        this.renderer.setMotorwayPreview(this.dragPath[0], this.dragPath.at(-1), valid);
      } else {
        this.renderer.setPreviewPath(this.dragPath, valid);
      }
    });
    canvas.addEventListener('pointerup', (event) => {
      if (event.button === 2) return;
      if (this.orbitStart) {
        this.orbitStart = null;
        if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
        return;
      }
      if (this.panStart) {
        this.panStart = null;
        if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
        return;
      }
      const rawEnd = this.roadPointFromEvent(event);
      const rawPoint = this.renderer.gridFloatFromEvent(event);
      if (this.overbridgeEdit) {
        const result = this.sim.moveMotorwayEndpoint(this.overbridgeEdit, rawEnd);
        this.ui.message(result.ok
          ? (result.motorwayMoved ? 'Overbridge endpoint reconnected.' : 'Overbridge endpoint unchanged.')
          : result.reason);
        if (result.ok) this.renderer.refreshStatic();
      } else if (this.tool === 'motorway') {
        this.dragPath = rawEnd ? [this.dragStart, rawEnd] : [this.dragStart];
      }
      else this.extendDragPath(rawEnd);
      if (!this.overbridgeEdit) {
        if (this.tool === 'delete' && this.dragPath.length < 2) {
          this.clearPlacedElementAtPoint(rawPoint);
        } else if (this.tool === 'bridges' || this.tool === 'tunnels') {
          this.commitTerrainResource(rawEnd, this.tool === 'bridges' ? 'bridge' : 'tunnel');
        } else if (this.tool === 'light' || this.tool === 'roundabout') this.commitAddon(rawEnd);
        else this.commitPath(this.dragPath);
      }
      this.overbridgeEdit = null;
      this.dragStart = null;
      this.dragPath = [];
      this.renderer.setPreviewPath([]);
      canvas.classList.remove('overbridge-editing');
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    });
    window.addEventListener('keydown', (event) => {
      if (event.key === ' ') this.command('pause');
      if (event.key === 'r') this.setTool('road');
      if (event.key === 'a') this.setTool('arterial');
      if (event.key === 'x') this.setTool('delete');
      if (event.key === 'b' || event.key === 'm') this.setTool('motorway');
      if (event.key === 'l') this.setTool('light');
    if (event.key === 'o') this.setTool('roundabout');
      if (event.key === '1') this.command('speedSlow');
      if (event.key === '2') this.command('speedNormal');
      if (event.key === '3') this.command('speedFast');
      if (event.key.toLowerCase() === 'q') this.command('rotateLeft');
      if (event.key.toLowerCase() === 'e') this.command('rotateRight');
    });
  }

  normalizeEnd(start, rawEnd) {
    if (!start || !rawEnd) return null;
    const dx = Math.abs(rawEnd.x - start.x);
    const dz = Math.abs(rawEnd.z - start.z);
    return dx > dz ? { x: rawEnd.x, z: start.z } : { x: start.x, z: rawEnd.z };
  }

  beginAssetDrag(asset) {
    this.assetDrag = { asset, path: [], crossing: null };
  }

  cancelAssetDrag() {
    this.clearAssetDragPreview();
    this.assetDrag = null;
  }

  updateAssetDrag(event) {
    if (!this.assetDrag) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    this.ui.viewport.classList.add('asset-drag-over');
    const point = this.roadPointFromEvent(event);
    if (!point) return;
    if (['road', 'arterial', 'motorway', 'delete'].includes(this.assetDrag.asset)) {
      if (!this.assetDrag.path.length) this.assetDrag.path.push(point);
      else if (this.assetDrag.asset === 'motorway') this.assetDrag.path = [this.assetDrag.path[0], point];
      else {
        const previousPath = this.dragPath;
        this.dragPath = this.assetDrag.path;
        this.extendDragPath(point);
        this.assetDrag.path = this.dragPath;
        this.dragPath = previousPath;
      }
      const type = this.assetDrag.asset === 'motorway'
        ? 'motorway'
        : this.assetDrag.asset === 'arterial' ? 'arterial' : 'road';
      const valid = this.assetDrag.asset === 'delete'
        || (this.assetDrag.path.length > 1 && this.sim.validateRoadPath(this.assetDrag.path, type).ok);
      if (this.assetDrag.asset === 'motorway') {
        this.renderer.setMotorwayPreview(this.assetDrag.path[0], this.assetDrag.path.at(-1), valid);
      } else {
        this.renderer.setPreviewPath(this.assetDrag.path, valid);
      }
      return;
    }
    if (['bridges', 'tunnels'].includes(this.assetDrag.asset)) {
      const kind = this.assetDrag.asset === 'bridges' ? 'bridge' : 'tunnel';
      this.assetDrag.crossing = this.sim.inferTerrainCrossing(point, kind);
      const crossing = this.assetDrag.crossing;
      this.renderer.setPreviewPath(
        crossing.ok ? this.straightPath(crossing.start, crossing.end) : [],
        crossing.ok
      );
    }
  }

  straightPath(start, end) {
    const path = [{ ...start }];
    const length = Math.max(Math.abs(end.x - start.x), Math.abs(end.z - start.z));
    const dx = Math.sign(end.x - start.x);
    const dz = Math.sign(end.z - start.z);
    for (let step = 1; step <= length; step += 1) {
      path.push({ x: start.x + dx * step, z: start.z + dz * step });
    }
    return path;
  }

  dropAsset(event) {
    if (!this.assetDrag) return;
    event.preventDefault();
    const { asset, path, crossing } = this.assetDrag;
    const point = this.renderer.gridFromEvent(event);
    if (['road', 'arterial', 'motorway', 'delete'].includes(asset)) {
      const previousTool = this.tool;
      this.tool = asset;
      this.commitPath(path);
      this.tool = previousTool;
    } else if (asset === 'light' || asset === 'roundabout') {
      const result = this.sim.placeAddon(point, asset, { ownerId: this.multiplayer.player.id });
      this.ui.message(result.ok ? `${asset === 'light' ? 'Traffic light' : 'Roundabout'} placed.` : result.reason);
      if (result.ok) {
        this.renderer.refreshStatic();
        this.multiplayer.broadcast({ kind: 'addon:place', point: { x: point.x, z: point.z }, addonType: asset });
      }
    } else if (asset === 'bridges' || asset === 'tunnels') {
      if (!crossing?.ok) {
        this.ui.message(crossing?.reason ?? 'No valid crossing found.');
      } else {
        const result = this.sim.addRoadSegment(crossing.start, crossing.end, 'road', false, { ownerId: this.multiplayer.player.id });
        this.ui.message(result.ok ? this.roadPlacementMessage('road', result) : result.reason);
        if (result.ok) {
          this.renderer.refreshStatic();
          this.multiplayer.broadcast({ kind: 'road:add', points: [crossing.start, crossing.end], roadType: 'road' });
        }
      }
    }
    this.cancelAssetDrag();
  }

  clearAssetDragPreview() {
    this.ui.viewport.classList.remove('asset-drag-over');
    this.renderer.setPreviewPath([]);
  }

  extendDragPath(target) {
    if (!target || !this.dragPath.length) return;
    const current = this.dragPath[this.dragPath.length - 1];
    if (current.x === target.x && current.z === target.z) return;
    const existingIndex = this.dragPath.findIndex((point) => point.x === target.x && point.z === target.z);
    if (existingIndex >= 0) this.dragPath = this.dragPath.slice(0, existingIndex + 1);
    else this.dragPath.push(target);
  }

  roadPointFromEvent(event) {
    const floating = this.renderer.gridFloatFromEvent(event);
    return this.sim.findRoadConnectionNear(floating) ?? this.renderer.gridFromEvent(event);
  }

  roadPlacementMessage(type, result) {
    const infrastructure = [
      result.bridgesUsed ? `${result.bridgesUsed} bridge${result.bridgesUsed === 1 ? '' : 's'}` : '',
      result.tunnelsUsed ? `${result.tunnelsUsed} tunnel${result.tunnelsUsed === 1 ? '' : 's'}` : ''
    ].filter(Boolean);
    const route = type === 'road' ? 'Road' : `${type[0].toUpperCase()}${type.slice(1)}`;
    if (result.motorwayPlaced) return 'Overbridge connected.';
    return infrastructure.length
      ? `${route} connected using ${infrastructure.join(' and ')}.`
      : `${route} connected.`;
  }

  selectedRoadType() {
    return this.tool === 'motorway' ? 'motorway' : this.tool === 'arterial' ? 'arterial' : 'road';
  }

  commitPath(path) {
    const uniqueSteps = (path ?? []).filter((point, index, points) => (
      index === 0 || point.x !== points[index - 1].x || point.z !== points[index - 1].z
    ));
    if (uniqueSteps.length < 2) return;
    if (this.tool === 'delete') {
      for (let i = 1; i < uniqueSteps.length; i += 1) {
        this.sim.removeRoadSegment(uniqueSteps[i - 1], uniqueSteps[i]);
      }
      this.ui.message('Road path removed.');
      this.renderer.refreshStatic();
      this.multiplayer.broadcast({ kind: 'road:remove-path', points: uniqueSteps.map((point) => ({ ...point })) });
      return;
    }

    const type = this.selectedRoadType();
    const result = this.sim.addRoadPath(uniqueSteps, type, false, false, { ownerId: this.multiplayer.player.id });
    if (!result.ok) {
      this.audio.blip(150);
      this.ui.message(result.reason);
      this.renderer.refreshStatic();
      return;
    }
    this.audio.blip(520);
    this.ui.message(result.roadsUsed > 0 || result.motorwayPlaced
      ? this.roadPlacementMessage(type, result)
      : 'That route is already connected.');
    this.renderer.refreshStatic();
    this.multiplayer.broadcast({ kind: 'road:add', points: uniqueSteps.map((point) => ({ ...point })), roadType: type });
  }

  clearRoadTileAtPointer(event) {
    const point = this.renderer.gridFloatFromEvent(event);
    this.clearPlacedElementAtPoint(point);
  }

  clearPlacedElementAtPoint(point) {
    const result = this.sim.removePlacedElementNear(point);
    if (result.ok) {
      this.audio.blip(220);
      const label = {
        light: 'Traffic light',
        roundabout: 'Roundabout',
        motorway: 'Overbridge',
        bridge: 'Bridge tile',
        tunnel: 'Tunnel tile',
        arterial: 'High-capacity road tile',
        road: 'Road tile'
      }[result.kind] ?? 'Placed element';
      this.ui.message(`${label} removed.`);
      this.renderer.refreshStatic();
      this.multiplayer.broadcast({ kind: 'placed:remove', point: { x: point.x, z: point.z } });
      return;
    }
    this.audio.blip(150);
    this.ui.message(result.reason);
  }

  commitAddon(point) {
    if (!point) return;
    const result = this.sim.placeAddon(point, this.tool, { ownerId: this.multiplayer.player.id });
    if (result.ok) {
      this.audio.blip(this.tool === 'roundabout' ? 620 : 480);
      this.ui.message(this.tool === 'roundabout' ? 'Roundabout placed.' : 'Traffic light placed.');
      this.renderer.refreshStatic();
      this.multiplayer.broadcast({ kind: 'addon:place', point: { x: point.x, z: point.z }, addonType: this.tool });
      return;
    }
    this.audio.blip(150);
    this.ui.message(result.reason);
  }

  commitTerrainResource(point, kind) {
    if (!point) return;
    const crossing = this.sim.inferTerrainCrossing(point, kind);
    if (!crossing.ok) {
      this.audio.blip(150);
      this.ui.message(crossing.reason);
      return;
    }
    const result = this.sim.addRoadSegment(crossing.start, crossing.end, 'road', false, { ownerId: this.multiplayer.player.id });
    if (!result.ok) {
      this.audio.blip(150);
      this.ui.message(result.reason);
      return;
    }
    this.audio.blip(520);
    this.ui.message(this.roadPlacementMessage('road', result));
    this.renderer.refreshStatic();
    this.multiplayer.broadcast({ kind: 'road:add', points: [crossing.start, crossing.end], roadType: 'road' });
  }

  setTool(tool) {
    if (this.replay.active) {
      this.ui.message('Exit replay before editing the city.');
      return;
    }
    this.tool = tool;
    this.ui.update(this.sim, this.tool, this.paused, this.timeScale);
  }

  async command(command) {
    if (command === 'replay') {
      if (this.replay.active) this.exitReplay();
      else this.enterReplay();
      return;
    }
    if (command === 'replayPlay') {
      if (!this.replay.active) return;
      if (this.replay.index >= this.replay.total) this.seekReplay(0);
      this.replay.playing = !this.replay.playing;
      this.replay.accumulator = 0;
      return;
    }
    if (command === 'replayBack') {
      this.replay.playing = false;
      this.seekReplay(this.replay.index - 1);
      return;
    }
    if (command === 'replayForward') {
      this.replay.playing = false;
      this.seekReplay(this.replay.index + 1);
      return;
    }
    if (command === 'replaySpeed') {
      this.replay.speed = this.replay.speed >= 4 ? 1 : this.replay.speed * 2;
      this.replay.accumulator = 0;
      return;
    }
    if (command === 'pause') {
      if (this.replay.active) {
        this.command('replayPlay');
        return;
      }
      this.paused = !this.paused;
      this.ui.message(this.paused ? 'Paused.' : 'Running.');
      return;
    }
    if (command === 'zoomIn') {
      this.renderer.zoom(0.82);
      return;
    }
    if (command === 'zoomOut') {
      this.renderer.zoom(1.18);
      return;
    }
    if (command === 'fit') {
      this.renderer.fitCity();
      return;
    }
    if (command === 'rotateLeft') {
      this.renderer.rotateBy(-Math.PI / 8);
      return;
    }
    if (command === 'rotateRight') {
      this.renderer.rotateBy(Math.PI / 8);
      return;
    }
    if (command === 'resetView') {
      this.renderer.resetView();
      return;
    }
    if (command === 'speedSlow') {
      this.timeScale = 0.35;
      this.ui.message('Day pass slowed.');
      return;
    }
    if (command === 'speedNormal') {
      this.timeScale = 0.65;
      this.ui.message('Day pass set to normal.');
      return;
    }
    if (command === 'speedFast') {
      this.timeScale = 1;
      this.ui.message('Day pass sped up.');
      return;
    }
    if (command === 'save') {
      await this.saveSystem.save('autoslot', this.sim.snapshot());
      await this.syncPlayerProgress({ citiesSaved: 1 });
      this.ui.message('Saved.');
      return;
    }
    if (command === 'load') {
      if (this.replay.active) this.exitReplay();
      const snapshot = await this.saveSystem.load('autoslot');
      if (!snapshot) {
        this.ui.message('No save found.');
        return;
      }
      this.sim.load(snapshot);
      this.renderer.sim = this.sim;
      this.renderer.refreshStatic();
      this.renderer.fitCity();
      this.lastCityRevision = this.sim.cityRevision;
      this.lastDistrictLevel = this.sim.districtLevel;
      this.lastTrackedTrips = this.sim.trips;
      this.challengeRecorded = false;
      this.refreshChallengeBoard();
      this.ui.message('Loaded.');
      return;
    }
    if (command === 'new') this.newGame(this.sim.mode, this.sim.level, this.sim.mapId);
  }

  newGame(mode, level = this.sim.level, mapId = this.sim.mapId) {
    if (this.replay.active) this.exitReplay();
    this.sim = new Simulation(mode, level, mapId);
    this.renderer.sim = this.sim;
    this.renderer.refreshStatic();
    this.renderer.fitCity();
    this.lastCityRevision = this.sim.cityRevision;
    this.lastDistrictLevel = this.sim.districtLevel;
    this.completedMissionIds.clear();
    this.lastRewardWeek = 0;
    this.lastTrackedTrips = 0;
    this.challengeRecorded = false;
    this.paused = false;
    this.timeScale = 0.35;
    this.ui.message(
      CITY_MAPS[mapId]?.source === 'OpenStreetMap'
        ? `${this.sim.city.mapName} OpenStreetMap snapshot loaded.`
        : `${this.sim.city.mapName ?? 'City'} generated.`
    );
    this.syncPlayerProgress({ gamesStarted: 1 });
    this.refreshChallengeBoard();
    if (CITY_MAPS[mapId]?.source === 'OpenStreetMap') {
      this.refreshOpenStreetMapCity(this.sim, mode, level, mapId);
    }
    return this.sim;
  }

  applyMultiplayerSnapshot(snapshot, sourceName = 'teammate') {
    if (!snapshot?.city?.buildings) return false;
    if (this.replay.active) this.exitReplay();
    this.sim.load(snapshot);
    this.renderer.sim = this.sim;
    this.renderer.refreshStatic();
    this.renderer.fitCity();
    this.lastCityRevision = this.sim.cityRevision;
    this.lastDistrictLevel = this.sim.districtLevel;
    this.lastTrackedTrips = this.sim.trips;
    this.challengeRecorded = false;
    this.multiplayer?.notify();
    this.refreshChallengeBoard();
    this.ui.message(`Joined ${sourceName}'s shared city.`);
    return true;
  }

  async refreshOpenStreetMapCity(targetSimulation, mode, level, mapId) {
    try {
      const city = await fetchOpenStreetMapCity(mapId, level);
      if (this.sim !== targetSimulation || this.sim.mode !== mode || this.sim.mapId !== mapId) return;
      this.sim.replaceCity(city);
      this.renderer.sim = this.sim;
      this.renderer.refreshStatic();
      this.renderer.fitCity();
      this.lastCityRevision = this.sim.cityRevision;
      this.ui.message(`${city.mapName} refreshed from OpenStreetMap.`);
    } catch {
      if (this.sim === targetSimulation) {
        this.ui.message(`${this.sim.city.mapName} is using its bundled OpenStreetMap snapshot.`);
      }
    }
  }

  async registerPlayer(data) {
    this.playerProfile = await this.playerSystem.register(data);
    this.lastTrackedTrips = this.sim.trips;
    this.ui.updatePlayer(this.playerProfile);
    await this.refreshChallengeBoard();
    return this.playerProfile;
  }

  async signInPlayer(data) {
    this.playerProfile = await this.playerSystem.signIn(data);
    this.lastTrackedTrips = this.sim.trips;
    this.ui.updatePlayer(this.playerProfile);
    await this.refreshChallengeBoard();
    return this.playerProfile;
  }

  signOutPlayer() {
    this.playerSystem.signOut();
    this.playerProfile = null;
    this.ui.updatePlayer(null);
    this.ui.message('Signed out.');
    this.refreshChallengeBoard();
  }

  async renamePlayer(displayName) {
    this.playerProfile = await this.playerSystem.rename(displayName);
    this.ui.updatePlayer(this.playerProfile);
    await this.refreshChallengeBoard();
    return this.playerProfile;
  }

  challengeIdentity() {
    if (!['daily', 'weekly'].includes(this.sim.mode)) return null;
    return {
      id: `${this.sim.mode}:${this.sim.seed}:${this.sim.level}:${this.sim.mapId}`,
      mode: this.sim.mode,
      seed: this.sim.seed,
      level: this.sim.level,
      mapId: this.sim.mapId
    };
  }

  async recordChallengeResult() {
    const challenge = this.challengeIdentity();
    if (!challenge || this.challengeRecorded || !this.playerProfile) return null;
    this.challengeRecorded = true;
    const stats = this.sim.stats();
    const result = await this.playerSystem.recordChallengeResult({
      challengeId: challenge.id,
      mode: challenge.mode,
      seed: challenge.seed,
      level: challenge.level,
      trips: stats.trips,
      week: stats.week,
      avgTravel: stats.avgTravel
    });
    await this.refreshChallengeBoard();
    return result;
  }

  async refreshChallengeBoard() {
    const challenge = this.challengeIdentity();
    const scores = challenge
      ? await this.playerSystem.challengeLeaderboard(challenge.id)
      : [];
    this.ui.updateChallenge(challenge, scores, this.playerProfile);
    return scores;
  }

  async shareChallenge() {
    const challenge = this.challengeIdentity();
    if (!challenge) {
      this.ui.message('Select Daily or Weekly mode to share a challenge.');
      return;
    }
    const text = `Artery City ${challenge.mode} challenge / seed ${challenge.seed} / ${challenge.level}`;
    try {
      await navigator.clipboard.writeText(text);
      this.ui.message('Challenge seed copied.');
    } catch {
      this.ui.message(text);
    }
  }

  async syncPlayerProgress(extra = {}) {
    if (!this.playerProfile) return;
    const tripDelta = Math.max(0, this.sim.trips - this.lastTrackedTrips);
    this.lastTrackedTrips = this.sim.trips;
    if (tripDelta > 0) await this.playerSystem.recordCompletedTrips(tripDelta);
    this.playerProfile = await this.playerSystem.recordProgress({
      trips: this.sim.trips,
      week: this.sim.week,
      ...extra
    });
    this.ui.updatePlayer(this.playerProfile);
  }

  enterReplay() {
    const total = this.sim.replayEvents.length;
    if (total === 0) {
      this.ui.message('Build or edit the city before opening replay.');
      return;
    }
    this.replay.active = true;
    this.replay.total = total;
    this.replay.index = total;
    this.replay.playing = false;
    this.replay.speed = 1;
    this.replay.accumulator = 0;
    this.replay.wasPaused = this.paused;
    this.paused = true;
    this.seekReplay(total);
    this.ui.message('Replay opened. Your live city is paused.');
  }

  seekReplay(index) {
    if (!this.replay.active) return;
    const nextIndex = Math.max(0, Math.min(this.replay.total, Number(index) || 0));
    const { view, frame } = this.sim.createReplayView(nextIndex);
    this.replay.index = nextIndex;
    this.replay.view = view;
    this.replay.frame = frame;
    this.renderer.sim = view;
    this.renderer.refreshStatic();
  }

  exitReplay() {
    if (!this.replay.active) return;
    this.replay.active = false;
    this.replay.playing = false;
    this.replay.view = null;
    this.replay.frame = null;
    this.renderer.sim = this.sim;
    this.renderer.refreshStatic();
    this.paused = this.replay.wasPaused;
    this.ui.message('Returned to the live city.');
  }

  replayState() {
    return {
      active: this.replay.active,
      index: this.replay.index,
      total: this.replay.total,
      playing: this.replay.playing,
      speed: this.replay.speed,
      event: this.replay.frame?.event ?? null
    };
  }

  async frame(time) {
    const dt = Math.min(0.08, (time - this.last) / 1000);
    this.last = time;
    if (this.replay.active && this.replay.playing) {
      this.replay.accumulator += dt * this.replay.speed;
      while (this.replay.accumulator >= 0.5 && this.replay.playing) {
        this.replay.accumulator -= 0.5;
        if (this.replay.index >= this.replay.total) {
          this.replay.playing = false;
        } else {
          this.seekReplay(this.replay.index + 1);
        }
      }
    } else if (!this.paused) {
      this.sim.update(dt * this.timeScale);
    }
    if (this.sim.gameOver && !this.challengeRecorded && this.playerProfile) {
      this.recordChallengeResult().catch(() => {});
    }
    if (this.sim.cityRevision !== this.lastCityRevision) {
      this.lastCityRevision = this.sim.cityRevision;
      this.renderer.refreshStatic();
      if (this.sim.districtLevel !== this.lastDistrictLevel) {
        this.lastDistrictLevel = this.sim.districtLevel;
        this.renderer.fitCity();
        this.ui.message(`District ${this.sim.districtLevel} unlocked.`);
      }
    }
    this.showMissionCompletions();
    if (this.sim.pausedForReward && this.lastRewardWeek !== this.sim.week) {
      this.lastRewardWeek = this.sim.week;
      this.renderer.refreshStatic();
      this.ui.showRewards(this.sim.rewardChoices(), (reward) => {
        this.sim.applyReward(reward);
        this.ui.message(`${reward.label} added.`);
      });
      gsap.fromTo('.dialog', { y: 18, opacity: 0 }, { y: 0, opacity: 1, duration: 0.22, ease: 'power2.out' });
    }
    if (!this.replay.active && time - this.lastAutoSave > 15000) {
      this.lastAutoSave = time;
      this.saveSystem.save('autoslot', this.sim.snapshot()).catch(() => {});
    }
    if (!this.replay.active && time - this.lastProfileSync > 30000) {
      this.lastProfileSync = time;
      this.syncPlayerProgress({ playSeconds: 30 }).catch(() => {});
    }
    this.ui.update(this.sim, this.tool, this.paused, this.timeScale, this.replayState());
    this.audio.update(this.sim.stats(), this.paused, this.replay.active);
    this.renderer.render();
    requestAnimationFrame((next) => this.frame(next));
  }

  showMissionCompletions() {
    for (const mission of this.sim.missionState()) {
      if (mission.complete && !this.completedMissionIds.has(mission.id)) {
        this.completedMissionIds.add(mission.id);
        this.ui.message(`Mission complete: ${mission.title}`);
      }
    }
  }
}
