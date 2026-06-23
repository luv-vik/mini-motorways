import { COLOR_NAMES, DESTINATION_TYPES, LEVELS, MODES } from '../game/constants.js';
import { generateCity } from '../maps/cityGenerator.js';
import { RoadGraph } from '../traffic/RoadGraph.js';
import { findPath } from '../traffic/pathfinding.js';
import { Random, hashSeed } from '../core/random.js';
import { distance, key } from '../core/math.js';
import { CITY_MISSION_CATALOG } from './missionCatalog.js';

export class Simulation {
  constructor(mode = 'classic', level = 'level1', mapId = 'procedural') {
    this.mode = mode;
    this.config = MODES[mode];
    this.level = LEVELS[level] ? level : 'level1';
    this.levelConfig = LEVELS[this.level];
    this.mapId = mapId;
    this.seed = this.resolveSeed(mode);
    this.random = new Random(this.seed);
    this.graph = new RoadGraph();
    this.vehiclePool = [];
    this.reset();
  }

  resolveSeed(mode) {
    const now = new Date();
    if (MODES[mode]?.dailySeed) return hashSeed(now.toISOString().slice(0, 10));
    if (MODES[mode]?.weeklySeed) {
      const first = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
      const week = Math.ceil((((now - first) / 86400000) + first.getUTCDay() + 1) / 7);
      return hashSeed(`${now.getUTCFullYear()}-${week}`);
    }
    return hashSeed(`${mode}-${Date.now()}`);
  }

  reset() {
    for (const vehicle of this.vehicles ?? []) this.recycleVehicle(vehicle);
    this.week = 1;
    this.time = 0;
    this.weekProgress = 0;
    this.trips = 0;
    this.totalTravelTime = 0;
    this.playerRoadTiles = 0;
    this.districtLevel = 1;
    this.cityRevision = 1;
    this.nextExpansionRoads = 55;
    this.nextExpansionTrips = 45;
    this.gameOver = false;
    this.pausedForReward = false;
    this.replayEvents = [];
    this.replaySequence = 0;
    this.resources = this.startingResources();
    this.vehicles = [];
    this.roadAddons = new Map();
    this.addonOwners = new Map();
    this.crossings = new Map();
    this.edgeCrossings = new Map();
    this.trafficSignals = new Map();
    this.junctionLocks = new Map();
    this.crossingSequence = 0;
    this.missionCatalog = CITY_MISSION_CATALOG;
    this.missions = this.createMissions();
    this.city = generateCity(this.seed, this.week, 16, this.level, this.mapId);
    this.mapId = this.city.mapId ?? 'procedural';
    this.graph.load(this.city.starterRoads ?? []);
    this.roadAddons = new Map(this.city.starterAddons ?? []);
    this.addonOwners = new Map();
  }

  replaceCity(city) {
    for (const vehicle of this.vehicles) this.recycleVehicle(vehicle);
    this.vehicles = [];
    this.city = {
      ...city,
      buildings: city.buildings.map((building) => ({ ...building })),
      water: new Set(city.water ?? []),
      mountains: new Set(city.mountains ?? []),
      parks: new Set(city.parks ?? [])
    };
    this.mapId = city.mapId ?? this.mapId;
    this.seed = city.seed ?? this.seed;
    this.random = new Random(this.seed);
    this.graph.load(city.starterRoads ?? []);
    this.roadAddons = new Map(city.starterAddons ?? []);
    this.addonOwners = new Map();
    this.crossings = new Map();
    this.edgeCrossings = new Map();
    this.trafficSignals = new Map();
    this.junctionLocks = new Map();
    this.cityRevision += 1;
  }

  startingResources() {
    if (this.mode === 'sandbox') return { ...this.config.resources };
    const resources = { ...this.config.resources };
    for (const [key, amount] of Object.entries(this.levelConfig.resourceBonus)) {
      resources[key] = Math.max(0, (resources[key] ?? 0) + amount);
    }
    return resources;
  }

  createMissions() {
    return [
      {
        id: 'starter-trips',
        title: 'First Commute',
        text: 'Complete 30 trips',
        target: 30,
        reward: { key: 'roads', amount: 24 },
        complete: false,
        progress: () => this.trips
      },
      {
        id: 'smooth-flow',
        title: 'Smooth Flow',
        text: 'Keep congestion under 30% after 45 trips',
        target: 45,
        reward: { key: 'lights', amount: 1 },
        complete: false,
        progress: () => Math.min(this.trips, 45),
        condition: () => this.trips >= 45 && this.stats().congestion < 30
      },
      {
        id: 'city-link',
        title: 'City Link',
        text: 'Build 55 new road tiles',
        target: 55,
        reward: { key: 'roundabouts', amount: 1 },
        complete: false,
        progress: () => this.playerRoadTiles
      }
    ];
  }

  cityMissionForMap() {
    const mapName = this.city?.name ?? this.city?.label ?? this.mapId ?? 'procedural';
    const normalized = String(mapName).toLowerCase();
    const matching = this.missionCatalog.find((mission) => normalized.includes(mission.city.toLowerCase()));
    const selected = matching ?? this.missionCatalog[Math.abs(hashSeed(`${this.mapId}-${this.level}`)) % this.missionCatalog.length];
    if (!selected) return null;
    return {
      id: selected.id,
      title: selected.title,
      text: selected.text,
      target: selected.target,
      reward: { ...selected.reward },
      complete: false,
      progress: () => this.progressForMissionMetric(selected.metric),
      condition: selected.metric === 'congestion'
        ? () => this.trips >= 20 && this.stats().congestion <= selected.target
        : selected.metric === 'avgTravel'
        ? () => this.trips >= 20 && this.stats().avgTravel > 0 && this.stats().avgTravel <= selected.target
        : null
    };
  }

  progressForMissionMetric(metric) {
    if (metric === 'roads') return this.playerRoadTiles;
    if (metric === 'vehicles') return this.vehicles.length;
    if (metric === 'week') return this.week;
    if (metric === 'congestion') return Math.max(0, 100 - this.stats().congestion);
    if (metric === 'avgTravel') {
      const avg = this.stats().avgTravel;
      return avg > 0 ? Math.max(0, 60 - avg) : 0;
    }
    return this.trips;
  }

  houses() {
    return this.city.buildings.filter((item) => item.kind === 'house');
  }

  destinations() {
    return this.city.buildings.filter((item) => item.kind === 'destination');
  }

  isInsideCity(point) {
    return Boolean(point)
      && point.x >= this.city.min
      && point.x <= this.city.max
      && point.z >= this.city.min
      && point.z <= this.city.max;
  }

  addRoadSegment(a, b, type = 'road', free = false, options = {}) {
    const ownerId = options.ownerId ?? null;
    if (!this.isInsideCity(a) || !this.isInsideCity(b)) {
      return { ok: false, reason: 'Roads must stay inside the unlocked city boundary' };
    }
    const plan = this.planRoadSegment(a, b, type);
    if (plan.invalidReason) return { ok: false, reason: plan.invalidReason };
    if (plan.edges.length === 0) {
      return { ok: true, reused: true, roadsUsed: 0, bridgesUsed: 0, tunnelsUsed: 0 };
    }
    if (!free && this.resources.roads < plan.edges.length) return { ok: false, reason: 'Not enough road tiles' };
    if (!free && this.resources.bridges < plan.bridgeAssets) {
      return { ok: false, reason: `${plan.bridgeAssets} bridge${plan.bridgeAssets === 1 ? '' : 's'} required` };
    }
    if (!free && this.resources.tunnels < plan.tunnelAssets) {
      return { ok: false, reason: `${plan.tunnelAssets} tunnel${plan.tunnelAssets === 1 ? '' : 's'} required` };
    }

    for (const run of plan.runs) {
      const crossingId = run.existingCrossingId ?? this.createCrossing(run.kind, free, run.axis);
      for (const edge of run.edges) {
        this.graph.addEdge(edge.a, edge.b, edge.type, ownerId);
        this.attachCrossingEdge(crossingId, edge);
      }
    }
    for (const edge of plan.edges.filter((candidate) => !candidate.crossingKind)) {
      this.graph.addEdge(edge.a, edge.b, edge.type, ownerId);
    }
    if (!options.dryRun && !options.deferInvalidate) this.invalidateTrafficNetwork([a, b], { rerouteStuck: true });
    if (!free) {
      this.resources.roads -= plan.edges.length;
      this.playerRoadTiles += plan.edges.length;
      this.resources.bridges -= plan.bridgeAssets;
      this.resources.tunnels -= plan.tunnelAssets;
      if (!options.silent) this.recordReplayEvent('road:add', { a: { ...a }, b: { ...b }, type, ownerId });
    }
    return {
      ok: true,
      roadsUsed: plan.edges.length,
      bridgesUsed: free ? 0 : plan.bridgeAssets,
      tunnelsUsed: free ? 0 : plan.tunnelAssets
    };
  }

  addRoadPath(points, type = 'road', free = false, dryRun = false, options = {}) {
    const steps = (points ?? []).filter((point, index, path) => (
      index === 0 || point.x !== path[index - 1].x || point.z !== path[index - 1].z
    ));
    if (steps.length < 2) return { ok: false, reason: 'Draw at least one road tile' };
    if (type === 'motorway') return this.addMotorway(steps[0], steps.at(-1), free, dryRun, options);
    const state = this.captureRoadState();

    const totals = {
      ok: true,
      reused: true,
      roadsUsed: 0,
      bridgesUsed: 0,
      tunnelsUsed: 0,
      motorwaysUsed: 0
    };
    for (let index = 1; index < steps.length; index += 1) {
      const result = this.addRoadSegment(steps[index - 1], steps[index], type, free, {
        ...options,
        dryRun,
        deferInvalidate: true
      });
      if (!result.ok) {
        this.restoreRoadState(state);
        return result;
      }
      totals.roadsUsed += result.roadsUsed ?? 0;
      totals.bridgesUsed += result.bridgesUsed ?? 0;
      totals.tunnelsUsed += result.tunnelsUsed ?? 0;
      totals.reused = totals.reused && Boolean(result.reused);
    }
    if (dryRun) this.restoreRoadState(state);
    else this.invalidateTrafficNetwork(steps, { rerouteStuck: true });
    return totals;
  }

  addMotorway(a, b, free = false, dryRun = false, options = {}) {
    if (!a || !b || (a.x === b.x && a.z === b.z)) {
      return { ok: false, reason: 'Choose two different overbridge endpoints' };
    }
    if (!this.isInsideCity(a) || !this.isInsideCity(b)) {
      return { ok: false, reason: 'Overbridge endpoints must stay inside the unlocked city boundary' };
    }
    if (!this.graph.hasNode(a.x, a.z) || !this.graph.hasNode(b.x, b.z)) {
      return { ok: false, reason: 'Overbridge endpoints must attach to existing road nodes' };
    }
    if (distance(a, b) < 2) return { ok: false, reason: 'Overbridge endpoints are too close' };
    if (this.graph.hasEdge(a, b)) return { ok: false, reason: 'Those nodes are already directly connected' };
    if (!free && this.resources.motorways <= 0) return { ok: false, reason: 'No overbridges left' };
    if (dryRun) {
      return {
        ok: true,
        roadsUsed: 0,
        bridgesUsed: 0,
        tunnelsUsed: 0,
        motorwaysUsed: free ? 0 : 1
      };
    }
    const ownerId = options.ownerId ?? null;
    this.graph.addEdge(a, b, 'motorway', ownerId);
    this.invalidateTrafficNetwork([a, b], { rerouteStuck: true });
    if (!free) {
      this.resources.motorways -= 1;
      if (!options.silent) {
        this.recordReplayEvent('road:add', {
          a: { ...a },
          b: { ...b },
          type: 'motorway',
          direct: true,
          ownerId
        });
      }
    }
    return {
      ok: true,
      roadsUsed: 0,
      bridgesUsed: 0,
      tunnelsUsed: 0,
      motorwaysUsed: free ? 0 : 1,
      motorwayPlaced: true
    };
  }

  findMotorwayEndpointNear(point, radius = 0.62) {
    if (!point) return null;
    let nearest = null;
    for (const edge of this.graph.serialize()) {
      if (edge.type !== 'motorway') continue;
      for (const endpoint of ['a', 'b']) {
        const node = edge[endpoint];
        const dist = distance(point, node);
        if (dist <= radius && (!nearest || dist < nearest.dist)) {
          nearest = {
            edge: { a: { ...edge.a }, b: { ...edge.b }, type: edge.type },
            endpoint,
            moving: { ...node },
            fixed: { ...(endpoint === 'a' ? edge.b : edge.a) },
            dist
          };
        }
      }
    }
    return nearest;
  }

  findRoadConnectionNear(point, radius = 0.46) {
    if (!point) return null;
    let nearest = null;
    const candidates = [
      ...this.graph.nodes.values(),
      ...this.city.buildings
    ];
    for (const candidate of candidates) {
      const proximity = distance(point, candidate);
      if (proximity > radius || (nearest && proximity >= nearest.distance)) continue;
      nearest = { x: candidate.x, z: candidate.z, distance: proximity };
    }
    return nearest ? { x: nearest.x, z: nearest.z } : null;
  }

  validateMotorwayMove(edit, target) {
    if (!edit?.edge || !target) return { ok: false, reason: 'Select an overbridge endpoint' };
    if (!this.isInsideCity(target)) {
      return { ok: false, reason: 'Overbridge endpoints must stay inside the unlocked city boundary' };
    }
    if (!this.graph.hasNode(target.x, target.z)) {
      return { ok: false, reason: 'Overbridge endpoints must attach to existing road nodes' };
    }
    if (target.x === edit.fixed.x && target.z === edit.fixed.z) {
      return { ok: false, reason: 'Choose two different overbridge endpoints' };
    }
    if (distance(target, edit.fixed) < 2) {
      return { ok: false, reason: 'Overbridge endpoints are too close' };
    }
    const oldEdgeId = this.graph.edgeKey(
      key(edit.edge.a.x, edit.edge.a.z),
      key(edit.edge.b.x, edit.edge.b.z)
    );
    const nextEdgeId = this.graph.edgeKey(key(target.x, target.z), key(edit.fixed.x, edit.fixed.z));
    if (nextEdgeId !== oldEdgeId && this.graph.hasEdge(target, edit.fixed)) {
      return { ok: false, reason: 'Those nodes are already directly connected' };
    }
    return { ok: true };
  }

  moveMotorwayEndpoint(edit, target) {
    const validation = this.validateMotorwayMove(edit, target);
    if (!validation.ok) return validation;
    if (target.x === edit.moving.x && target.z === edit.moving.z) {
      return { ok: true, reused: true, motorwayMoved: false };
    }
    const oldEdgeId = this.graph.edgeKey(key(edit.edge.a.x, edit.edge.a.z), key(edit.edge.b.x, edit.edge.b.z));
    const ownerId = this.graph.owners.get(oldEdgeId) ?? null;
    this.graph.removeEdge(edit.edge.a, edit.edge.b);
    this.graph.addEdge(target, edit.fixed, 'motorway', ownerId);
    this.rerouteVehicles();
    this.recordReplayEvent('road:remove', {
      a: { ...edit.edge.a },
      b: { ...edit.edge.b },
      type: 'motorway',
      direct: true,
      moved: true,
      ownerId
    });
    this.recordReplayEvent('road:add', {
      a: { ...target },
      b: { ...edit.fixed },
      type: 'motorway',
      direct: true,
      moved: true,
      ownerId
    });
    return {
      ok: true,
      motorwayMoved: true,
      a: { ...target },
      b: { ...edit.fixed }
    };
  }

  validateRoadPath(points, type = 'road') {
    return this.addRoadPath(points, type, false, true);
  }

  captureRoadState() {
    return {
      roads: this.graph.serialize(),
      crossings: [...this.crossings.values()].map((crossing) => ({
        ...crossing,
        edges: [...crossing.edges]
      })),
      resources: { ...this.resources },
      playerRoadTiles: this.playerRoadTiles,
      replayLength: this.replayEvents.length,
      replaySequence: this.replaySequence,
      crossingSequence: this.crossingSequence,
      addonOwners: [...this.addonOwners.entries()]
    };
  }

  restoreRoadState(state) {
    this.graph.load(state.roads);
    this.crossings = new Map();
    this.edgeCrossings = new Map();
    for (const saved of state.crossings) {
      const crossing = { ...saved, edges: new Set(saved.edges) };
      this.crossings.set(crossing.id, crossing);
      for (const edgeId of crossing.edges) this.edgeCrossings.set(edgeId, crossing.id);
    }
    this.resources = { ...state.resources };
    this.playerRoadTiles = state.playerRoadTiles;
    this.replayEvents.length = state.replayLength;
    this.replaySequence = state.replaySequence;
    this.crossingSequence = state.crossingSequence;
    this.addonOwners = new Map(state.addonOwners ?? []);
  }

  planRoadSegment(a, b, type = 'road') {
    const length = Math.max(1, Math.ceil(Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z))));
    const edges = [];
    let previous = { ...a };
    for (let step = 1; step <= length; step += 1) {
      const next = {
        x: Math.round((a.x + ((b.x - a.x) * step) / length) * 1000) / 1000,
        z: Math.round((a.z + ((b.z - a.z) * step) / length) * 1000) / 1000
      };
      if (!this.graph.hasEdge(previous, next)) {
        const crossingKind = this.edgeCrossingKind(previous, next);
        edges.push({
          a: { ...previous },
          b: { ...next },
          type: crossingKind ?? type,
          crossingKind
        });
      }
      previous = next;
    }

    const runs = [];
    for (const edge of edges) {
      if (!edge.crossingKind) continue;
      const previousRun = runs.at(-1);
      if (
        previousRun
        && previousRun.kind === edge.crossingKind
        && previousRun.axis === this.crossingAxisForEdge(edge.a, edge.b)
        && key(previousRun.edges.at(-1).b.x, previousRun.edges.at(-1).b.z) === key(edge.a.x, edge.a.z)
      ) {
        previousRun.edges.push(edge);
      } else {
        runs.push({
          kind: edge.crossingKind,
          axis: this.crossingAxisForEdge(edge.a, edge.b),
          edges: [edge],
          existingCrossingId: null,
          invalidReason: null
        });
      }
    }
    for (const run of runs) {
      const adjacency = this.findAdjacentCrossing(run);
      run.existingCrossingId = adjacency.id;
      run.invalidReason = adjacency.invalidReason;
    }
    return {
      edges,
      runs,
      invalidReason: runs.find((run) => run.invalidReason)?.invalidReason ?? null,
      bridgeAssets: runs.filter((run) => run.kind === 'bridge' && !run.existingCrossingId).length,
      tunnelAssets: runs.filter((run) => run.kind === 'tunnel' && !run.existingCrossingId).length
    };
  }

  edgeCrossingKind(a, b) {
    const cells = [
      key(Math.round(a.x), Math.round(a.z)),
      key(Math.round((a.x + b.x) / 2), Math.round((a.z + b.z) / 2)),
      key(Math.round(b.x), Math.round(b.z))
    ];
    if (cells.some((cell) => this.city.water.has(cell))) return 'bridge';
    if (cells.some((cell) => this.city.mountains.has(cell))) return 'tunnel';
    return null;
  }

  crossingAxisForEdge(a, b) {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    if (Math.abs(dz) < 0.001) return 'horizontal';
    if (Math.abs(dx) < 0.001) return 'vertical';
    const length = Math.hypot(dx, dz) || 1;
    return `${Math.round((dx / length) * 1000)},${Math.round((dz / length) * 1000)}`;
  }

  inferTerrainCrossing(point, kind) {
    const terrain = kind === 'bridge' ? this.city.water : this.city.mountains;
    const center = { x: Math.round(point.x), z: Math.round(point.z) };
    if (!terrain.has(key(center.x, center.z))) {
      return { ok: false, reason: `${kind === 'bridge' ? 'Drop bridges on water' : 'Drop tunnels on mountains'}` };
    }
    const candidates = [
      this.scanTerrainCrossing(center, terrain, 'horizontal'),
      this.scanTerrainCrossing(center, terrain, 'vertical')
    ]
      .filter((candidate) => candidate)
      .sort((a, b) => a.length - b.length);
    if (!candidates.length) return { ok: false, reason: 'No valid straight crossing found' };
    return { ok: true, ...candidates[0] };
  }

  scanTerrainCrossing(center, terrain, axis) {
    const direction = axis === 'horizontal' ? { x: 1, z: 0 } : { x: 0, z: 1 };
    let low = { ...center };
    let high = { ...center };
    while (terrain.has(key(low.x - direction.x, low.z - direction.z))) {
      low = { x: low.x - direction.x, z: low.z - direction.z };
    }
    while (terrain.has(key(high.x + direction.x, high.z + direction.z))) {
      high = { x: high.x + direction.x, z: high.z + direction.z };
    }
    const start = { x: low.x - direction.x, z: low.z - direction.z };
    const end = { x: high.x + direction.x, z: high.z + direction.z };
    if (
      start.x < this.city.min || start.x > this.city.max
      || start.z < this.city.min || start.z > this.city.max
      || end.x < this.city.min || end.x > this.city.max
      || end.z < this.city.min || end.z > this.city.max
    ) return null;
    return {
      start,
      end,
      axis,
      length: Math.max(Math.abs(end.x - start.x), Math.abs(end.z - start.z))
    };
  }

  findAdjacentCrossing(run) {
    const endpoints = [run.edges[0].a, run.edges.at(-1).b];
    const terrain = run.kind === 'bridge' ? this.city.water : this.city.mountains;
    for (const endpoint of endpoints) {
      const endpointKey = key(endpoint.x, endpoint.z);
      for (const neighborKey of this.graph.neighbors(endpointKey)) {
        const edgeKey = this.graph.edgeKey(endpointKey, neighborKey);
        const crossingId = this.edgeCrossings.get(edgeKey);
        const crossing = this.crossings.get(crossingId);
        if (!crossingId || crossing?.kind !== run.kind) continue;
        if (crossing.axis === run.axis) return { id: crossingId, invalidReason: null };
        if (terrain.has(endpointKey)) {
          return {
            id: null,
            invalidReason: `${run.kind === 'bridge' ? 'Bridges' : 'Tunnels'} must remain straight through terrain`
          };
        }
      }
    }
    return { id: null, invalidReason: null };
  }

  createCrossing(kind, free = false, axis = null) {
    const id = `${kind}-${++this.crossingSequence}`;
    this.crossings.set(id, { id, kind, free, axis, edges: new Set() });
    return id;
  }

  attachCrossingEdge(crossingId, edge) {
    const crossing = this.crossings.get(crossingId);
    if (!crossing) return;
    const edgeId = this.graph.edgeKey(key(edge.a.x, edge.a.z), key(edge.b.x, edge.b.z));
    crossing.edges.add(edgeId);
    this.edgeCrossings.set(edgeId, crossingId);
  }

  removeRoadEdge(a, b) {
    if (!this.graph.hasEdge(a, b)) return null;
    const edgeId = this.graph.edgeKey(key(a.x, a.z), key(b.x, b.z));
    const type = this.graph.special.get(edgeId);
    const crossingId = this.edgeCrossings.get(edgeId);
    this.graph.removeEdge(a, b);
    this.edgeCrossings.delete(edgeId);
    let refundedAsset = null;
    if (crossingId) {
      const crossing = this.crossings.get(crossingId);
      crossing?.edges.delete(edgeId);
      if (crossing && crossing.edges.size === 0) {
        this.crossings.delete(crossingId);
        if (!crossing.free) {
          refundedAsset = crossing.kind === 'bridge' ? 'bridges' : 'tunnels';
          this.resources[refundedAsset] += 1;
        }
      }
    }
    if (type === 'motorway') this.resources.motorways += 1;
    else this.resources.roads += 1;
    return { type, refundedAsset };
  }

  removeRoadSegment(a, b, options = {}) {
    if (this.graph.hasEdge(a, b)) {
      this.removeRoadEdge(a, b);
      if (!options.silent) this.recordReplayEvent('road:remove', { a: { ...a }, b: { ...b } });
      return;
    }
    const length = Math.max(1, Math.ceil(Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z))));
    let previous = { ...a };
    let removed = 0;
    for (let i = 1; i <= length; i += 1) {
      const next = {
        x: Math.round((a.x + ((b.x - a.x) * i) / length) * 1000) / 1000,
        z: Math.round((a.z + ((b.z - a.z) * i) / length) * 1000) / 1000
      };
      if (this.graph.hasEdge(previous, next)) {
        this.removeRoadEdge(previous, next);
        removed += 1;
      }
      previous = next;
    }
    if (removed > 0 && !options.silent) this.recordReplayEvent('road:remove', { a: { ...a }, b: { ...b } });
  }

  removeRoadTileNear(point, options = {}) {
    if (!point) return { ok: false, reason: 'No map point selected' };
    let best = null;
    for (const edge of this.graph.serialize()) {
      const dist = distanceToSegment(point, edge.a, edge.b);
      if (!best || dist < best.dist) best = { ...edge, dist };
    }
    if (!best || best.dist > 0.58) return { ok: false, reason: 'No road tile under pointer' };
    const removal = this.removeRoadEdge(best.a, best.b);
    for (const node of [best.a, best.b]) {
      const id = key(node.x, node.z);
      if (!this.graph.hasNode(node.x, node.z)) {
        this.roadAddons.delete(id);
        this.addonOwners.delete(id);
      }
    }
    this.rerouteVehicles();
    if (!options.silent) {
      this.recordReplayEvent('road:remove', {
        a: { ...best.a },
        b: { ...best.b },
        type: best.type,
        direct: best.type === 'motorway'
      });
    }
    return {
      ok: true,
      removed: { a: best.a, b: best.b, type: best.type },
      refundedAsset: removal?.refundedAsset ?? null
    };
  }

  removePlacedElementNear(point, options = {}) {
    if (!point) return { ok: false, reason: 'No map point selected' };
    let nearestAddon = null;
    for (const [id, type] of this.roadAddons.entries()) {
      const node = this.graph.node(id);
      const dist = Math.hypot(point.x - node.x, point.z - node.z);
      if (!nearestAddon || dist < nearestAddon.dist) nearestAddon = { id, type, dist };
    }
    if (nearestAddon && nearestAddon.dist <= 0.58) {
      this.roadAddons.delete(nearestAddon.id);
      this.addonOwners.delete(nearestAddon.id);
      this.trafficSignals.delete(nearestAddon.id);
      this.invalidateTrafficNetwork([this.graph.node(nearestAddon.id)], { rerouteStuck: true });
      const resource = nearestAddon.type === 'roundabout' ? 'roundabouts' : 'lights';
      this.resources[resource] += 1;
      if (!options.silent) this.recordReplayEvent('addon:remove', { node: nearestAddon.id, type: nearestAddon.type });
      return { ok: true, kind: nearestAddon.type };
    }
    const roadResult = this.removeRoadTileNear(point, options);
    return roadResult.ok ? { ...roadResult, kind: roadResult.removed.type } : roadResult;
  }

  rerouteVehicles() {
    this.invalidateTrafficNetwork([], { rerouteStuck: false });
    const retained = [];
    for (const car of this.vehicles) {
      const current = car.path[Math.min(car.pathIndex, car.path.length - 1)];
      const targetId = car.returning ? car.originId : car.destinationId;
      const destination = this.city.buildings.find((item) => item.id === targetId);
      if (!current || !destination) continue;
      const path = this.findTrafficAwarePath(current, destination);
      if (path.length < 2) {
        if (!car.returning) destination.demand += 0.2;
        this.recycleVehicle(car);
        continue;
      }
      car.path = path;
      car.pathIndex = 0;
      car.progress = 0;
      retained.push(car);
    }
    this.vehicles = retained;
  }

  removeRoadPath(points) {
    let removed = 0;
    for (let i = 1; i < points.length; i += 1) {
      const before = this.graph.serialize().length;
      this.removeRoadSegment(points[i - 1], points[i]);
      if (this.graph.serialize().length < before) removed += 1;
    }
    return removed;
  }

  segmentTerrain(a, b) {
    const result = { water: 0, mountain: 0 };
    const length = Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z));
    const dx = Math.sign(b.x - a.x);
    const dz = Math.sign(b.z - a.z);
    for (let i = 1; i <= length; i += 1) {
      const cell = key(a.x + dx * i, a.z + dz * i);
      if (this.city.water.has(cell)) result.water += 1;
      if (this.city.mountains.has(cell)) result.mountain += 1;
    }
    return result;
  }

  update(dt) {
    if (this.gameOver || this.pausedForReward) return;
    this.time += dt;
    this.weekProgress += dt / this.levelConfig.weekDuration;
    this.spawnTraffic(dt);
    this.updateVehicles(dt);
    this.updateDemand(dt);
    this.updateMissions();
    this.maybeExpandDistrict();
    if (this.weekProgress >= 1) this.advanceWeek();
  }

  spawnTraffic(dt) {
    const scale = (this.config.demandScale ?? 1) * this.levelConfig.demandScale;
    for (const house of this.houses()) {
      house.spawnTimer -= dt * scale * house.level * (1 + this.week * 0.025);
      if (house.spawnTimer <= 0) {
        house.spawnTimer = 13 + this.random.next() * 11;
        this.createTrip(house);
      }
    }
  }

  createTrip(house, destination = null) {
    destination ??= this.destinations().find((item) => item.color === house.color);
    if (!destination) return;
    const path = this.findTrafficAwarePath(house, destination);
    if (path.length < 2) {
      destination.demand += 0.12;
      return;
    }
    this.vehicles.push(this.acquireVehicle({
      id: `v-${this.time}-${Math.round(this.random.next() * 100000)}`,
      color: house.color,
      state: 'driving',
      path,
      originId: house.id,
      destinationId: destination.id,
      pathIndex: 0,
      progress: 0,
      speed: 1.6 + this.random.next() * 0.8,
      currentSpeed: 0.35,
      acceleration: 1.9,
      braking: 4.2,
      rerouteTimer: 5 + this.random.next() * 5,
      wait: 0,
      age: 0,
      returning: false
    }));
    destination.demand += 0.2;
    return true;
  }

  updateVehicles(dt) {
    this.updateTrafficSignals(dt);
    const junctionReservations = this.buildJunctionReservations();
    for (const car of this.vehicles) {
      if (car.state === 'arrived') {
        car.dwellRemaining = Math.max(0, (car.dwellRemaining ?? 0) - dt);
        if (car.dwellRemaining <= 0 && !this.beginReturnTrip(car)) {
          car.dwellRemaining = 1;
        }
        continue;
      }
      if (car.state === 'home') continue;
      car.age += dt;
      car.rerouteTimer = (car.rerouteTimer ?? 0) - dt;
      const current = car.path[car.pathIndex];
      const next = car.path[car.pathIndex + 1];
      if (!next) {
        if (car.returning) car.state = 'home';
        else this.completeTrip(car);
        continue;
      }
      const currentKey = key(current.x, current.z);
      const nextKey = key(next.x, next.z);
      const addon = this.roadAddons.get(nextKey);
      const edgeType = this.graph.special.get(this.graph.edgeKey(currentKey, nextKey));
      const congestion = this.segmentCongestion(current, next);
      const speedLimit = edgeType === 'motorway' ? 3.5 : edgeType === 'arterial' ? 2.65 : 1.9;
      const gap = this.followingGap(car);
      const oncomingConflict = edgeType !== 'motorway' && edgeType !== 'arterial'
        ? this.oncomingConflict(car)
        : false;
      const degree = this.graph.neighbors(nextKey).length;
      const atStopLine = car.progress > 0.66;
      const redLight = addon === 'light' && !this.trafficLightAllows(current, next);
      const controlledJunction = this.isControlledJunction(nextKey);
      const hasReservation = !controlledJunction
        || (junctionReservations.get(nextKey)?.has(car.id) ?? false);

      let targetSpeed = speedLimit;
      if (gap < 0.2) targetSpeed = 0;
      else if (gap < 0.42) targetSpeed *= Math.max(0.12, gap / 0.42);
      if (oncomingConflict) targetSpeed = 0;
      if (congestion > this.levelConfig.congestionLimit) targetSpeed *= 0.55;
      if (atStopLine && (redLight || !hasReservation)) targetSpeed = 0;

      const currentSpeed = car.currentSpeed ?? 0.35;
      const speedDelta = targetSpeed - currentSpeed;
      const rate = speedDelta < 0 ? (car.braking ?? 4.2) : (car.acceleration ?? 1.9);
      car.currentSpeed = currentSpeed + Math.sign(speedDelta) * Math.min(Math.abs(speedDelta), rate * dt);
      const blocked = targetSpeed === 0 && car.currentSpeed < 0.08;
      car.state = blocked
        ? (redLight ? 'waiting' : 'blocked')
        : (car.returning ? 'returning' : 'driving');
      car.wait = blocked ? car.wait + dt : Math.max(0, car.wait - dt * 1.5);

      if (
        car.rerouteTimer <= 0
        && (car.wait > this.levelConfig.rerouteWait || congestion > this.levelConfig.congestionLimit - 1)
      ) {
        const wasLongWait = car.wait > this.levelConfig.rerouteWait;
        const rerouted = this.rerouteCar(car, current, next);
        if (rerouted && wasLongWait) this.junctionLocks.delete(nextKey);
      }

      if (car.wait > Math.max(8, this.levelConfig.rerouteWait * 2)) {
        car.rerouteTimer = 0;
        if (this.rerouteCar(car, current, next)) this.junctionLocks.delete(nextKey);
      }

      const progressStep = (dt * Math.max(0, car.currentSpeed)) / Math.max(1, distance(current, next));
      const mustStop = redLight || !hasReservation;
      const stopLine = this.queueStopProgress(car, 0.72);
      if (mustStop && car.progress + progressStep > stopLine) {
        car.progress = Math.min(stopLine, 0.98);
        car.currentSpeed = 0;
        car.state = redLight ? 'waiting' : 'blocked';
        car.wait += dt;
      } else {
        car.progress += progressStep;
      }
      if (car.progress >= 1) {
        car.pathIndex += 1;
        car.progress = Math.min(0.15, car.progress - 1);
      }
    }
    const active = [];
    for (const car of this.vehicles) {
      if (car.state === 'home') this.recycleVehicle(car);
      else active.push(car);
    }
    this.vehicles = active;
  }

  acquireVehicle(data) {
    const vehicle = this.vehiclePool.pop() ?? {};
    for (const field of Object.keys(vehicle)) delete vehicle[field];
    return Object.assign(vehicle, data);
  }

  recycleVehicle(vehicle) {
    if (!vehicle || this.vehiclePool.includes(vehicle)) return;
    this.vehiclePool.push(vehicle);
  }

  invalidateTrafficNetwork(points = [], options = {}) {
    const ids = new Set(
      (points ?? [])
        .filter(Boolean)
        .map((point) => key(point.x, point.z))
    );
    if (ids.size === 0) {
      this.junctionLocks.clear();
    } else {
      for (const id of ids) {
        this.junctionLocks.delete(id);
        for (const neighborId of this.graph.neighbors(id)) this.junctionLocks.delete(neighborId);
      }
    }
    if (options.rerouteStuck) this.rerouteStuckVehicles(ids);
  }

  rerouteStuckVehicles(touchedIds = new Set()) {
    for (const car of this.vehicles) {
      const current = car.path?.[car.pathIndex];
      const next = car.path?.[car.pathIndex + 1];
      if (!current || !next) continue;
      const currentId = key(current.x, current.z);
      const nextId = key(next.x, next.z);
      const touchesEdit = touchedIds.size === 0 || touchedIds.has(currentId) || touchedIds.has(nextId);
      if (!touchesEdit && (car.wait ?? 0) < this.levelConfig.rerouteWait) continue;
      if ((car.wait ?? 0) <= 0 && !['waiting', 'blocked'].includes(car.state)) continue;
      car.rerouteTimer = 0;
      this.rerouteCar(car, current, next);
    }
  }

  vehiclePoolStats() {
    return {
      active: this.vehicles.length,
      available: this.vehiclePool.length,
      total: this.vehicles.length + this.vehiclePool.length
    };
  }

  buildJunctionReservations() {
    const approaches = new Map();
    const inside = new Map();
    for (const car of this.vehicles) {
      const current = car.path[car.pathIndex];
      const next = car.path[car.pathIndex + 1];
      if (!current || !next) continue;
      const currentId = key(current.x, current.z);
      const nextId = key(next.x, next.z);
      if (
        this.isControlledJunction(currentId)
        && car.progress < 0.48
      ) {
        if (!inside.has(currentId)) inside.set(currentId, []);
        inside.get(currentId).push(car);
      }
      if (
        car.progress >= 0.5
        && this.isControlledJunction(nextId)
      ) {
        if (!approaches.has(nextId)) approaches.set(nextId, []);
        approaches.get(nextId).push(car);
      }
    }
    const reservations = new Map();
    const nodeIds = new Set([...inside.keys(), ...approaches.keys(), ...this.junctionLocks.keys()]);
    for (const nodeId of nodeIds) {
      const active = inside.get(nodeId) ?? [];
      const waiting = approaches.get(nodeId) ?? [];
      const laneLeaders = waiting.filter((car) => {
        const current = car.path[car.pathIndex];
        const next = car.path[car.pathIndex + 1];
        return !waiting.some((other) => {
          if (other === car) return false;
          const otherCurrent = other.path[other.pathIndex];
          const otherNext = other.path[other.pathIndex + 1];
          return otherCurrent
            && otherNext
            && current.x === otherCurrent.x
            && current.z === otherCurrent.z
            && next.x === otherNext.x
            && next.z === otherNext.z
            && (
              other.progress > car.progress
              || (Math.abs(other.progress - car.progress) < 0.001 && String(other.id) < String(car.id))
            );
        });
      });
      const allowed = new Set();
      let ownerId = this.junctionLocks.get(nodeId);
      const activeOwner = active.find((car) => car.id === ownerId);
      const waitingOwner = laneLeaders.find((car) => car.id === ownerId);

      if (active.length > 0) {
        const owner = activeOwner ?? active
          .sort((a, b) => (b.progress - a.progress) || String(a.id).localeCompare(String(b.id)))[0];
        ownerId = owner.id;
        this.junctionLocks.set(nodeId, ownerId);
        allowed.add(ownerId);
      } else {
        const ownerStillAllowed = waitingOwner && (
          this.roadAddons.get(nodeId) !== 'light'
          || this.trafficLightAllows(
            waitingOwner.path[waitingOwner.pathIndex],
            waitingOwner.path[waitingOwner.pathIndex + 1]
          )
        );
        if (!ownerStillAllowed) {
          const candidates = laneLeaders
            .filter((car) => {
              const current = car.path[car.pathIndex];
              const next = car.path[car.pathIndex + 1];
              return this.roadAddons.get(nodeId) !== 'light' || this.trafficLightAllows(current, next);
            })
            .sort((a, b) => (
              (b.wait ?? 0) - (a.wait ?? 0)
              || b.progress - a.progress
              || String(a.id).localeCompare(String(b.id))
            ));
          ownerId = candidates[0]?.id;
          if (ownerId) this.junctionLocks.set(nodeId, ownerId);
          else this.junctionLocks.delete(nodeId);
        }
        if (ownerId) allowed.add(ownerId);
      }
      reservations.set(nodeId, allowed);
    }
    return reservations;
  }

  isControlledJunction(nodeId) {
    if (this.graph.neighbors(nodeId).length >= 3 || this.roadAddons.get(nodeId) === 'roundabout') {
      return true;
    }
    return this.graph.neighbors(nodeId).some((neighborId) => (
      this.graph.special.get(this.graph.edgeKey(nodeId, neighborId)) === 'motorway'
    ));
  }

  followingGap(car) {
    const current = car.path[car.pathIndex];
    const next = car.path[car.pathIndex + 1];
    if (!current || !next) return Infinity;
    let gap = Infinity;
    const edgeLength = Math.max(1, distance(current, next));
    for (const other of this.vehicles) {
      if (other === car) continue;
      const otherCurrent = other.path[other.pathIndex];
      const otherNext = other.path[other.pathIndex + 1];
      if (
        otherCurrent
        && otherNext
        && current.x === otherCurrent.x
        && current.z === otherCurrent.z
        && next.x === otherNext.x
        && next.z === otherNext.z
        && (
          other.progress > car.progress
          || (Math.abs(other.progress - car.progress) < 0.001 && String(other.id) < String(car.id))
        )
      ) {
        gap = Math.min(gap, Math.max(0, other.progress - car.progress) * edgeLength);
      }
    }
    return gap;
  }

  queueStopProgress(car, stopLine = 0.72) {
    const current = car.path[car.pathIndex];
    const next = car.path[car.pathIndex + 1];
    if (!current || !next) return stopLine;
    const nextId = key(next.x, next.z);
    if (!this.isControlledJunction(nextId) && this.roadAddons.get(nextId) !== 'light') return stopLine;
    const edgeLength = Math.max(1, distance(current, next));
    const spacing = 0.38 / edgeLength;
    const sameApproach = this.vehicles
      .filter((other) => {
        const otherCurrent = other.path?.[other.pathIndex];
        const otherNext = other.path?.[other.pathIndex + 1];
        return otherCurrent
          && otherNext
          && current.x === otherCurrent.x
          && current.z === otherCurrent.z
          && next.x === otherNext.x
          && next.z === otherNext.z
          && other.progress >= 0.45;
      })
      .sort((a, b) => (
        b.progress - a.progress
        || (b.wait ?? 0) - (a.wait ?? 0)
        || String(a.id).localeCompare(String(b.id))
      ));
    const rank = Math.max(0, sameApproach.findIndex((other) => other === car));
    return Math.max(0.08, stopLine - rank * spacing);
  }

  oncomingConflict(car) {
    const current = car.path[car.pathIndex];
    const next = car.path[car.pathIndex + 1];
    if (!current || !next) return false;
    const currentId = key(current.x, current.z);
    const carClearingJunction = this.isControlledJunction(currentId) && car.progress < 0.58;
    if (carClearingJunction) return false;
    for (const other of this.vehicles) {
      if (other === car) continue;
      const otherCurrent = other.path[other.pathIndex];
      const otherNext = other.path[other.pathIndex + 1];
      if (
        otherCurrent
        && otherNext
        && current.x === otherNext.x
        && current.z === otherNext.z
        && next.x === otherCurrent.x
        && next.z === otherCurrent.z
      ) {
        const otherClearingJunction = this.isControlledJunction(key(otherCurrent.x, otherCurrent.z))
          && other.progress < 0.58;
        if (otherClearingJunction) return true;
        const separation = ((1 - other.progress) - car.progress) * distance(current, next);
        const carPriority = (car.wait ?? 0) > (other.wait ?? 0)
          || ((car.wait ?? 0) === (other.wait ?? 0) && String(car.id) < String(other.id));
        if (!carPriority && separation > -0.08 && separation < 0.48) return true;
      }
    }
    return false;
  }

  trafficLightPhase(point) {
    const signal = this.trafficSignals.get(key(point.x, point.z));
    if (signal) return signal.phase;
    const offset = Math.abs(point.x * 31 + point.z * 17) % 4;
    const phaseTime = (this.time + offset) % 12;
    if (phaseTime < 5) return 'vertical';
    if (phaseTime < 6) return 'all-red';
    if (phaseTime < 11) return 'horizontal';
    return 'all-red';
  }

  trafficLightAllows(current, next) {
    const direction = current.x === next.x ? 'vertical' : 'horizontal';
    return this.trafficLightPhase(next) === direction;
  }

  updateTrafficSignals(dt) {
    for (const [nodeId, type] of this.roadAddons.entries()) {
      if (type !== 'light') continue;
      let signal = this.trafficSignals.get(nodeId);
      if (!signal) {
        const point = this.graph.node(nodeId);
        const phase = this.trafficLightPhase(point);
        signal = {
          phase: phase === 'all-red' ? 'vertical' : phase,
          nextPhase: null,
          elapsed: 0
        };
        this.trafficSignals.set(nodeId, signal);
      }
      signal.elapsed += dt;
      if (signal.phase === 'all-red') {
        if (signal.elapsed >= 0.8) {
          signal.phase = signal.nextPhase ?? 'vertical';
          signal.nextPhase = null;
          signal.elapsed = 0;
        }
        continue;
      }
      const pressure = this.trafficPressureAt(nodeId);
      const opposing = signal.phase === 'vertical' ? 'horizontal' : 'vertical';
      const currentPressure = pressure[signal.phase];
      const opposingPressure = pressure[opposing];
      const emptyGreenShouldYield = signal.elapsed >= 0.65
        && currentPressure === 0
        && opposingPressure > 0;
      const shouldYield = signal.elapsed >= 3
        && opposingPressure > currentPressure * 1.2 + 0.4;
      const maximumGreenReached = signal.elapsed >= 8 && opposingPressure > 0;
      if (emptyGreenShouldYield || maximumGreenReached || shouldYield) {
        signal.phase = 'all-red';
        signal.nextPhase = opposing;
        signal.elapsed = 0;
      }
    }
    for (const nodeId of [...this.trafficSignals.keys()]) {
      if (this.roadAddons.get(nodeId) !== 'light') this.trafficSignals.delete(nodeId);
    }
  }

  trafficPressureAt(nodeId) {
    const pressure = { horizontal: 0, vertical: 0 };
    for (const car of this.vehicles) {
      const current = car.path[car.pathIndex];
      const next = car.path[car.pathIndex + 1];
      if (!current || !next || key(next.x, next.z) !== nodeId) continue;
      const direction = current.x === next.x ? 'vertical' : 'horizontal';
      pressure[direction] += 1 + Math.min(4, car.wait ?? 0) * 0.25 + car.progress;
    }
    return pressure;
  }

  findTrafficAwarePath(start, destination, options = {}) {
    return findPath(this.graph, start, destination, (a, b) => {
      const congestion = this.segmentCongestion(a, b);
      const addon = this.roadAddons.get(key(b.x, b.z));
      const edgeId = this.graph.edgeKey(key(a.x, a.z), key(b.x, b.z));
      const avoidPenalty = options.avoidEdge === edgeId ? 8 : 0;
      return congestion * 0.32 + (addon === 'light' ? 0.15 : 0) + avoidPenalty;
    });
  }

  rerouteCar(car, current, next) {
    const targetId = car.returning ? car.originId : car.destinationId;
    const destination = this.city.buildings.find((item) => item.id === targetId);
    car.rerouteTimer = 5 + this.random.next() * 5;
    if (!destination || !current) return false;
    const avoidEdge = next && (car.wait ?? 0) > this.levelConfig.rerouteWait
      ? this.graph.edgeKey(key(current.x, current.z), key(next.x, next.z))
      : null;
    let path = this.findTrafficAwarePath(current, destination, { avoidEdge });
    if (path.length < 2 && next) {
      const fallback = this.findTrafficAwarePath(next, destination);
      if (fallback.length >= 1) path = [{ ...current }, ...fallback];
    }
    if (path.length < 2) return false;
    const stillUsesCurrentEdge = next
      && path[1]?.x === next.x
      && path[1]?.z === next.z;
    car.path = path;
    car.pathIndex = 0;
    if (!stillUsesCurrentEdge) car.progress = Math.min(0.18, Math.max(0, car.progress * 0.15));
    car.wait = 0;
    car.currentSpeed = Math.max(car.currentSpeed ?? 0, 0.18);
    return true;
  }

  segmentCongestion(a, b) {
    let count = 0;
    const edge = this.graph.edgeKey(key(a.x, a.z), key(b.x, b.z));
    for (const car of this.vehicles) {
      const c = car.path[car.pathIndex];
      const n = car.path[car.pathIndex + 1];
      if (c && n && this.graph.edgeKey(key(c.x, c.z), key(n.x, n.z)) === edge) count += 1;
    }
    return count;
  }

  completeTrip(car) {
    const destination = this.city.buildings.find((item) => item.id === car.destinationId);
    const origin = this.city.buildings.find((item) => item.id === car.originId);
    if (destination) {
      destination.demand = Math.max(0, Math.ceil(destination.demand) - 1);
      destination.serviceRemaining = this.levelConfig.serviceTime;
      destination.overload = 0;
      destination.failed = false;
    }
    this.trips += 1;
    this.totalTravelTime += car.age;
    car.state = 'arrived';
    car.currentSpeed = 0;
    car.dwellDuration = 4.5;
    car.dwellRemaining = car.dwellDuration;
    car.parkingSlot = this.nextParkingSlot(car.destinationId, car.id);
    car.returnPath = destination && origin
      ? this.findTrafficAwarePath(destination, origin)
      : [];
  }

  nextParkingSlot(destinationId, carId) {
    const occupied = new Set(
      this.vehicles
        .filter((vehicle) => (
          vehicle.id !== carId
          && vehicle.destinationId === destinationId
          && vehicle.state === 'arrived'
        ))
        .map((vehicle) => vehicle.parkingSlot)
        .filter(Number.isInteger)
    );
    for (let slot = 0; slot < 8; slot += 1) {
      if (!occupied.has(slot)) return slot;
    }
    return occupied.size % 8;
  }

  beginReturnTrip(car) {
    const destination = this.city.buildings.find((item) => item.id === car.destinationId);
    const origin = this.city.buildings.find((item) => item.id === car.originId);
    if (!destination || !origin) return false;
    const path = car.returnPath?.length >= 2
      ? car.returnPath
      : this.findTrafficAwarePath(destination, origin);
    if (path.length < 2) return false;
    car.path = path;
    car.pathIndex = 0;
    car.progress = 0;
    car.currentSpeed = 0.2;
    car.rerouteTimer = 5 + this.random.next() * 5;
    car.wait = 0;
    car.returning = true;
    car.state = 'returning';
    delete car.parkingSlot;
    delete car.returnPath;
    delete car.dwellDuration;
    delete car.dwellRemaining;
    return true;
  }

  updateDemand(dt) {
    const scale = (this.config.demandScale ?? 1) * this.levelConfig.demandScale;
    for (const destination of this.destinations()) {
      destination.demandAccumulator = (destination.demandAccumulator ?? 0)
        + dt * 0.034 * destination.level * scale * (1 + this.week * 0.035);
      while (destination.demandAccumulator >= 1) {
        destination.demand = Math.min(8, Math.ceil(destination.demand) + 1);
        destination.demandAccumulator -= 1;
      }
      if (destination.demand > 0) {
        destination.serviceRemaining = Math.max(
          0,
          (destination.serviceRemaining ?? this.levelConfig.serviceTime) - dt
        );
        destination.overload = this.levelConfig.serviceTime - destination.serviceRemaining;
        if (this.config.failState && destination.serviceRemaining <= 0) {
          destination.failed = true;
          this.gameOver = true;
        }
      } else {
        destination.serviceRemaining = this.levelConfig.serviceTime;
        destination.overload = 0;
        destination.failed = false;
      }
    }
  }

  maybeExpandDistrict() {
    const starterMissionsComplete = this.missions.every((mission) => mission.complete);
    if (!starterMissionsComplete) return;
    if (this.playerRoadTiles < this.nextExpansionRoads || this.trips < this.nextExpansionTrips) return;
    this.expandDistrict();
  }

  expandDistrict() {
    const oldMin = this.city.min;
    const oldMax = this.city.max;
    this.districtLevel += 1;
    this.city.size += 8;
    this.city.min = -Math.floor(this.city.size / 2);
    this.city.max = Math.floor(this.city.size / 2);
    this.nextExpansionRoads += 45 + this.districtLevel * 10;
    this.nextExpansionTrips += 50 + this.districtLevel * 15;

    for (let x = this.city.min; x <= this.city.max; x += 1) {
      for (let z = this.city.min; z <= this.city.max; z += 1) {
        if (x >= oldMin && x <= oldMax && z >= oldMin && z <= oldMax) continue;
        const random = new Random(hashSeed(`${this.seed}:${this.districtLevel}:${x}:${z}`));
        const cell = key(x, z);
        const roll = random.next();
        const terrain = this.levelConfig.terrain;
        if (this.isRoadOccupiedCell({ x, z }, 0.5)) continue;
        if (roll < terrain.expansionWater) this.city.water.add(cell);
        else if (roll < terrain.expansionMountain) this.city.mountains.add(cell);
        else if (roll < terrain.expansionPark) this.city.parks.add(cell);
      }
    }

    this.addExpansionBuildings(oldMin, oldMax);
    this.cityRevision += 1;
    this.recordReplayEvent('district:expand', {
      level: this.districtLevel,
      size: this.city.size
    });
  }

  addExpansionBuildings(oldMin, oldMax) {
    const random = new Random(this.seed + this.districtLevel * 811);
    const occupied = new Set(this.city.buildings.map((building) => key(building.x, building.z)));
    const activeColors = [...new Set(this.destinations().map((destination) => destination.color))];
    const nextColor = COLOR_NAMES.find((color) => !activeColors.includes(color));
    if (nextColor && this.districtLevel % 2 === 0) {
      const position = this.findExpansionCell(random, occupied, oldMin, oldMax);
      if (position) {
        this.city.buildings.push({
          id: `d-${nextColor}-district-${this.districtLevel}`,
          kind: 'destination',
          color: nextColor,
          type: DESTINATION_TYPES[this.districtLevel % DESTINATION_TYPES.length],
          level: 1,
          demand: 0,
          overload: 0,
          serviceRemaining: this.levelConfig.serviceTime,
          demandAccumulator: 0,
          failed: false,
          ...position
        });
        activeColors.push(nextColor);
      }
    }

    for (const color of activeColors) {
      const position = this.findExpansionCell(random, occupied, oldMin, oldMax);
      if (!position) continue;
      this.city.buildings.push({
        id: `h-${color}-district-${this.districtLevel}`,
        kind: 'house',
        color,
        level: 1,
        spawnTimer: 8 + random.next() * 10,
        ...position
      });
    }
  }

  findExpansionCell(random, occupied, oldMin, oldMax) {
    for (let attempt = 0; attempt < 800; attempt += 1) {
      const x = random.int(this.city.min, this.city.max);
      const z = random.int(this.city.min, this.city.max);
      const inOldDistrict = x >= oldMin && x <= oldMax && z >= oldMin && z <= oldMax;
      const cell = key(x, z);
      if (
        !inOldDistrict
        && !occupied.has(cell)
        && !this.city.water.has(cell)
        && !this.city.mountains.has(cell)
        && !this.isRoadOccupiedCell({ x, z })
      ) {
        occupied.add(cell);
        return { x, z };
      }
    }
    for (let x = this.city.min; x <= this.city.max; x += 1) {
      for (let z = this.city.min; z <= this.city.max; z += 1) {
        const inOldDistrict = x >= oldMin && x <= oldMax && z >= oldMin && z <= oldMax;
        const cell = key(x, z);
        if (
          !inOldDistrict
          && !occupied.has(cell)
          && !this.city.water.has(cell)
          && !this.city.mountains.has(cell)
          && !this.isRoadOccupiedCell({ x, z })
        ) {
          occupied.add(cell);
          return { x, z };
        }
      }
    }
    return null;
  }

  advanceWeek() {
    this.week += 1;
    this.weekProgress = 0;
    for (const destination of this.destinations()) {
      destination.level = Math.min(4, 1 + Math.floor(this.week / 4));
    }
    if (this.week % 2 === 0) {
      const random = new Random(this.seed + this.week * 193);
      const occupied = new Set(this.city.buildings.map((building) => key(building.x, building.z)));
      const houses = this.houses();
      const source = houses[random.int(0, Math.max(0, houses.length - 1))];
      if (source) {
        const position = this.findOpenCityCell(random, occupied);
        if (position) {
          this.city.buildings.push({
            id: `h-${source.color}-week-${this.week}`,
            kind: 'house',
            color: source.color,
            level: 1,
            spawnTimer: 8 + random.next() * 10,
            ...position
          });
          this.cityRevision += 1;
        }
      }
    }
    this.pausedForReward = true;
  }

  findOpenCityCell(random, occupied) {
    for (let attempt = 0; attempt < 500; attempt += 1) {
      const x = random.int(this.city.min, this.city.max);
      const z = random.int(this.city.min, this.city.max);
      const cell = key(x, z);
      if (
        !occupied.has(cell)
        && !this.city.water.has(cell)
        && !this.city.mountains.has(cell)
        && !this.isRoadOccupiedCell({ x, z })
      ) {
        occupied.add(cell);
        return { x, z };
      }
    }
    for (let x = this.city.min; x <= this.city.max; x += 1) {
      for (let z = this.city.min; z <= this.city.max; z += 1) {
        const cell = key(x, z);
        if (
          !occupied.has(cell)
          && !this.city.water.has(cell)
          && !this.city.mountains.has(cell)
          && !this.isRoadOccupiedCell({ x, z })
        ) {
          occupied.add(cell);
          return { x, z };
        }
      }
    }
    return null;
  }

  isRoadOccupiedCell(point, clearance = 0.72) {
    for (const { a, b } of this.graph.serialize()) {
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const lengthSquared = dx * dx + dz * dz;
      const projection = lengthSquared === 0
        ? 0
        : ((point.x - a.x) * dx + (point.z - a.z) * dz) / lengthSquared;
      const t = Math.max(0, Math.min(1, projection));
      const nearest = {
        x: a.x + dx * t,
        z: a.z + dz * t
      };
      if (distance(point, nearest) <= clearance) return true;
    }
    return false;
  }

  rewardChoices() {
    const choices = [
      { key: 'roads', label: 'Road Tiles', amount: 24 },
      { key: 'bridges', label: 'Bridge', amount: 1 },
      { key: 'tunnels', label: 'Tunnel', amount: 1 },
      { key: 'lights', label: 'Traffic Light', amount: 1 },
      { key: 'roundabouts', label: 'Roundabout', amount: 1 },
      { key: 'motorways', label: 'Overbridge', amount: 1 }
    ];
    const picked = [];
    while (picked.length < 3) {
      const candidate = this.random.pick(choices);
      if (!picked.includes(candidate)) picked.push(candidate);
    }
    return picked;
  }

  applyReward(reward) {
    this.resources[reward.key] += reward.amount;
    this.pausedForReward = false;
    this.recordReplayEvent('reward:pick', { ...reward });
  }

  placeAddon(point, type, options = {}) {
    const id = key(point.x, point.z);
    if (!this.graph.hasNode(point.x, point.z)) return { ok: false, reason: 'Place it on an existing road node' };
    const degree = this.graph.neighbors(id).length;
    if (type === 'light' && degree < 2) return { ok: false, reason: 'Traffic lights require a junction' };
    if (type === 'roundabout' && degree < 3) return { ok: false, reason: 'Roundabouts require a three-way junction' };
    const resource = type === 'roundabout' ? 'roundabouts' : 'lights';
    if (this.resources[resource] <= 0) return { ok: false, reason: `No ${resource} left` };
    if (this.roadAddons.has(id)) return { ok: false, reason: 'Road node already has an upgrade' };
    this.roadAddons.set(id, type);
    if (options.ownerId) this.addonOwners.set(id, options.ownerId);
    else this.addonOwners.delete(id);
    if (type === 'light') this.trafficSignals.delete(id);
    this.invalidateTrafficNetwork([point], { rerouteStuck: true });
    this.resources[resource] -= 1;
    if (!options.silent) this.recordReplayEvent('addon:place', { node: id, type, ownerId: options.ownerId ?? null });
    return { ok: true };
  }

  recordReplayEvent(type, payload = {}) {
    this.replayEvents.push({
      sequence: ++this.replaySequence,
      time: Number(this.time.toFixed(3)),
      week: this.week,
      type,
      payload
    });
    if (this.replayEvents.length > 5000) this.replayEvents.shift();
  }

  replayState() {
    return this.replayEvents.map((event) => ({
      ...event,
      payload: structuredClone(event.payload)
    }));
  }

  replayFrame(eventCount = this.replayEvents.length) {
    const graph = new RoadGraph();
    const addons = new Map();
    const addonOwners = new Map();
    const events = this.replayEvents.slice(0, Math.max(0, Math.min(eventCount, this.replayEvents.length)));
    for (const event of events) {
      const { payload } = event;
      if (event.type === 'road:add') {
        this.applyReplayRoad(graph, payload.a, payload.b, payload.type ?? 'road', true, payload.direct, payload.ownerId);
      } else if (event.type === 'road:remove') {
        this.applyReplayRoad(graph, payload.a, payload.b, payload.type ?? 'road', false, payload.direct);
      } else if (event.type === 'addon:place') {
        addons.set(payload.node, payload.type);
        if (payload.ownerId) addonOwners.set(payload.node, payload.ownerId);
      } else if (event.type === 'addon:remove') {
        addons.delete(payload.node);
        addonOwners.delete(payload.node);
      }
    }
    return {
      index: events.length,
      total: this.replayEvents.length,
      event: events.at(-1) ?? null,
      roads: graph.serialize(),
      addons: [...addons.entries()],
      addonOwners: [...addonOwners.entries()]
    };
  }

  applyReplayRoad(graph, a, b, type, add, direct = false, ownerId = null) {
    if (!a || !b) return;
    if (direct || type === 'motorway') {
      if (add) graph.addEdge(a, b, type, ownerId);
      else graph.removeEdge(a, b);
      return;
    }
    if (a.x !== b.x && a.z !== b.z) return;
    const length = Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z));
    const dx = Math.sign(b.x - a.x);
    const dz = Math.sign(b.z - a.z);
    let previous = { ...a };
    for (let step = 1; step <= length; step += 1) {
      const next = { x: a.x + dx * step, z: a.z + dz * step };
      if (add) graph.addEdge(previous, next, type, ownerId);
      else graph.removeEdge(previous, next);
      previous = next;
    }
  }

  createReplayView(eventCount = this.replayEvents.length) {
    const view = new Simulation(this.mode, this.level);
    view.load(this.snapshot());
    const frame = this.replayFrame(eventCount);
    view.graph.load(frame.roads);
    view.roadAddons = new Map(frame.addons);
    view.addonOwners = new Map(frame.addonOwners);
    view.vehicles = [];
    for (const destination of view.destinations()) {
      destination.demand = 0;
      destination.overload = 0;
      destination.serviceRemaining = view.levelConfig.serviceTime;
    }
    view.time = frame.event?.time ?? 0;
    view.week = frame.event?.week ?? 1;
    view.gameOver = false;
    view.pausedForReward = false;
    return { view, frame };
  }

  destinationWarnings() {
    return this.destinations()
      .filter((destination) => destination.demand > 0)
      .map((destination) => ({
        recovering: false,
        id: destination.id,
        x: destination.x,
        z: destination.z,
        color: destination.color,
        demand: Math.ceil(destination.demand),
        overload: destination.overload,
        remaining: destination.serviceRemaining ?? this.levelConfig.serviceTime,
        progress: (destination.serviceRemaining ?? this.levelConfig.serviceTime) / this.levelConfig.serviceTime,
        failed: Boolean(destination.failed),
        severity: destination.failed
          ? 'failed'
          : destination.serviceRemaining <= 30
          ? 'critical'
          : destination.serviceRemaining <= 60 ? 'danger' : 'warning'
      }))
      .sort((a, b) => a.remaining - b.remaining);
  }

  updateMissions() {
    for (const mission of this.missions) {
      if (mission.complete) continue;
      const progress = mission.progress();
      const conditionMet = mission.condition ? mission.condition() : progress >= mission.target;
      if (conditionMet) {
        mission.complete = true;
        this.resources[mission.reward.key] += mission.reward.amount;
        mission.completedAt = this.time;
      }
    }
  }

  missionState() {
    return this.missions.map((mission) => ({
      id: mission.id,
      title: mission.title,
      text: mission.text,
      complete: mission.complete,
      target: mission.target,
      progress: Math.min(mission.target, mission.progress()),
      reward: mission.reward
    }));
  }

  missionCatalogState() {
    return {
      total: this.missionCatalog.length,
      cities: new Set(this.missionCatalog.map((mission) => mission.city)).size,
      samples: this.missionCatalog.slice(0, 6).map((mission) => ({
        id: mission.id,
        city: mission.city,
        title: mission.title,
        text: mission.text,
        target: mission.target,
        reward: mission.reward
      }))
    };
  }

  stats() {
    const avg = this.trips ? this.totalTravelTime / this.trips : 0;
    const waiting = this.vehicles.filter((car) => car.state === 'waiting').length;
    const congestion = this.vehicles.length ? Math.round((waiting / this.vehicles.length) * 100) : 0;
    const worstDemand = Math.max(0, ...this.destinations().map((item) => item.demand));
    const urgent = this.destinations()
      .filter((item) => item.demand > 0)
      .map((item) => item.serviceRemaining ?? this.levelConfig.serviceTime);
    const vehicleStates = this.vehicles.reduce((states, car) => {
      states[car.state] = (states[car.state] ?? 0) + 1;
      return states;
    }, {});
    return {
      week: this.week,
      trips: this.trips,
      vehicles: this.vehicles.length,
      congestion,
      avgTravel: avg,
      population: this.houses().reduce((sum, house) => sum + house.level * 4, 0),
      worstDemand,
      failureRemaining: this.config.failState && urgent.length ? Math.min(...urgent) : null,
      vehicleStates,
      replayEvents: this.replayEvents.length,
      weekProgress: this.weekProgress,
      districtLevel: this.districtLevel,
      expansionProgress: Math.min(
        1,
        this.playerRoadTiles / this.nextExpansionRoads,
        this.trips / this.nextExpansionTrips
      ),
      expansionRequirements: {
        roads: this.nextExpansionRoads,
        trips: this.nextExpansionTrips,
        missionsComplete: this.missions.every((mission) => mission.complete)
      }
    };
  }

  snapshot() {
    return {
      mode: this.mode,
      level: this.level,
      mapId: this.mapId,
      seed: this.seed,
      week: this.week,
      time: this.time,
      resources: this.resources,
      trips: this.trips,
      totalTravelTime: this.totalTravelTime,
      playerRoadTiles: this.playerRoadTiles,
      districtLevel: this.districtLevel,
      nextExpansionRoads: this.nextExpansionRoads,
      nextExpansionTrips: this.nextExpansionTrips,
      city: {
        ...this.city,
        buildings: this.city.buildings.map((building) => ({ ...building })),
        water: [...this.city.water],
        mountains: [...this.city.mountains],
        parks: [...this.city.parks]
      },
      roads: this.graph.serialize(),
      crossings: [...this.crossings.values()].map((crossing) => ({
        id: crossing.id,
        kind: crossing.kind,
        free: crossing.free,
        axis: crossing.axis,
        edges: [...crossing.edges]
      })),
      roadAddons: [...this.roadAddons.entries()],
      addonOwners: [...this.addonOwners.entries()],
      replayEvents: this.replayState(),
      missions: this.missions.map((mission) => ({
        id: mission.id,
        complete: mission.complete,
        completedAt: mission.completedAt
      }))
    };
  }

  load(snapshot) {
    for (const vehicle of this.vehicles) this.recycleVehicle(vehicle);
    this.mode = snapshot.mode;
    this.config = MODES[this.mode];
    this.level = LEVELS[snapshot.level] ? snapshot.level : 'level1';
    this.levelConfig = LEVELS[this.level];
    this.mapId = snapshot.mapId ?? snapshot.city?.mapId ?? 'procedural';
    this.seed = snapshot.seed;
    this.week = snapshot.week;
    this.time = snapshot.time;
    this.resources = snapshot.resources;
    this.trips = snapshot.trips;
    this.totalTravelTime = snapshot.totalTravelTime;
    this.playerRoadTiles = snapshot.playerRoadTiles ?? 0;
    this.districtLevel = snapshot.districtLevel ?? 1;
    this.nextExpansionRoads = snapshot.nextExpansionRoads ?? 55;
    this.nextExpansionTrips = snapshot.nextExpansionTrips ?? 45;
    this.cityRevision = 1;
    this.city = {
      ...snapshot.city,
      mapId: snapshot.city.mapId ?? this.mapId,
      buildings: snapshot.city.buildings.map((building) => ({ ...building })),
      water: new Set(snapshot.city.water),
      mountains: new Set(snapshot.city.mountains),
      parks: new Set(snapshot.city.parks)
    };
    for (const destination of this.destinations()) {
      destination.serviceRemaining ??= this.levelConfig.serviceTime;
      destination.demandAccumulator ??= 0;
      destination.failed ??= false;
    }
    this.graph.load(snapshot.roads);
    this.restoreCrossings(snapshot.crossings);
    this.roadAddons = new Map(snapshot.roadAddons ?? []);
    this.addonOwners = new Map(snapshot.addonOwners ?? []);
    this.trafficSignals = new Map();
    this.junctionLocks = new Map();
    this.replayEvents = structuredClone(snapshot.replayEvents ?? []);
    this.replaySequence = Math.max(0, ...this.replayEvents.map((event) => event.sequence ?? 0));
    this.missions = this.createMissions();
    for (const savedMission of snapshot.missions ?? []) {
      const mission = this.missions.find((item) => item.id === savedMission.id);
      if (mission) {
        mission.complete = savedMission.complete;
        mission.completedAt = savedMission.completedAt;
      }
    }
    this.vehicles = [];
    this.pausedForReward = false;
    this.gameOver = false;
  }

  restoreCrossings(savedCrossings) {
    this.crossings = new Map();
    this.edgeCrossings = new Map();
    this.crossingSequence = 0;
    if (savedCrossings?.length) {
      for (const saved of savedCrossings) {
        const crossing = {
          id: saved.id,
          kind: saved.kind,
          free: Boolean(saved.free),
          axis: saved.axis ?? this.crossingAxis(saved.edges[0]),
          edges: new Set(saved.edges.filter((edgeId) => this.graph.special.has(edgeId)))
        };
        if (crossing.edges.size === 0) continue;
        this.crossings.set(crossing.id, crossing);
        for (const edgeId of crossing.edges) this.edgeCrossings.set(edgeId, crossing.id);
        const sequence = Number(crossing.id.split('-').at(-1));
        if (Number.isFinite(sequence)) this.crossingSequence = Math.max(this.crossingSequence, sequence);
      }
      return;
    }
    this.inferCrossingsFromGraph();
  }

  inferCrossingsFromGraph() {
    const visited = new Set();
    for (const [edgeId, type] of this.graph.special.entries()) {
      if (!['bridge', 'tunnel'].includes(type) || visited.has(edgeId)) continue;
      const id = this.createCrossing(type, false, this.crossingAxis(edgeId));
      const queue = [edgeId];
      while (queue.length) {
        const currentEdgeId = queue.shift();
        if (visited.has(currentEdgeId) || this.graph.special.get(currentEdgeId) !== type) continue;
        visited.add(currentEdgeId);
        const [aKey, bKey] = currentEdgeId.split('|');
        this.crossings.get(id).edges.add(currentEdgeId);
        this.edgeCrossings.set(currentEdgeId, id);
        for (const endpointKey of [aKey, bKey]) {
          for (const neighborKey of this.graph.neighbors(endpointKey)) {
            const neighborEdgeId = this.graph.edgeKey(endpointKey, neighborKey);
            if (!visited.has(neighborEdgeId) && this.graph.special.get(neighborEdgeId) === type) {
              queue.push(neighborEdgeId);
            }
          }
        }
      }
    }
  }

  crossingAxis(edgeId) {
    if (!edgeId) return null;
    const [a, b] = edgeId.split('|').map((id) => this.graph.node(id));
    return a?.z === b?.z ? 'horizontal' : 'vertical';
  }
}

function distanceToSegment(point, a, b) {
  const abx = b.x - a.x;
  const abz = b.z - a.z;
  const apx = point.x - a.x;
  const apz = point.z - a.z;
  const lengthSq = abx * abx + abz * abz;
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, (apx * abx + apz * abz) / lengthSq));
  const closest = { x: a.x + abx * t, z: a.z + abz * t };
  return Math.hypot(point.x - closest.x, point.z - closest.z);
}
