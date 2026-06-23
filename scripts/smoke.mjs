import { chromium } from 'playwright-core';
import { Game } from '../src/game/Game.js';
import { Renderer } from '../src/game/Renderer.js';
import { Simulation } from '../src/simulation/Simulation.js';
import { generateCity } from '../src/maps/cityGenerator.js';
import { key } from '../src/core/math.js';

const sim = new Simulation('classic');
sim.city.water.clear();
sim.city.mountains.clear();
const house = sim.houses()[0];
const destination = sim.destinations().find((item) => item.color === house.color);
sim.createTrip(house);
const cleanMapCheck = {
  initialRoads: sim.graph.serialize().length,
  vehiclesWithoutRoads: sim.vehicles.length
};

for (let i = 0; i < 600; i += 1) sim.update(0.1);
const pacingCheck = {
  gameOverAfterOneMinuteWithoutRoads: sim.gameOver,
  worstDemandAfterOneMinute: sim.stats().worstDemand
};

sim.addRoadSegment({ x: house.x, z: house.z }, { x: house.x, z: destination.z }, 'road', true);
sim.addRoadSegment({ x: house.x, z: destination.z }, { x: destination.x, z: destination.z }, 'road', true);
sim.createTrip(house);
const plantedRoadCheck = {
  plantedRoads: sim.graph.serialize().length,
  vehiclesWithRoads: sim.vehicles.length
};

const returnSim = new Simulation('classic');
returnSim.city.water.clear();
returnSim.city.mountains.clear();
const returnHouse = returnSim.houses()[0];
const returnDestination = returnSim.destinations().find((item) => item.color === returnHouse.color);
returnSim.addRoadSegment(
  { x: returnHouse.x, z: returnHouse.z },
  { x: returnHouse.x, z: returnDestination.z },
  'road',
  true
);
returnSim.addRoadSegment(
  { x: returnHouse.x, z: returnDestination.z },
  { x: returnDestination.x, z: returnDestination.z },
  'road',
  true
);
returnSim.createTrip(returnHouse);
const returningCar = returnSim.vehicles[0];
returningCar.pathIndex = returningCar.path.length - 1;
returningCar.progress = 0;
returnSim.updateVehicles(0.1);
const arrivedState = returningCar.state;
const tripsAfterArrival = returnSim.trips;
const transitionRenderer = Object.create(Renderer.prototype);
transitionRenderer.sim = returnSim;
returningCar.dwellRemaining = returningCar.dwellDuration;
const parkingEntryPose = transitionRenderer.vehiclePose(returningCar);
returningCar.dwellRemaining = 0;
const parkingExitPose = transitionRenderer.vehiclePose(returningCar);
returningCar.dwellRemaining = returningCar.dwellDuration;
returnSim.updateVehicles(4.6);
const returnStarted = returningCar.returning && returningCar.state === 'returning';
const returnRoadPose = transitionRenderer.vehiclePose(returningCar);
const returnTarget = returningCar.path.at(-1);
for (let i = 0; i < 500 && returnSim.vehicles.length; i += 1) returnSim.updateVehicles(0.1);
const removedAfterHome = returnSim.vehicles.length === 0;
const pooledVehicleCount = returnSim.vehiclePoolStats().available;
returnSim.createTrip(returnHouse);
const reusedVehicle = returnSim.vehicles[0] === returningCar;
const returnTripCheck = {
  arrivedState,
  tripsAfterArrival,
  returnStarted,
  returnsToOrigin: returnTarget.x === returnHouse.x && returnTarget.z === returnHouse.z,
  removedAfterHome,
  scoredOnce: returnSim.trips === 1,
  pooledVehicleCount,
  reusedVehicle,
  entryContinuous: Math.hypot(
    parkingEntryPose.x - returnDestination.x,
    parkingEntryPose.z - returnDestination.z
  ) < 0.25,
  exitContinuous: Math.hypot(
    parkingExitPose.x - returnRoadPose.x,
    parkingExitPose.z - returnRoadPose.z
  ) < 0.001
};

const parkingSim = new Simulation('sandbox', 'level1');
const parkingDestination = parkingSim.destinations()[0];
const parkedA = { id: 'park-a', destinationId: parkingDestination.id };
const parkedB = { id: 'park-b', destinationId: parkingDestination.id };
parkingSim.vehicles = [parkedA, parkedB];
parkingSim.completeTrip(parkedA);
parkingSim.completeTrip(parkedB);
const parkingRenderer = Object.create(Renderer.prototype);
parkingRenderer.sim = parkingSim;
const parkedPoseA = parkingRenderer.parkedVehiclePose(parkedA, parkingDestination);
const parkedPoseB = parkingRenderer.parkedVehiclePose(parkedB, parkingDestination);
const parkingCheck = {
  distinctSlots: parkedA.parkingSlot !== parkedB.parkingSlot,
  distinctPoses: parkedPoseA.x !== parkedPoseB.x || parkedPoseA.z !== parkedPoseB.z,
  bothArrived: parkedA.state === 'arrived' && parkedB.state === 'arrived'
};

const realMapSim = new Simulation('sandbox', 'level2', 'manhattan');
const realMapEdges = realMapSim.graph.serialize();
const alternateMapSim = new Simulation('sandbox', 'level2', 'manhattan');
const alternateHouse = alternateMapSim.houses()[0];
const alternateDestination = alternateMapSim.destinations().find((item) => item.color === alternateHouse.color);
const primaryRoute = alternateMapSim.findTrafficAwarePath(alternateHouse, alternateDestination);
const blockedIndex = Math.max(1, Math.floor(primaryRoute.length / 2));
alternateMapSim.graph.removeEdge(primaryRoute[blockedIndex - 1], primaryRoute[blockedIndex]);
const alternateRoute = alternateMapSim.findTrafficAwarePath(alternateHouse, alternateDestination);
const realMapSnapshot = realMapSim.snapshot();
const restoredRealMap = new Simulation('sandbox', 'level1');
restoredRealMap.load(realMapSnapshot);
const realMapCheck = {
  mapId: realMapSim.mapId,
  starterRoads: realMapSim.graph.serialize().length,
  starterControls: realMapSim.roadAddons.size,
  restoredMapId: restoredRealMap.mapId,
  restoredRoads: restoredRealMap.graph.serialize().length,
  mapName: restoredRealMap.city.mapName,
  source: restoredRealMap.city.mapSource?.provider,
  diagonalRoads: realMapEdges.filter((edge) => edge.a.x !== edge.b.x && edge.a.z !== edge.b.z).length,
  junctions: [...realMapSim.graph.nodes.keys()].filter((id) => realMapSim.graph.neighbors(id).length >= 3).length,
  alternateRouteAfterClosure: alternateRoute.length
};

const diagonalRoadSim = new Simulation('sandbox', 'level1');
diagonalRoadSim.city.water.clear();
diagonalRoadSim.city.mountains.clear();
const diagonalHouse = diagonalRoadSim.houses()[0];
const diagonalDestination = diagonalRoadSim.destinations().find((item) => item.color === diagonalHouse.color);
const diagonalRoadResult = diagonalRoadSim.addRoadSegment(diagonalHouse, diagonalDestination, 'road', true);
const diagonalEdges = diagonalRoadSim.graph.serialize().filter((edge) => (
  edge.a.x !== edge.b.x && edge.a.z !== edge.b.z
));
const diagonalBridgeSim = new Simulation('sandbox', 'level1');
diagonalBridgeSim.city.water.clear();
diagonalBridgeSim.city.mountains.clear();
diagonalBridgeSim.city.water.add('1,1');
const diagonalBridgeResult = diagonalBridgeSim.addRoadSegment({ x: 0, z: 0 }, { x: 2, z: 2 }, 'road');
const diagonalBridgeRenderer = Object.create(Renderer.prototype);
diagonalBridgeRenderer.sim = diagonalBridgeSim;
const diagonalInfrastructureCheck = {
  roadOk: diagonalRoadResult.ok,
  roadHasDiagonal: diagonalEdges.length > 0,
  routeLength: diagonalRoadSim.findTrafficAwarePath(diagonalHouse, diagonalDestination).length,
  bridgeOk: diagonalBridgeResult.ok,
  bridgeUsed: diagonalBridgeResult.bridgesUsed,
  bridgeMidElevation: diagonalBridgeRenderer.bridgeEndpointElevation({ x: 1, z: 1 }),
  bridgeFractionalElevation: diagonalBridgeRenderer.bridgeEndpointElevation({ x: 0.5, z: 0.5 }),
  roadElevation: diagonalBridgeRenderer.roadElevation('road'),
  bridgeDiagonalEdges: diagonalBridgeSim.graph.serialize().filter((edge) => (
    edge.type === 'bridge'
    && edge.a.x !== edge.b.x
    && edge.a.z !== edge.b.z
  )).length,
  overbridgeOk: (() => {
    const sim = new Simulation('sandbox', 'level1');
    sim.addRoadSegment({ x: 0, z: 0 }, { x: 1, z: 0 }, 'road', true);
    sim.addRoadSegment({ x: 4, z: 3 }, { x: 5, z: 3 }, 'road', true);
    return sim.addMotorway({ x: 1, z: 0 }, { x: 4, z: 3 }).ok;
  })()
};

const missionCatalogCheck = sim.missionCatalogState();

const clearSim = new Simulation('classic');
clearSim.addRoadSegment({ x: 0, z: 0 }, { x: 2, z: 0 }, 'road', true);
const roadsBeforeRightClear = clearSim.graph.serialize().length;
const clearResult = clearSim.removePlacedElementNear({ x: 0.52, z: 0.08 });
const rightClickClearCheck = {
  ok: clearResult.ok,
  roadsBefore: roadsBeforeRightClear,
  roadsAfter: clearSim.graph.serialize().length,
  remainingNodes: clearSim.graph.nodes.size
};

const crossingSim = new Simulation('classic', 'level2');
crossingSim.city.water.clear();
crossingSim.city.mountains.clear();
crossingSim.city.water.add(key(0, 0));
crossingSim.city.water.add(key(1, 0));
const bridgeInventoryBefore = crossingSim.resources.bridges;
const bridgeResult = crossingSim.addRoadSegment({ x: -1, z: 0 }, { x: 2, z: 0 });
const bridgeEdges = crossingSim.graph.serialize().filter((edge) => edge.type === 'bridge');
const bridgeCrossingsAfterBuild = crossingSim.crossings.size;
const bridgeInventoryAfterBuild = crossingSim.resources.bridges;
const duplicateBridgeResult = crossingSim.addRoadSegment({ x: -1, z: 0 }, { x: 2, z: 0 });
const middleBridge = bridgeEdges.find((edge) => (
  (edge.a.x === 0 && edge.b.x === 1) || (edge.a.x === 1 && edge.b.x === 0)
));
crossingSim.removeRoadTileNear({
  x: (middleBridge.a.x + middleBridge.b.x) / 2,
  z: (middleBridge.a.z + middleBridge.b.z) / 2
});
const bridgeInventoryAfterPartialRemoval = crossingSim.resources.bridges;
for (const edge of [...crossingSim.graph.serialize()]) crossingSim.removeRoadSegment(edge.a, edge.b);
const bridgeInventoryAfterFullRemoval = crossingSim.resources.bridges;

const bentBridgeSim = new Simulation('classic', 'level2');
bentBridgeSim.city.water.clear();
bentBridgeSim.city.mountains.clear();
bentBridgeSim.city.water.add(key(0, 0));
bentBridgeSim.city.water.add(key(1, 0));
bentBridgeSim.city.water.add(key(1, 1));
const straightBridge = bentBridgeSim.addRoadSegment({ x: -1, z: 0 }, { x: 1, z: 0 });
const bentBridge = bentBridgeSim.addRoadSegment({ x: 1, z: 0 }, { x: 1, z: 1 });

const doubleCrossingSim = new Simulation('classic', 'level2');
doubleCrossingSim.city.water.clear();
doubleCrossingSim.city.mountains.clear();
doubleCrossingSim.city.water.add(key(-2, 0));
doubleCrossingSim.city.water.add(key(2, 0));
const doubleBridgeInventoryBefore = doubleCrossingSim.resources.bridges;
const doubleBridge = doubleCrossingSim.addRoadSegment({ x: -3, z: 0 }, { x: 3, z: 0 });

const atomicPathSim = new Simulation('classic', 'level2');
atomicPathSim.city.water.clear();
atomicPathSim.city.mountains.clear();
atomicPathSim.city.water.add(key(-2, 0));
atomicPathSim.city.water.add(key(2, 0));
atomicPathSim.resources.bridges = 1;
const atomicResourcesBefore = { ...atomicPathSim.resources };
const atomicReplayBefore = atomicPathSim.replayEvents.length;
const atomicPath = [];
for (let x = -3; x <= 3; x += 1) atomicPath.push({ x, z: 0 });
const atomicFailure = atomicPathSim.addRoadPath(atomicPath, 'road');
const atomicPreview = atomicPathSim.validateRoadPath([
  { x: -3, z: 1 },
  { x: -2, z: 1 },
  { x: -1, z: 1 }
]);

const crossingSnapshot = bentBridgeSim.snapshot();
const restoredCrossingSim = new Simulation('classic');
restoredCrossingSim.load(crossingSnapshot);
const crossingResourceCheck = {
  bridgeResult,
  bridgeEdges: bridgeEdges.length,
  bridgeCrossingsAfterBuild,
  bridgeInventoryBefore,
  bridgeInventoryAfterBuild,
  duplicateRoadsUsed: duplicateBridgeResult.roadsUsed,
  bridgeInventoryAfterPartialRemoval,
  bridgeInventoryAfterFullRemoval,
  straightBridgeOk: straightBridge.ok,
  bentBridgeRejected: !bentBridge.ok,
  bentBridgeReason: bentBridge.reason,
  doubleBridgesUsed: doubleBridge.bridgesUsed,
  doubleBridgeInventoryDelta: doubleBridgeInventoryBefore - doubleCrossingSim.resources.bridges,
  atomicFailureRejected: !atomicFailure.ok,
  atomicRoadsAfterFailure: atomicPathSim.graph.serialize().length,
  atomicResourcesRestored: JSON.stringify(atomicPathSim.resources) === JSON.stringify(atomicResourcesBefore),
  atomicReplayRestored: atomicPathSim.replayEvents.length === atomicReplayBefore,
  previewValid: atomicPreview.ok,
  previewLeavesRoadsUnchanged: atomicPathSim.graph.serialize().length === 0,
  restoredCrossings: restoredCrossingSim.crossings.size,
  restoredCrossingEdges: restoredCrossingSim.edgeCrossings.size
};
const bridgePoseHarness = {
  sim: bentBridgeSim,
  roadElevation: Renderer.prototype.roadElevation,
  bridgeEndpointElevation: Renderer.prototype.bridgeEndpointElevation,
  roadEdgeProfile: Renderer.prototype.roadEdgeProfile,
  bridgeCurve: Renderer.prototype.bridgeCurve,
  roundaboutPose: Renderer.prototype.roundaboutPose,
  roadVehiclePose: Renderer.prototype.roadVehiclePose
};
const bridgeRampProfile = Renderer.prototype.roadEdgeProfile.call(
  bridgePoseHarness,
  { x: -1, z: 0 },
  { x: 0, z: 0 },
  'bridge'
);
const bridgeRampPose = Renderer.prototype.vehiclePose.call(bridgePoseHarness, {
  path: [{ x: -1, z: 0 }, { x: 0, z: 0 }, { x: 1, z: 0 }],
  pathIndex: 0,
  progress: 0.5
});
const bridgeRampStartPose = Renderer.prototype.vehiclePose.call(bridgePoseHarness, {
  path: [{ x: -1, z: 0 }, { x: 0, z: 0 }, { x: 1, z: 0 }],
  pathIndex: 0,
  progress: 0.01
});
const bridgeQuarterPose = Renderer.prototype.vehiclePose.call(bridgePoseHarness, {
  path: [{ x: -1, z: 0 }, { x: 0, z: 0 }, { x: 1, z: 0 }],
  pathIndex: 0,
  progress: 0.25
});
const bridgeQuarterDeckY = Renderer.prototype.bridgeCurve.call(
  bridgePoseHarness,
  { x: -1, z: 0 },
  { x: 0, z: 0 }
).getPoint(0.25).y;
const bridgeDeckPose = Renderer.prototype.vehiclePose.call(bridgePoseHarness, {
  path: [{ x: 0, z: 0 }, { x: 1, z: 0 }],
  pathIndex: 0,
  progress: 0.5
});
const bridgeMotionCheck = {
  rampRise: bridgeRampProfile.rise,
  rampSlope: bridgeRampProfile.slope,
  rampVehicleY: bridgeRampPose.y,
  rampVehicleDY: bridgeRampPose.dy,
  rampStartDY: bridgeRampStartPose.dy,
  deckPoseAlignment: Math.abs(bridgeQuarterPose.y - (bridgeQuarterDeckY + 0.35)),
  deckVehicleY: bridgeDeckPose.y,
  aboveDeck: bridgeDeckPose.y > bridgePoseHarness.roadElevation.call(bridgePoseHarness, 'bridge') + 0.2
};

const motorwaySim = new Simulation('classic', 'level2');
motorwaySim.city.water.clear();
motorwaySim.city.mountains.clear();
motorwaySim.addRoadSegment({ x: -4, z: -2 }, { x: -3, z: -2 }, 'road', true);
motorwaySim.addRoadSegment({ x: 4, z: 3 }, { x: 3, z: 3 }, 'road', true);
const motorwayBefore = motorwaySim.resources.motorways;
const motorwayRoadsBefore = motorwaySim.resources.roads;
const motorwayResult = motorwaySim.addRoadPath(
  [{ x: -3, z: -2 }, { x: 3, z: 3 }],
  'motorway'
);
const motorwayEdge = motorwaySim.graph.serialize().find((edge) => edge.type === 'motorway');
const motorwayPoseHarness = {
  sim: motorwaySim,
  roadElevation: Renderer.prototype.roadElevation,
  bridgeEndpointElevation: Renderer.prototype.bridgeEndpointElevation,
  roadEdgeProfile: Renderer.prototype.roadEdgeProfile,
  roundaboutPose: Renderer.prototype.roundaboutPose,
  roundaboutCurve: Renderer.prototype.roundaboutCurve,
  roadVehiclePose: Renderer.prototype.roadVehiclePose,
  motorwayPose: Renderer.prototype.motorwayPose,
  motorwayConnectionNode: Renderer.prototype.motorwayConnectionNode,
  motorwayCurve: Renderer.prototype.motorwayCurve
};
const motorwayPose = Renderer.prototype.motorwayPose.call(
  motorwayPoseHarness,
  motorwayEdge.a,
  motorwayEdge.b,
  0.5
);
const reverseMotorwayPose = Renderer.prototype.motorwayPose.call(
  motorwayPoseHarness,
  motorwayEdge.b,
  motorwayEdge.a,
  0.5
);
const motorwayStartPose = Renderer.prototype.motorwayPose.call(
  motorwayPoseHarness,
  motorwayEdge.a,
  motorwayEdge.b,
  0.001,
  { x: -4, z: -2 }
);
const motorwayStartCenter = Renderer.prototype.motorwayCurve.call(
  motorwayPoseHarness,
  motorwayEdge.a,
  motorwayEdge.b,
  { x: -4, z: -2 },
  { x: 4, z: 3 }
).getPoint(0.001);
const expectedMotorwayStart = {
  x: motorwayStartCenter.x,
  z: motorwayStartCenter.z - 0.16 * 4
};
const motorwayHandoffPath = [
  { x: -4, z: -2 },
  { x: -3, z: -2 },
  { x: 3, z: 3 },
  { x: 4, z: 3 }
];
const entryRoadPose = Renderer.prototype.vehiclePose.call(motorwayPoseHarness, {
  path: motorwayHandoffPath,
  pathIndex: 0,
  progress: 0.999
});
const entryOverbridgePose = Renderer.prototype.vehiclePose.call(motorwayPoseHarness, {
  path: motorwayHandoffPath,
  pathIndex: 1,
  progress: 0.001
});
const exitOverbridgePose = Renderer.prototype.vehiclePose.call(motorwayPoseHarness, {
  path: motorwayHandoffPath,
  pathIndex: 1,
  progress: 0.999
});
const exitRoadPose = Renderer.prototype.vehiclePose.call(motorwayPoseHarness, {
  path: motorwayHandoffPath,
  pathIndex: 2,
  progress: 0.001
});
const overbridgeDeckCurve = Renderer.prototype.motorwayCurve.call(
  motorwayPoseHarness,
  motorwayEdge.a,
  motorwayEdge.b
);
const reverseOverbridgeDeckCurve = Renderer.prototype.motorwayCurve.call(
  motorwayPoseHarness,
  motorwayEdge.b,
  motorwayEdge.a
);
let maximumDeckOffset = 0;
let minimumDeckClearance = Infinity;
for (let step = 0; step <= 40; step += 1) {
  const progress = step / 40;
  const forwardPose = Renderer.prototype.motorwayPose.call(
    motorwayPoseHarness,
    motorwayEdge.a,
    motorwayEdge.b,
    progress,
    { x: -4, z: -2 },
    { x: 4, z: 3 }
  );
  const reversePose = Renderer.prototype.motorwayPose.call(
    motorwayPoseHarness,
    motorwayEdge.b,
    motorwayEdge.a,
    progress,
    { x: 4, z: 3 },
    { x: -4, z: -2 }
  );
  for (const [pose, center] of [
    [forwardPose, overbridgeDeckCurve.getPoint(progress)],
    [reversePose, reverseOverbridgeDeckCurve.getPoint(progress)]
  ]) {
    maximumDeckOffset = Math.max(
      maximumDeckOffset,
      Math.hypot(pose.x * 4 - center.x, pose.z * 4 - center.z)
    );
    minimumDeckClearance = Math.min(minimumDeckClearance, pose.y - center.y);
  }
}
const motorwaySnapshot = motorwaySim.snapshot();
const motorwayReplay = motorwaySim.replayFrame();
const motorwayRemoval = motorwaySim.removeRoadTileNear({
  x: (motorwayEdge.a.x + motorwayEdge.b.x) / 2,
  z: (motorwayEdge.a.z + motorwayEdge.b.z) / 2
});
const motorwayCheck = {
  placed: motorwayResult.ok && motorwayResult.motorwayPlaced,
  diagonal: motorwayEdge.a.x !== motorwayEdge.b.x && motorwayEdge.a.z !== motorwayEdge.b.z,
  directEdgeCount: motorwaySim.graph.serialize().filter((edge) => edge.type === 'motorway').length,
  motorwaysUsed: motorwayBefore - motorwaySim.resources.motorways + (motorwayRemoval.ok ? 1 : 0),
  roadsUnchanged: motorwaySim.resources.roads === motorwayRoadsBefore,
  elevatedPose: motorwayPose.y > 2,
  curvedTangent: Math.abs(motorwayPose.dx) > 0 && Math.abs(motorwayPose.dz) > 0,
  opposingLaneSeparation: Math.hypot(
    (motorwayPose.x - reverseMotorwayPose.x) * 4,
    (motorwayPose.z - reverseMotorwayPose.z) * 4
  ),
  smoothRampLaneEntry: Math.hypot(
    motorwayStartPose.x * 4 - expectedMotorwayStart.x,
    motorwayStartPose.z * 4 - expectedMotorwayStart.z
  ),
  entryHandoffDistance: Math.hypot(
    entryRoadPose.x - entryOverbridgePose.x,
    entryRoadPose.z - entryOverbridgePose.z
  ),
  exitHandoffDistance: Math.hypot(
    exitOverbridgePose.x - exitRoadPose.x,
    exitOverbridgePose.z - exitRoadPose.z
  ),
  entryDirectionDot: (
    entryRoadPose.dx * entryOverbridgePose.dx + entryRoadPose.dz * entryOverbridgePose.dz
  ) / (
    Math.hypot(entryRoadPose.dx, entryRoadPose.dz)
    * Math.hypot(entryOverbridgePose.dx, entryOverbridgePose.dz)
  ),
  exitDirectionDot: (
    exitOverbridgePose.dx * exitRoadPose.dx + exitOverbridgePose.dz * exitRoadPose.dz
  ) / (
    Math.hypot(exitOverbridgePose.dx, exitOverbridgePose.dz)
    * Math.hypot(exitRoadPose.dx, exitRoadPose.dz)
  ),
  maximumDeckOffset,
  minimumDeckClearance,
  replayDirect: motorwayReplay.roads.some((edge) => edge.type === 'motorway'),
  snapshotDirect: motorwaySnapshot.roads.some((edge) => edge.type === 'motorway'),
  removed: motorwayRemoval.ok,
  motorwayRefunded: motorwaySim.resources.motorways === motorwayBefore
};

const overbridgeEditSim = new Simulation('classic', 'level2');
overbridgeEditSim.city.water.clear();
overbridgeEditSim.city.mountains.clear();
overbridgeEditSim.addRoadSegment({ x: -4, z: 0 }, { x: -2, z: 0 }, 'road', true);
overbridgeEditSim.addRoadSegment({ x: -2, z: 0 }, { x: -2, z: 2 }, 'road', true);
overbridgeEditSim.addRoadSegment({ x: 2, z: 0 }, { x: 4, z: 0 }, 'road', true);
const overbridgeInventoryBefore = overbridgeEditSim.resources.motorways;
overbridgeEditSim.addMotorway({ x: -2, z: 0 }, { x: 2, z: 0 });
const overbridgeInventoryAfterPlacement = overbridgeEditSim.resources.motorways;
const endpointEdit = overbridgeEditSim.findMotorwayEndpointNear({ x: -2.05, z: 0.04 });
const invalidMove = overbridgeEditSim.moveMotorwayEndpoint(endpointEdit, {
  x: overbridgeEditSim.city.min - 1,
  z: 0
});
const moveResult = overbridgeEditSim.moveMotorwayEndpoint(endpointEdit, { x: -2, z: 2 });
const overbridgeEditCheck = {
  endpointFound: endpointEdit?.endpoint === 'a' || endpointEdit?.endpoint === 'b',
  outsideRejected: !invalidMove.ok,
  moved: moveResult.ok && moveResult.motorwayMoved,
  oldEdgeRemoved: !overbridgeEditSim.graph.hasEdge({ x: -2, z: 0 }, { x: 2, z: 0 }),
  newEdgePresent: overbridgeEditSim.graph.hasEdge({ x: -2, z: 2 }, { x: 2, z: 0 }),
  inventoryUsedOnlyOnce: overbridgeInventoryBefore - overbridgeInventoryAfterPlacement === 1
    && overbridgeEditSim.resources.motorways === overbridgeInventoryAfterPlacement,
  replayedMove: overbridgeEditSim.replayState().slice(-2).map((event) => event.type).join(',')
    === 'road:remove,road:add'
};

const boundarySim = new Simulation('classic');
boundarySim.city.water.clear();
boundarySim.city.mountains.clear();
const boundaryRoadCount = boundarySim.graph.serialize().length;
const outsideRoadResult = boundarySim.addRoadSegment(
  { x: boundarySim.city.max, z: 0 },
  { x: boundarySim.city.max + 1, z: 0 },
  'road',
  true
);
boundarySim.graph.addNode(boundarySim.city.max + 1, 1);
boundarySim.graph.addNode(0, 1);
const outsideOverbridgeResult = boundarySim.addMotorway(
  { x: 0, z: 1 },
  { x: boundarySim.city.max + 1, z: 1 },
  true
);
const mapBoundaryCheck = {
  roadRejected: !outsideRoadResult.ok,
  overbridgeRejected: !outsideOverbridgeResult.ok,
  noRoadAdded: boundarySim.graph.serialize().length === boundaryRoadCount
};

const addonSim = new Simulation('classic');
addonSim.city.water.clear();
addonSim.city.mountains.clear();
addonSim.addRoadSegment({ x: 0, z: 0 }, { x: 1, z: 0 }, 'road', true);
addonSim.addRoadSegment({ x: 0, z: 0 }, { x: -1, z: 0 }, 'road', true);
addonSim.addRoadSegment({ x: 0, z: 0 }, { x: 0, z: 1 }, 'road', true);
const lightBefore = addonSim.resources.lights;
addonSim.placeAddon({ x: 0, z: 0 }, 'light');
const lightRemoved = addonSim.removePlacedElementNear({ x: 0.04, z: 0.02 });
const roundaboutBefore = addonSim.resources.roundabouts;
addonSim.placeAddon({ x: 0, z: 0 }, 'roundabout');
const roundaboutRemoved = addonSim.removePlacedElementNear({ x: 0.02, z: 0.03 });
const addonClearCheck = {
  lightRemoved: lightRemoved.kind === 'light',
  lightRefunded: addonSim.resources.lights === lightBefore,
  roundaboutRemoved: roundaboutRemoved.kind === 'roundabout',
  roundaboutRefunded: addonSim.resources.roundabouts === roundaboutBefore,
  roadRemains: addonSim.graph.serialize().length === 3
};

const trafficSim = new Simulation('classic');
trafficSim.addRoadSegment({ x: -1, z: 0 }, { x: 1, z: 0 }, 'road', true);
trafficSim.addRoadSegment({ x: 0, z: -1 }, { x: 0, z: 1 }, 'road', true);
const signalPlaced = trafficSim.placeAddon({ x: 0, z: 0 }, 'light');
trafficSim.time = 0;
const signalCheck = {
  placed: signalPlaced.ok,
  phase: trafficSim.trafficLightPhase({ x: 0, z: 0 }),
  verticalAllowed: trafficSim.trafficLightAllows({ x: 0, z: -1 }, { x: 0, z: 0 }),
  horizontalAllowed: trafficSim.trafficLightAllows({ x: -1, z: 0 }, { x: 0, z: 0 })
};

trafficSim.vehicles = [
  {
    id: 'horizontal',
    path: [{ x: -1, z: 0 }, { x: 0, z: 0 }, { x: 1, z: 0 }],
    pathIndex: 0,
    progress: 0.72,
    currentSpeed: 1,
    acceleration: 1.9,
    braking: 4.2,
    rerouteTimer: 5,
    wait: 0,
    age: 0,
    destinationId: 'none',
    state: 'driving'
  },
  {
    id: 'vertical',
    path: [{ x: 0, z: -1 }, { x: 0, z: 0 }, { x: 0, z: 1 }],
    pathIndex: 0,
    progress: 0.72,
    currentSpeed: 1,
    acceleration: 1.9,
    braking: 4.2,
    rerouteTimer: 5,
    wait: 0,
    age: 0,
    destinationId: 'none',
    state: 'driving'
  }
];
trafficSim.updateVehicles(0.1);
const signalMotionCheck = {
  redApproachSpeed: trafficSim.vehicles.find((car) => car.id === 'horizontal')?.currentSpeed,
  greenApproachSpeed: trafficSim.vehicles.find((car) => car.id === 'vertical')?.currentSpeed,
  redApproachProgress: trafficSim.vehicles.find((car) => car.id === 'horizontal')?.progress
};

const queueSpacingSim = new Simulation('classic');
queueSpacingSim.addRoadSegment({ x: -2, z: 0 }, { x: 0, z: 0 }, 'road', true);
queueSpacingSim.addRoadSegment({ x: 0, z: -1 }, { x: 0, z: 1 }, 'road', true);
queueSpacingSim.placeAddon({ x: 0, z: 0 }, 'light');
queueSpacingSim.updateTrafficSignals(0.1);
queueSpacingSim.trafficSignals.get('0,0').phase = 'vertical';
queueSpacingSim.vehicles = [
  {
    id: 'front-red',
    path: [{ x: -2, z: 0 }, { x: -1, z: 0 }, { x: 0, z: 0 }],
    pathIndex: 1,
    progress: 0.72,
    currentSpeed: 0,
    acceleration: 1.9,
    braking: 4.2,
    rerouteTimer: 5,
    wait: 3,
    age: 0,
    destinationId: 'none',
    state: 'waiting'
  },
  {
    id: 'rear-red',
    path: [{ x: -2, z: 0 }, { x: -1, z: 0 }, { x: 0, z: 0 }],
    pathIndex: 1,
    progress: 0.72,
    currentSpeed: 0,
    acceleration: 1.9,
    braking: 4.2,
    rerouteTimer: 5,
    wait: 2,
    age: 0,
    destinationId: 'none',
    state: 'waiting'
  }
];
queueSpacingSim.updateVehicles(0.1);
const redQueueProgress = queueSpacingSim.vehicles
  .filter((car) => car.id.includes('red'))
  .map((car) => car.progress)
  .sort((a, b) => b - a);
const redQueueSpacingCheck = {
  frontProgress: redQueueProgress[0],
  rearProgress: redQueueProgress[1],
  separation: redQueueProgress[0] - redQueueProgress[1]
};

const adaptiveSignalSim = new Simulation('classic');
adaptiveSignalSim.addRoadSegment({ x: -1, z: 0 }, { x: 1, z: 0 }, 'road', true);
adaptiveSignalSim.addRoadSegment({ x: 0, z: -1 }, { x: 0, z: 1 }, 'road', true);
adaptiveSignalSim.placeAddon({ x: 0, z: 0 }, 'light');
adaptiveSignalSim.updateTrafficSignals(0.1);
adaptiveSignalSim.trafficSignals.get('0,0').elapsed = 3.1;
adaptiveSignalSim.vehicles = [{
  id: 'horizontal-queue',
  path: [{ x: -1, z: 0 }, { x: 0, z: 0 }, { x: 1, z: 0 }],
  pathIndex: 0,
  progress: 0.7,
  currentSpeed: 0,
  acceleration: 1.9,
  braking: 4.2,
  rerouteTimer: 5,
  wait: 4,
  age: 0,
  destinationId: 'none',
  state: 'waiting'
}];
adaptiveSignalSim.updateTrafficSignals(0.1);
const adaptiveClearancePhase = adaptiveSignalSim.trafficLightPhase({ x: 0, z: 0 });
adaptiveSignalSim.updateTrafficSignals(0.8);
const adaptiveSignalCheck = {
  clearancePhase: adaptiveClearancePhase,
  queuedPhase: adaptiveSignalSim.trafficLightPhase({ x: 0, z: 0 }),
  horizontalPressure: adaptiveSignalSim.trafficPressureAt('0,0').horizontal
};

const demandSignalSim = new Simulation('classic');
demandSignalSim.addRoadSegment({ x: -1, z: 0 }, { x: 1, z: 0 }, 'road', true);
demandSignalSim.addRoadSegment({ x: 0, z: -1 }, { x: 0, z: 1 }, 'road', true);
demandSignalSim.placeAddon({ x: 0, z: 0 }, 'light');
demandSignalSim.updateTrafficSignals(0.1);
const demandSignal = demandSignalSim.trafficSignals.get('0,0');
demandSignal.phase = 'vertical';
demandSignal.elapsed = 0.7;
demandSignalSim.vehicles = [{
  id: 'red-side-only',
  path: [{ x: -1, z: 0 }, { x: 0, z: 0 }, { x: 1, z: 0 }],
  pathIndex: 0,
  progress: 0.7,
  currentSpeed: 0,
  acceleration: 1.9,
  braking: 4.2,
  rerouteTimer: 5,
  wait: 1,
  age: 0,
  destinationId: 'none',
  state: 'waiting'
}];
demandSignalSim.updateTrafficSignals(0.1);
const demandClearancePhase = demandSignal.phase;
demandSignalSim.updateTrafficSignals(0.8);
const demandGreenPhase = demandSignal.phase;
demandSignal.elapsed = 20;
demandSignalSim.updateTrafficSignals(0.1);
const demandSignalCheck = {
  rapidClearance: demandClearancePhase,
  requestedGreen: demandGreenPhase,
  heldGreenWithoutOpposition: demandSignal.phase,
  horizontalPressure: demandSignalSim.trafficPressureAt('0,0').horizontal,
  verticalPressure: demandSignalSim.trafficPressureAt('0,0').vertical
};

const fourWayFlowCheck = {};
for (const addon of ['light', 'roundabout']) {
  const flowSim = new Simulation('classic');
  flowSim.city.water.clear();
  flowSim.city.mountains.clear();
  flowSim.addRoadSegment({ x: -7, z: 0 }, { x: 7, z: 0 }, 'road', true);
  flowSim.addRoadSegment({ x: 0, z: -7 }, { x: 0, z: 7 }, 'road', true);
  flowSim.placeAddon({ x: 0, z: 0 }, addon);
  const line = (start, end) => {
    const points = [];
    const dx = Math.sign(end.x - start.x);
    const dz = Math.sign(end.z - start.z);
    const length = Math.max(Math.abs(end.x - start.x), Math.abs(end.z - start.z));
    for (let step = 0; step <= length; step += 1) {
      points.push({ x: start.x + dx * step, z: start.z + dz * step });
    }
    return points;
  };
  const route = (start, exit) => [
    ...line(start, { x: 0, z: 0 }),
    ...line({ x: 0, z: 0 }, exit).slice(1)
  ];
  const routePairs = [
    [route({ x: -7, z: 0 }, { x: 7, z: 0 }), route({ x: -7, z: 0 }, { x: 0, z: 7 })],
    [route({ x: 7, z: 0 }, { x: -7, z: 0 }), route({ x: 7, z: 0 }, { x: 0, z: -7 })],
    [route({ x: 0, z: -7 }, { x: 0, z: 7 }), route({ x: 0, z: -7 }, { x: 7, z: 0 })],
    [route({ x: 0, z: 7 }, { x: 0, z: -7 }), route({ x: 0, z: 7 }, { x: -7, z: 0 })]
  ];
  const makeFlowCar = (id, path, pathIndex) => ({
    id,
    color: 'red',
    path,
    pathIndex,
    progress: 0.72,
    currentSpeed: 0.5,
    acceleration: 1.9,
    braking: 4.2,
    rerouteTimer: 5,
    wait: 0,
    age: 0,
    destinationId: 'none',
    state: 'driving',
    returning: false
  });
  flowSim.vehicles = routePairs.flatMap((pair, approach) => (
    Array.from({ length: 6 }, (_, queueIndex) => makeFlowCar(
      `${approach}-${queueIndex}`,
      pair[queueIndex % pair.length],
      6 - queueIndex
    ))
  ));
  const crossed = new Set();
  let maximumWait = 0;
  for (let step = 0; step < 2400; step += 1) {
    flowSim.updateVehicles(0.05);
    for (const car of flowSim.vehicles) {
      maximumWait = Math.max(maximumWait, car.wait ?? 0);
      const centerIndex = car.path.findIndex((point) => point.x === 0 && point.z === 0);
      if (car.pathIndex >= centerIndex || car.state === 'arrived') crossed.add(car.id);
    }
  }
  fourWayFlowCheck[addon] = {
    crossed: crossed.size,
    lockReleased: !flowSim.junctionLocks.has('0,0'),
    maximumWait
  };
}

const rerouteContinuitySim = new Simulation('classic');
rerouteContinuitySim.city.water.clear();
rerouteContinuitySim.city.mountains.clear();
rerouteContinuitySim.city.buildings = [{
  id: 'reroute-target',
  kind: 'destination',
  color: 'red',
  x: 2,
  z: 0
}];
rerouteContinuitySim.addRoadSegment({ x: -2, z: 0 }, { x: 2, z: 0 }, 'road', true);
const rerouteContinuityCar = {
  destinationId: 'reroute-target',
  returning: false,
  progress: 0.64,
  wait: 8
};
rerouteContinuitySim.rerouteCar(
  rerouteContinuityCar,
  { x: -1, z: 0 },
  { x: 0, z: 0 }
);
const rerouteContinuityCheck = {
  progress: rerouteContinuityCar.progress,
  current: rerouteContinuityCar.path?.[0],
  next: rerouteContinuityCar.path?.[1],
  destination: rerouteContinuityCar.path?.at(-1)
};

const stuckBypassSim = new Simulation('classic');
stuckBypassSim.city.water.clear();
stuckBypassSim.city.mountains.clear();
stuckBypassSim.city.buildings.push({
  id: 'stuck-destination',
  kind: 'destination',
  color: 'red',
  x: 1,
  z: 0,
  level: 1,
  demand: 0
});
stuckBypassSim.addRoadSegment({ x: -1, z: 0 }, { x: 0, z: 0 }, 'road', true);
stuckBypassSim.addRoadSegment({ x: 0, z: 0 }, { x: 1, z: 0 }, 'road', true);
stuckBypassSim.vehicles = [{
  id: 'stuck-bypass',
  path: [{ x: -1, z: 0 }, { x: 0, z: 0 }, { x: 1, z: 0 }],
  pathIndex: 0,
  progress: 0.72,
  currentSpeed: 0,
  acceleration: 1.9,
  braking: 4.2,
  rerouteTimer: 5,
  wait: 12,
  age: 0,
  destinationId: 'stuck-destination',
  state: 'blocked'
}];
stuckBypassSim.junctionLocks.set('0,0', 'missing-owner');
stuckBypassSim.addRoadPath([
  { x: -1, z: 0 },
  { x: -1, z: 1 },
  { x: 0, z: 1 },
  { x: 1, z: 1 },
  { x: 1, z: 0 }
], 'road', true);
const stuckBypassCar = stuckBypassSim.vehicles[0];
const stuckBypassRecoveryCheck = {
  lockCleared: !stuckBypassSim.junctionLocks.has('0,0'),
  waitReset: stuckBypassCar.wait === 0,
  usesBypass: stuckBypassCar.path[1]?.x === -1 && stuckBypassCar.path[1]?.z === 1
};

const opposingSim = new Simulation('classic');
opposingSim.addRoadSegment({ x: 0, z: 0 }, { x: 1, z: 0 }, 'road', true);
opposingSim.vehicles = [
  {
    id: 'a',
    path: [{ x: 0, z: 0 }, { x: 1, z: 0 }],
    pathIndex: 0,
    progress: 0.35,
    currentSpeed: 0.8,
    acceleration: 1.9,
    braking: 4.2,
    rerouteTimer: 5,
    wait: 0,
    age: 0,
    destinationId: 'none',
    state: 'driving'
  },
  {
    id: 'b',
    path: [{ x: 1, z: 0 }, { x: 0, z: 0 }],
    pathIndex: 0,
    progress: 0.35,
    currentSpeed: 0.8,
    acceleration: 1.9,
    braking: 4.2,
    rerouteTimer: 5,
    wait: 0,
    age: 0,
    destinationId: 'none',
    state: 'driving'
  }
];
opposingSim.updateVehicles(0.1);
const opposingCheck = {
  priorityCarSpeed: opposingSim.vehicles.find((car) => car.id === 'a')?.currentSpeed,
  yieldingCarSpeed: opposingSim.vehicles.find((car) => car.id === 'b')?.currentSpeed
};

const reservationSim = new Simulation('classic');
reservationSim.city.water.clear();
reservationSim.city.mountains.clear();
reservationSim.addRoadSegment({ x: -1, z: 0 }, { x: 1, z: 0 }, 'road', true);
reservationSim.addRoadSegment({ x: 0, z: -1 }, { x: 0, z: 1 }, 'road', true);
reservationSim.vehicles = [
  {
    id: 'long-wait',
    path: [{ x: -1, z: 0 }, { x: 0, z: 0 }, { x: 1, z: 0 }],
    pathIndex: 0,
    progress: 0.75,
    currentSpeed: 0.8,
    acceleration: 1.9,
    braking: 4.2,
    rerouteTimer: 5,
    wait: 3,
    age: 0,
    destinationId: 'none',
    state: 'driving'
  },
  {
    id: 'new-arrival',
    path: [{ x: 0, z: -1 }, { x: 0, z: 0 }, { x: 0, z: 1 }],
    pathIndex: 0,
    progress: 0.8,
    currentSpeed: 0.8,
    acceleration: 1.9,
    braking: 4.2,
    rerouteTimer: 5,
    wait: 0,
    age: 0,
    destinationId: 'none',
    state: 'driving'
  }
];
reservationSim.updateVehicles(0.15);
const junctionReservationCheck = {
  prioritySpeed: reservationSim.vehicles.find((car) => car.id === 'long-wait')?.currentSpeed,
  yieldingSpeed: reservationSim.vehicles.find((car) => car.id === 'new-arrival')?.currentSpeed,
  yieldingState: reservationSim.vehicles.find((car) => car.id === 'new-arrival')?.state
};

const controlWakeSim = new Simulation('classic');
controlWakeSim.city.water.clear();
controlWakeSim.city.mountains.clear();
controlWakeSim.city.buildings.push({
  id: 'control-destination',
  kind: 'destination',
  color: 'blue',
  x: 1,
  z: 0,
  level: 1,
  demand: 0
});
controlWakeSim.addRoadSegment({ x: -1, z: 0 }, { x: 1, z: 0 }, 'road', true);
controlWakeSim.addRoadSegment({ x: 0, z: -1 }, { x: 0, z: 1 }, 'road', true);
controlWakeSim.vehicles = [{
  id: 'control-stuck',
  path: [{ x: -1, z: 0 }, { x: 0, z: 0 }, { x: 1, z: 0 }],
  pathIndex: 0,
  progress: 0.72,
  currentSpeed: 0,
  acceleration: 1.9,
  braking: 4.2,
  rerouteTimer: 5,
  wait: 12,
  age: 0,
  destinationId: 'control-destination',
  state: 'blocked'
}];
controlWakeSim.junctionLocks.set('0,0', 'missing-owner');
const controlPlaced = controlWakeSim.placeAddon({ x: 0, z: 0 }, 'roundabout');
const controlWakeCar = controlWakeSim.vehicles[0];
const controlWakeCheck = {
  placed: controlPlaced.ok,
  lockCleared: !controlWakeSim.junctionLocks.has('0,0'),
  waitReset: controlWakeCar.wait === 0,
  rerouteReady: controlWakeCar.rerouteTimer > 0
};

const roundaboutQueueSim = new Simulation('classic');
roundaboutQueueSim.city.water.clear();
roundaboutQueueSim.city.mountains.clear();
roundaboutQueueSim.addRoadSegment({ x: -2, z: 0 }, { x: 0, z: 0 }, 'road', true);
roundaboutQueueSim.addRoadSegment({ x: 0, z: 0 }, { x: 1, z: 0 }, 'road', true);
roundaboutQueueSim.addRoadSegment({ x: 0, z: 0 }, { x: 0, z: 1 }, 'road', true);
roundaboutQueueSim.addRoadSegment({ x: 0, z: -1 }, { x: 0, z: 0 }, 'road', true);
roundaboutQueueSim.placeAddon({ x: 0, z: 0 }, 'roundabout');
roundaboutQueueSim.vehicles = [
  {
    id: 'front-roundabout',
    path: [{ x: -2, z: 0 }, { x: -1, z: 0 }, { x: 0, z: 0 }, { x: 1, z: 0 }],
    pathIndex: 1,
    progress: 0.72,
    currentSpeed: 0,
    acceleration: 1.9,
    braking: 4.2,
    rerouteTimer: 5,
    wait: 2,
    age: 0,
    destinationId: 'none',
    state: 'blocked'
  },
  {
    id: 'rear-roundabout',
    path: [{ x: -2, z: 0 }, { x: -1, z: 0 }, { x: 0, z: 0 }, { x: 1, z: 0 }],
    pathIndex: 1,
    progress: 0.72,
    currentSpeed: 0,
    acceleration: 1.9,
    braking: 4.2,
    rerouteTimer: 5,
    wait: 1,
    age: 0,
    destinationId: 'none',
    state: 'blocked'
  }
];
roundaboutQueueSim.updateVehicles(0.1);
const roundaboutQueueProgress = roundaboutQueueSim.vehicles
  .filter((car) => car.id.includes('roundabout'))
  .map((car) => car.progress)
  .sort((a, b) => b - a);
const roundaboutQueueSpacingCheck = {
  frontProgress: roundaboutQueueProgress[0],
  rearProgress: roundaboutQueueProgress[1],
  separation: roundaboutQueueProgress[0] - roundaboutQueueProgress[1]
};

const overlapSim = new Simulation('classic');
overlapSim.city.water.clear();
overlapSim.city.mountains.clear();
overlapSim.addRoadSegment({ x: 0, z: 0 }, { x: 1, z: 0 }, 'road', true);
overlapSim.vehicles = [
  {
    id: 'front',
    path: [{ x: 0, z: 0 }, { x: 1, z: 0 }],
    pathIndex: 0,
    progress: 0.56,
    currentSpeed: 0.5,
    acceleration: 1.9,
    braking: 4.2,
    rerouteTimer: 5,
    wait: 0,
    age: 0,
    destinationId: 'none',
    state: 'driving'
  },
  {
    id: 'rear',
    path: [{ x: 0, z: 0 }, { x: 1, z: 0 }],
    pathIndex: 0,
    progress: 0.5,
    currentSpeed: 0.5,
    acceleration: 1.9,
    braking: 4.2,
    rerouteTimer: 5,
    wait: 0,
    age: 0,
    destinationId: 'none',
    state: 'driving'
  }
];
overlapSim.updateVehicles(0.15);
const overlapCheck = {
  frontSpeed: overlapSim.vehicles.find((car) => car.id === 'front')?.currentSpeed,
  rearSpeed: overlapSim.vehicles.find((car) => car.id === 'rear')?.currentSpeed
};

const roundaboutPose = Renderer.prototype.roundaboutPose(
  { x: -1, z: 0 },
  { x: 0, z: 0 },
  { x: 0, z: 1 },
  0.5
);
const roundaboutBeforeJoin = Renderer.prototype.roundaboutPose(
  { x: -1, z: 0 },
  { x: 0, z: 0 },
  { x: 0, z: 1 },
  0.499
);
const roundaboutAfterJoin = Renderer.prototype.roundaboutPose(
  { x: -1, z: 0 },
  { x: 0, z: 0 },
  { x: 0, z: 1 },
  0.501
);
const roundaboutCurveCheck = {
  x: roundaboutPose.x,
  z: roundaboutPose.z,
  radius: Math.hypot(roundaboutPose.x, roundaboutPose.z),
  avoidsCenter: Math.hypot(roundaboutPose.x, roundaboutPose.z) > 0.15,
  followsLane: Math.abs(Math.hypot(roundaboutPose.x, roundaboutPose.z) - 0.3) < 0.08,
  joinDistance: Math.hypot(
    roundaboutAfterJoin.x - roundaboutBeforeJoin.x,
    roundaboutAfterJoin.z - roundaboutBeforeJoin.z
  ),
  tangentDot: roundaboutBeforeJoin.dx * roundaboutAfterJoin.dx
    + roundaboutBeforeJoin.dz * roundaboutAfterJoin.dz
};

const laneContinuitySim = new Simulation('classic');
laneContinuitySim.addRoadSegment({ x: -2, z: 0 }, { x: 0, z: 0 }, 'road', true);
laneContinuitySim.addRoadSegment({ x: 0, z: 0 }, { x: 0, z: 1 }, 'road', true);
laneContinuitySim.addRoadSegment({ x: 0, z: 0 }, { x: 1, z: 0 }, 'road', true);
laneContinuitySim.placeAddon({ x: 0, z: 0 }, 'roundabout');
const lanePoseHarness = {
  sim: laneContinuitySim,
  roadElevation: Renderer.prototype.roadElevation,
  bridgeEndpointElevation: Renderer.prototype.bridgeEndpointElevation,
  roadEdgeProfile: Renderer.prototype.roadEdgeProfile,
  roundaboutPose: Renderer.prototype.roundaboutPose,
  roundaboutCurve: Renderer.prototype.roundaboutCurve,
  roadVehiclePose: Renderer.prototype.roadVehiclePose,
  motorwayPose: Renderer.prototype.motorwayPose,
  motorwayConnectionNode: Renderer.prototype.motorwayConnectionNode,
  motorwayCurve: Renderer.prototype.motorwayCurve
};
const approachPath = [
  { x: -2, z: 0 },
  { x: -1, z: 0 },
  { x: 0, z: 0 },
  { x: 0, z: 1 }
];
const regularApproachPose = Renderer.prototype.vehiclePose.call(lanePoseHarness, {
  path: approachPath,
  pathIndex: 0,
  progress: 0.999
});
const roundaboutEntryPose = Renderer.prototype.vehiclePose.call(lanePoseHarness, {
  path: approachPath,
  pathIndex: 1,
  progress: 0.001
});
const laneContinuityCheck = {
  roundaboutEntryDistance: Math.hypot(
    regularApproachPose.x - roundaboutEntryPose.x,
    regularApproachPose.z - roundaboutEntryPose.z
  )
};

const expansionSim = new Simulation('classic');
const initialDistrict = {
  size: expansionSim.city.size,
  buildings: expansionSim.city.buildings.length,
  level: expansionSim.districtLevel
};
expansionSim.playerRoadTiles = expansionSim.nextExpansionRoads;
expansionSim.update(0.01);
const levelAfterRoadsOnly = expansionSim.districtLevel;
expansionSim.playerRoadTiles = 0;
expansionSim.trips = expansionSim.nextExpansionTrips;
expansionSim.update(0.01);
const levelAfterTripsOnly = expansionSim.districtLevel;
expansionSim.playerRoadTiles = expansionSim.nextExpansionRoads;
expansionSim.update(0.01);
const expansionCheck = {
  initialDistrict,
  levelAfterRoadsOnly,
  levelAfterTripsOnly,
  missionsComplete: expansionSim.missions.every((mission) => mission.complete),
  size: expansionSim.city.size,
  buildings: expansionSim.city.buildings.length,
  level: expansionSim.districtLevel
};

const roadSafePlacementSim = new Simulation('classic');
roadSafePlacementSim.city.min = -1;
roadSafePlacementSim.city.max = 1;
roadSafePlacementSim.city.water.clear();
roadSafePlacementSim.city.mountains.clear();
roadSafePlacementSim.graph.load([]);
roadSafePlacementSim.graph.addEdge({ x: -1, z: 0 }, { x: 1, z: 0 }, 'motorway');
const placementOccupied = new Set();
for (let x = -1; x <= 1; x += 1) {
  for (let z = -1; z <= 1; z += 1) {
    if (!((x === 0 && z === 0) || (x === 0 && z === 1))) placementOccupied.add(key(x, z));
  }
}
const roadSafeFallback = roadSafePlacementSim.findOpenCityCell(
  { int: () => 0 },
  placementOccupied
);

const roadSafeExpansionSim = new Simulation('classic');
roadSafeExpansionSim.city.water.clear();
roadSafeExpansionSim.city.mountains.clear();
roadSafeExpansionSim.city.parks.clear();
roadSafeExpansionSim.addRoadSegment({ x: 9, z: -12 }, { x: 9, z: 12 }, 'road', true);
roadSafeExpansionSim.expandDistrict();
const roadSafePlacementCheck = {
  motorwaySpanProtected: roadSafePlacementSim.isRoadOccupiedCell({ x: 0, z: 0 }),
  fallback: roadSafeFallback,
  terrainOnRoad: [
    ...roadSafeExpansionSim.city.water,
    ...roadSafeExpansionSim.city.mountains,
    ...roadSafeExpansionSim.city.parks
  ].some((cell) => {
    const [x, z] = cell.split(',').map(Number);
    return roadSafeExpansionSim.isRoadOccupiedCell({ x, z }, 0.5);
  }),
  buildingOnRoad: roadSafeExpansionSim.city.buildings.some((building) => (
    roadSafeExpansionSim.isRoadOccupiedCell(building)
  ))
};

const pathHarness = { dragPath: [{ x: 0, z: 0 }] };
Game.prototype.extendDragPath.call(pathHarness, { x: 3, z: 2 });
const pathFollowCheck = {
  length: pathHarness.dragPath.length,
  end: pathHarness.dragPath.at(-1),
  diagonalPreserved: pathHarness.dragPath.length === 2,
  directVector: {
    x: pathHarness.dragPath.at(-1).x - pathHarness.dragPath[0].x,
    z: pathHarness.dragPath.at(-1).z - pathHarness.dragPath[0].z
  }
};

const replaySim = new Simulation('classic');
replaySim.city.water.clear();
replaySim.city.mountains.clear();
replaySim.addRoadSegment({ x: 0, z: 0 }, { x: 1, z: 0 }, 'road');
replaySim.addRoadSegment({ x: 0, z: 0 }, { x: 0, z: 1 }, 'road');
replaySim.placeAddon({ x: 0, z: 0 }, 'light');
replaySim.removePlacedElementNear({ x: 0, z: 0 });
replaySim.removePlacedElementNear({ x: 0.7, z: 0 });
const replaySnapshot = replaySim.snapshot();
const replayLoaded = new Simulation('classic');
replayLoaded.load(replaySnapshot);
const replayAtStart = replaySim.replayFrame(0);
const replayAtRoads = replaySim.replayFrame(2);
const replayAtAddon = replaySim.replayFrame(3);
const replayAtEnd = replaySim.replayFrame(replaySim.replayEvents.length);
const { view: replayView } = replaySim.createReplayView(2);
const replayCheck = {
  eventTypes: replaySim.replayState().map((event) => event.type),
  loadedEvents: replayLoaded.replayState().length,
  snapshotEvents: replaySnapshot.replayEvents.length,
  startRoads: replayAtStart.roads.length,
  roadsAtSecondEvent: replayAtRoads.roads.length,
  addonsAtThirdEvent: replayAtAddon.addons.length,
  endRoads: replayAtEnd.roads.length,
  endAddons: replayAtEnd.addons.length,
  viewRoads: replayView.graph.serialize().length,
  liveRoads: replaySim.graph.serialize().length,
  isolatedBuildings: replayView.city.buildings !== replaySim.city.buildings
};

const levelCities = ['level1', 'level2', 'level3'].map((level) => {
  const city = generateCity(424242, 1, 24, level);
  return {
    level,
    water: city.water.size,
    mountains: city.mountains.size,
    hardObstacles: city.water.size + city.mountains.size
  };
});
const levelSim1 = new Simulation('classic', 'level1');
const levelSim3 = new Simulation('classic', 'level3');
const levelProgressionCheck = {
  cities: levelCities,
  level1Roads: levelSim1.resources.roads,
  level3Roads: levelSim3.resources.roads,
  level1DemandScale: levelSim1.levelConfig.demandScale,
  level3DemandScale: levelSim3.levelConfig.demandScale,
  level1RoundaboutCapacity: levelSim1.levelConfig.roundaboutCapacity,
  level3RoundaboutCapacity: levelSim3.levelConfig.roundaboutCapacity
};

const failureSim = new Simulation('classic');
const failureDestination = failureSim.destinations()[0];
failureDestination.demand = 2;
failureDestination.serviceRemaining = 10;
const failureCountdownCheck = {
  remaining: failureSim.stats().failureRemaining,
  pins: failureSim.destinationWarnings()[0].demand
};
const failedDestinationSim = new Simulation('classic');
const failedDestination = failedDestinationSim.destinations()[0];
failedDestination.demand = 1;
failedDestination.serviceRemaining = 0.05;
failedDestinationSim.update(0.1);
const failedSnapshot = failedDestinationSim.snapshot();
const restoredFailedSim = new Simulation('classic');
restoredFailedSim.load(failedSnapshot);
const failedDestinationCheck = {
  gameOver: failedDestinationSim.gameOver,
  failed: failedDestination.failed,
  warningFailed: failedDestinationSim.destinationWarnings()[0]?.failed,
  restoredFailed: restoredFailedSim.destinations()[0].failed
};

const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({
  executablePath: chrome,
  headless: true,
  args: ['--disable-gpu', '--no-sandbox']
});
const appUrl = process.env.SMOKE_URL ?? 'http://127.0.0.1:5173';

const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.addInitScript(() => localStorage.removeItem('artery-city-tutorial'));
const messages = [];
page.on('console', (message) => {
  if (['error', 'warning'].includes(message.type())) messages.push(`${message.type()}: ${message.text()}`);
});
page.on('pageerror', (error) => messages.push(`pageerror: ${error.message}`));

await page.goto(appUrl, { waitUntil: 'commit' });
await page.waitForSelector('canvas');
await page.waitForTimeout(1000);
const initial3DCheck = await page.evaluate(() => {
  const renderer = globalThis.arteryCity.renderer;
  const sim = globalThis.arteryCity.sim;
  const stats = renderer.scene3DStats();
  const matrix = renderer.waterSurface?.instanceMatrix.array;
  const sourceGroups = renderer.groups.buildings.children.filter((group) => (
    sim.houses().some((house) => house.id === group.userData.buildingId)
  ));
  const greenHouseIds = new Set(sim.houses()
    .filter((house) => house.color === 'green')
    .map((house) => house.id));
  return {
    ...stats,
    firstWaterSurfaceY: matrix?.[13] ?? null,
    groundTop: renderer.groups.terrain.children.find((item) => item.userData.groundTop !== undefined)?.userData.groundTop,
    sourceMarkers: sourceGroups.filter((group) => (
      group.children.some((child) => child.userData.sourceMarker)
      && group.children.some((child) => child.userData.sourceBackdrop)
    )).length,
    sourceBuildings: sourceGroups.length,
    greenSourcesBacked: renderer.groups.buildings.children
      .filter((group) => greenHouseIds.has(group.userData.buildingId))
      .every((group) => group.children.some((child) => child.userData.sourceBackdrop))
  };
});
const tutorialBefore = await page.locator('[data-tutorial-title]').textContent();
await page.locator('[data-tutorial="next"]').click();
const tutorialAfter = await page.locator('[data-tutorial-title]').textContent();
const yawBeforeRotate = await page.evaluate(() => globalThis.arteryCity.renderer.cameraYaw);
await page.locator('[data-command="rotateRight"]').click();
const yawAfterRotate = await page.evaluate(() => globalThis.arteryCity.renderer.cameraYaw);
await page.locator('[data-command="resetView"]').click();
await page.locator('[data-command="zoomIn"]').click();
await page.locator('[data-command="fit"]').first().click();
await page.locator('[data-tool="light"]').click();
await page.locator('[data-command="speedFast"]').click();
await page.locator('[data-command="speedSlow"]').click();
const minimapCameraBefore = await page.locator('.minimap-canvas').getAttribute('data-camera-x');
const minimapBox = await page.locator('.minimap-panel').boundingBox();
await page.mouse.click(minimapBox.x + minimapBox.width * 0.78, minimapBox.y + minimapBox.height * 0.34);
await page.waitForTimeout(100);
const minimapCameraAfter = await page.locator('.minimap-canvas').getAttribute('data-camera-x');
const minimapPixel = await page.locator('.minimap-canvas').evaluate((canvas) => {
  const ctx = canvas.getContext('2d');
  return [...ctx.getImageData(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1).data];
});
await page.locator('[data-command="settings"]').first().click();
await page.locator('[data-command="save"]').click();
await page.waitForFunction(() => document.querySelector('.toast')?.textContent.includes('Saved'));
const saveToast = await page.locator('.toast').textContent();
await page.locator('[data-command="pause"]').click();
await page.waitForFunction(() => document.querySelector('[data-command="pause"]')?.classList.contains('active'));
const pauseActive = await page.locator('[data-command="pause"]').evaluate((button) => button.classList.contains('active'));
await page.locator('[data-command="pause"]').click();
await page.waitForFunction(() => !document.querySelector('[data-command="pause"]')?.classList.contains('active'));

await page.evaluate(() => {
  globalThis.arteryCity.sim.city.water.clear();
  globalThis.arteryCity.sim.city.mountains.clear();
  globalThis.arteryCity.renderer.refreshStatic();
});
await page.locator('[data-tool="road"]').click();
const canvasBox = await page.locator('.viewport canvas').boundingBox();
const roadsBeforeGesture = Number(await page.locator('[data-resource="roads"]').textContent());
await page.mouse.move(canvasBox.x + canvasBox.width * 0.44, canvasBox.y + canvasBox.height * 0.54);
await page.mouse.down();
await page.mouse.move(canvasBox.x + canvasBox.width * 0.52, canvasBox.y + canvasBox.height * 0.54, { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(100);
const roadsAfterPlant = Number(await page.locator('[data-resource="roads"]').textContent());
await page.mouse.click(canvasBox.x + canvasBox.width * 0.48, canvasBox.y + canvasBox.height * 0.54, { button: 'right' });
await page.waitForTimeout(100);
const roadsAfterCanvasClear = Number(await page.locator('[data-resource="roads"]').textContent());
await page.locator('[data-tool="light"]').click();
const liveRoadsBeforeReplay = await page.evaluate(() => globalThis.arteryCity.sim.graph.serialize().length);
await page.locator('.replay-open').click();
await page.waitForTimeout(100);
const replayOpened = await page.locator('.replay-panel').evaluate((panel) => panel.classList.contains('open'));
const settingsClosedDuringReplay = await page.locator('.settings-drawer').evaluate((drawer) => !drawer.classList.contains('open'));
const replayTotal = Number(await page.locator('[data-replay-seek]').getAttribute('max'));
await page.locator('[data-replay-seek]').fill('0');
await page.waitForTimeout(100);
const replayStartState = await page.evaluate(() => ({
  rendererRoads: globalThis.arteryCity.renderer.sim.graph.serialize().length,
  liveRoads: globalThis.arteryCity.sim.graph.serialize().length
}));
await page.locator('.replay-panel [data-command="replayForward"]').click();
await page.locator('.replay-panel [data-command="replaySpeed"]').click();
const replayAfterForward = await page.evaluate(() => globalThis.arteryCity.replayState());
await page.locator('.replay-panel [data-command="replayPlay"]').click();
await page.waitForTimeout(650);
const replayAfterPlay = await page.evaluate(() => globalThis.arteryCity.replayState());
await page.locator('.replay-panel [data-command="replay"]').click();
await page.waitForTimeout(100);
const replayExitState = await page.evaluate(() => ({
  active: globalThis.arteryCity.replay.active,
  rendererIsLive: globalThis.arteryCity.renderer.sim === globalThis.arteryCity.sim,
  liveRoads: globalThis.arteryCity.sim.graph.serialize().length
}));
const roundaboutDropPoint = await page.evaluate(() => {
  const game = globalThis.arteryCity;
  game.sim.graph.load([]);
  game.sim.roadAddons.clear();
  game.sim.city.water.clear();
  game.sim.city.mountains.clear();
  game.sim.addRoadSegment({ x: -1, z: 0 }, { x: 1, z: 0 }, 'road', true);
  game.sim.addRoadSegment({ x: 0, z: -1 }, { x: 0, z: 1 }, 'road', true);
  game.renderer.refreshStatic();
  const canvas = game.renderer.renderer.domElement;
  const rect = canvas.getBoundingClientRect();
  const projected = game.renderer.camera.position.clone().set(0, 0.6, 0).project(game.renderer.camera);
  return {
    x: ((projected.x + 1) / 2) * rect.width,
    y: ((1 - projected.y) / 2) * rect.height
  };
});
await page.locator('[data-tool="roundabout"]').dragTo(page.locator('.viewport canvas'), {
  targetPosition: roundaboutDropPoint
});
await page.waitForTimeout(100);
const roundaboutDragPlaced = await page.evaluate(() => globalThis.arteryCity.sim.roadAddons.get('0,0'));

const bridgeDropSetup = await page.evaluate(() => {
  const game = globalThis.arteryCity;
  game.sim.graph.load([]);
  game.sim.roadAddons.clear();
  game.sim.crossings.clear();
  game.sim.edgeCrossings.clear();
  game.sim.city.water.clear();
  game.sim.city.mountains.clear();
  game.sim.city.water.add('0,0');
  game.sim.city.water.add('1,0');
  game.renderer.refreshStatic();
  const canvas = game.renderer.renderer.domElement;
  const rect = canvas.getBoundingClientRect();
  const projected = game.renderer.camera.position.clone().set(0, 0.6, 0).project(game.renderer.camera);
  return {
    point: {
      x: ((projected.x + 1) / 2) * rect.width,
      y: ((1 - projected.y) / 2) * rect.height
    },
    bridges: game.sim.resources.bridges
  };
});
await page.locator('[data-drag-asset="bridges"]').dragTo(page.locator('.viewport canvas'), {
  targetPosition: bridgeDropSetup.point
});
await page.waitForTimeout(100);
const dragDropCheck = await page.evaluate((bridgesBefore) => {
  const game = globalThis.arteryCity;
  return {
    roundaboutPlaced: globalThis.__roundaboutDragPlaced,
    bridgeCrossings: [...game.sim.crossings.values()].filter((crossing) => crossing.kind === 'bridge').length,
    bridgeEdges: game.sim.graph.serialize().filter((edge) => edge.type === 'bridge').length,
    bridgesUsed: bridgesBefore - game.sim.resources.bridges,
    dragClassCleared: !game.ui.viewport.classList.contains('asset-drag-over')
  };
}, bridgeDropSetup.bridges);
dragDropCheck.roundaboutPlaced = roundaboutDragPlaced;
await page.evaluate(() => {
  globalThis.arteryCity.paused = true;
  const destination = globalThis.arteryCity.sim.destinations()[0];
  destination.overload = 110;
  destination.demand = 3;
  destination.serviceRemaining = 10;
});
await page.waitForTimeout(150);
const overloadBrowserCheck = await page.evaluate(() => ({
  open: document.querySelector('.overload-alert').classList.contains('open'),
  text: document.querySelector('.overload-list').textContent,
  warningObjects: globalThis.arteryCity.renderer.groups.warnings.children.length,
  rooftopMarker: globalThis.arteryCity.renderer.groups.warnings.children.some(
    (group) => group.children.some((child) => child.userData.demandMarker)
  ),
  buildingLabels: globalThis.arteryCity.renderer.groups.buildings.children.reduce(
    (count, group) => count + group.children.filter((child) => child.userData.lodName === 'building-label').length,
    0
  )
}));
await page.evaluate(() => {
  const game = globalThis.arteryCity;
  const destination = game.sim.destinations()[0];
  destination.failed = true;
  destination.demand = 2;
  destination.serviceRemaining = 0;
});
await page.waitForTimeout(150);
const failedBrowserCheck = await page.evaluate(() => ({
  text: document.querySelector('.overload-list').textContent,
  failedMarker: globalThis.arteryCity.renderer.groups.warnings.children.some(
    (group) => group.children.some((child) => child.userData.failed)
  )
}));
await page.evaluate(() => {
  const game = globalThis.arteryCity;
  const destination = game.sim.destinations()[0];
  destination.failed = false;
  destination.demand = 0;
  destination.serviceRemaining = game.sim.levelConfig.serviceTime;
  game.sim.gameOver = false;
  game.paused = false;
});
await page.waitForTimeout(100);
await page.locator('[data-command="settings"]').first().click();
await page.locator('[data-audio="master"]').fill('0.25');
await page.locator('[data-audio="ambient"]').fill('0.3');
await page.locator('[data-audio="traffic"]').fill('0.65');
await page.locator('[data-audio="ui"]').fill('0.4');
await page.locator('[data-audio="muted"]').check();
const mutedAudioState = await page.evaluate(() => globalThis.arteryCity.audio.state());
await page.locator('[data-audio="muted"]').uncheck();
const activeAudioState = await page.evaluate(() => {
  const audio = globalThis.arteryCity.audio;
  audio.update({ vehicles: 120, congestion: 50 }, false, false);
  return {
    ...audio.state(),
    persisted: JSON.parse(localStorage.getItem('artery-city-audio'))
  };
});
const pausedAudioState = await page.evaluate(() => {
  const audio = globalThis.arteryCity.audio;
  audio.update({ vehicles: 120, congestion: 50 }, true, false);
  return audio.state();
});
const staticBatchCheck = await page.evaluate(() => {
  const game = globalThis.arteryCity;
  game.sim.graph.load([]);
  game.sim.crossings.clear();
  game.sim.edgeCrossings.clear();
  game.sim.roadAddons.clear();
  game.sim.city.water.clear();
  game.sim.city.mountains.clear();
  for (let z = -8; z <= 8; z += 1) {
    for (let x = -8; x < 8; x += 1) {
      game.sim.addRoadSegment({ x, z }, { x: x + 1, z }, 'road', true);
    }
  }
  for (let x = -8; x <= 8; x += 1) {
    for (let z = -8; z < 8; z += 1) {
      game.sim.addRoadSegment({ x, z }, { x, z: z + 1 }, 'road', true);
    }
  }
  game.sim.roadAddons.delete('0,0');
  game.sim.placeAddon({ x: 0, z: 0 }, 'light');
  game.renderer.refreshStatic();
  const addonReference = game.renderer.groups.addons.children[0];
  for (let frame = 0; frame < 8; frame += 1) game.renderer.render();
  const addonStable = game.renderer.groups.addons.children[0] === addonReference;
  const signalLampCount = game.renderer.signalLamps.length;
  game.sim.roadAddons.set('0,0', 'roundabout');
  game.renderer.refreshStatic();
  const roundaboutGroup = game.renderer.groups.addons.children[0];
  const roundaboutSurface = roundaboutGroup?.children.find(
    (child) => child.geometry?.type === 'RingGeometry'
  );
  const roundaboutVisual = {
    hasRoadRing: Boolean(roundaboutSurface),
    innerRadius: roundaboutSurface?.geometry?.parameters?.innerRadius,
    outerRadius: roundaboutSurface?.geometry?.parameters?.outerRadius,
    hasIslandAndCurbs: (roundaboutGroup?.children.length || 0) >= 5
  };
  const batches = game.renderer.staticBatchStats();
  game.renderer.viewSize = 150;
  game.renderer.updateLOD();
  const farLOD = game.renderer.lodStats();
  game.renderer.viewSize = 80;
  game.renderer.updateLOD();
  const nearLOD = game.renderer.lodStats();
  return {
    ...batches,
    farLOD,
    nearLOD,
    addonStable,
    signalLampCount,
    roundaboutVisual
  };
});
await page.locator('.header-actions [data-command="account"]').click();
await page.locator('[data-auth-tab="register"]').click();
const playerEmail = `voxel-${Date.now()}@example.com`;
const registerForm = page.locator('[data-auth-form="register"]');
await registerForm.locator('[name="displayName"]').fill('Voxel Mayor');
await registerForm.locator('[name="email"]').fill(playerEmail);
await registerForm.locator('[name="password"]').fill('cityroads123');
await registerForm.locator('[type="submit"]').click();
await page.waitForFunction(() => document.querySelector('.account-drawer')?.classList.contains('has-player'));
await page.evaluate(() => globalThis.arteryCity.renamePlayer('Voxel Driver'));
await page.waitForFunction(() => document.querySelector('[data-player-name]')?.textContent === 'Voxel Driver');
await page.evaluate(async () => {
  await globalThis.arteryCity.syncPlayerProgress({
    gamesStarted: 1,
    citiesSaved: 1,
    playSeconds: 60
  });
});
await page.locator('[data-player-action="signout"]').click();
await page.waitForFunction(() => !document.querySelector('.account-drawer')?.classList.contains('has-player'));
await page.locator('[data-auth-tab="signin"]').click();
const signInForm = page.locator('[data-auth-form="signin"]');
await signInForm.locator('[name="email"]').fill(playerEmail);
await signInForm.locator('[name="password"]').fill('cityroads123');
await signInForm.locator('[type="submit"]').click();
await page.waitForFunction(() => document.querySelector('.account-drawer')?.classList.contains('has-player'));
const playerCheck = await page.evaluate(() => ({
  profile: globalThis.arteryCity.playerProfile,
  publicProfile: globalThis.arteryCity.playerSystem.publicProfile(),
  session: localStorage.getItem('artery-city-player-session'),
  drawerName: document.querySelector('[data-player-name]')?.textContent,
  statsText: document.querySelector('.profile-stats')?.textContent
}));
const challengeCheck = await page.evaluate(async () => {
  const game = globalThis.arteryCity;
  game.newGame('daily', 'level2');
  game.sim.trips = 42;
  game.sim.week = 4;
  game.sim.totalTravelTime = 420;
  await game.recordChallengeResult();
  game.challengeRecorded = false;
  game.sim.trips = 30;
  game.sim.week = 3;
  game.sim.totalTravelTime = 600;
  await game.recordChallengeResult();
  const scores = await game.refreshChallengeBoard();
  return {
    identity: game.challengeIdentity(),
    scores,
    seedLabel: document.querySelector('[data-challenge-seed]')?.textContent,
    note: document.querySelector('[data-challenge-note]')?.textContent,
    rankingRows: document.querySelectorAll('.challenge-ranking li').length,
    currentPlayerRows: document.querySelectorAll('.challenge-ranking .current-player').length,
    shareEnabled: !document.querySelector('[data-command="shareChallenge"]')?.disabled
  };
});
await page.locator('.header-actions [data-command="challenge"]').click();
const challengeDrawerOpen = await page.locator('.challenge-drawer').evaluate((node) => node.classList.contains('open'));
await page.locator('.header-actions [data-command="challenge"]').click();

const overbridgeDragPoints = await page.evaluate(() => {
  const game = globalThis.arteryCity;
  game.newGame('sandbox', 'level1');
  game.sim.city.water.clear();
  game.sim.city.mountains.clear();
  game.sim.graph.load([]);
  game.sim.addRoadSegment({ x: -5, z: 0 }, { x: -3, z: 0 }, 'road', true);
  game.sim.addRoadSegment({ x: -3, z: 0 }, { x: -3, z: 3 }, 'road', true);
  game.sim.addRoadSegment({ x: 3, z: 0 }, { x: 5, z: 0 }, 'road', true);
  game.sim.addMotorway({ x: -3, z: 0 }, { x: 3, z: 0 }, true);
  game.setTool('motorway');
  game.renderer.refreshStatic();
  game.renderer.resetView();
  const rect = game.renderer.renderer.domElement.getBoundingClientRect();
  const screenPoint = (point, y) => {
    const projected = game.renderer.camera.position.clone()
      .set(point.x * 4, y, point.z * 4)
      .project(game.renderer.camera);
    return {
      x: rect.left + (projected.x + 1) * rect.width / 2,
      y: rect.top + (1 - projected.y) * rect.height / 2
    };
  };
  return {
    start: screenPoint({ x: -3, z: 0 }, 0.28),
    target: screenPoint({ x: -3, z: 3 }, 0.08),
    inventory: game.sim.resources.motorways
  };
});
await page.mouse.move(overbridgeDragPoints.start.x, overbridgeDragPoints.start.y);
await page.mouse.down();
await page.mouse.move(overbridgeDragPoints.target.x, overbridgeDragPoints.target.y, { steps: 12 });
await page.mouse.up();
await page.waitForTimeout(150);
const overbridgeDragBrowserCheck = await page.evaluate((inventory) => {
  const game = globalThis.arteryCity;
  return {
    moved: game.sim.graph.hasEdge({ x: -3, z: 3 }, { x: 3, z: 0 }),
    oldRemoved: !game.sim.graph.hasEdge({ x: -3, z: 0 }, { x: 3, z: 0 }),
    inventoryStable: game.sim.resources.motorways === inventory,
    handles: game.renderer.groups.roads.children.filter(
      (child) => child.userData.mapObject === 'motorway-handle'
    ).length,
    toast: document.querySelector('.toast')?.textContent
  };
}, overbridgeDragPoints.inventory);
await page.locator('[data-tool="light"]').click();

async function dispatchTouchTap(session, point, id = 1) {
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: point.x, y: point.y, id, radiusX: 2, radiusY: 2, force: 1 }]
  });
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function dispatchTouchDrag(session, start, end, id = 1) {
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: start.x, y: start.y, id, radiusX: 2, radiusY: 2, force: 1 }]
  });
  for (let step = 1; step <= 12; step += 1) {
    const t = step / 12;
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{
        x: start.x + (end.x - start.x) * t,
        y: start.y + (end.y - start.y) * t,
        id,
        radiusX: 2,
        radiusY: 2,
        force: 1
      }]
    });
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function mobileInteractionCheck(viewport) {
  const context = await browser.newContext({
    viewport,
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1
  });
  const mobilePage = await context.newPage();
  const session = await context.newCDPSession(mobilePage);
  await mobilePage.addInitScript(() => localStorage.setItem('artery-city-tutorial', 'complete'));
  await mobilePage.goto(appUrl, { waitUntil: 'commit' });
  await mobilePage.waitForFunction(() => globalThis.arteryCity && document.querySelector('canvas'));
  await mobilePage.evaluate(() => {
    const game = globalThis.arteryCity;
    game.newGame('sandbox', 'level1');
    game.paused = true;
    game.sim.city.water.clear();
    game.sim.city.mountains.clear();
    game.sim.graph.load([]);
    game.renderer.refreshStatic();
    game.renderer.resetView();
  });
  const initialLayout = await mobilePage.evaluate(() => {
    const visible = (element) => {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
    };
    const dock = document.querySelector('.mobile-hud-dock').getBoundingClientRect();
    return {
      visibleBlockingPanels: [...document.querySelectorAll(
        '.top-stats,.left-hud,.missions-panel,.overload-alert,.speed-panel'
      )].filter(visible).length,
      dockVisible: visible(document.querySelector('.mobile-hud-dock')),
      dockAreaRatio: (dock.width * dock.height) / (innerWidth * innerHeight),
      touchAction: getComputedStyle(document.querySelector('.viewport canvas')).touchAction
    };
  });

  await mobilePage.locator('[data-mobile-panel="tools"]').click();
  const roadReachable = await mobilePage.locator('[data-tool="road"]').boundingBox();
  const deleteReachable = await mobilePage.locator('[data-tool="delete"]').boundingBox();
  await mobilePage.locator('[data-tool="road"]').click();
  const roadPoints = await mobilePage.evaluate(() => {
    const game = globalThis.arteryCity;
    const rect = game.renderer.renderer.domElement.getBoundingClientRect();
    const screen = (x, z) => {
      const point = game.renderer.camera.position.clone().set(x * 4, 0.08, z * 4).project(game.renderer.camera);
      return {
        x: rect.left + (point.x + 1) * rect.width / 2,
        y: rect.top + (1 - point.y) * rect.height / 2
      };
    };
    return { start: screen(-2, 0), end: screen(2, 0), center: screen(0, 0) };
  });
  await dispatchTouchDrag(session, roadPoints.start, roadPoints.end, 1);
  await mobilePage.waitForTimeout(80);
  const roadsAfterDraw = await mobilePage.evaluate(() => globalThis.arteryCity.sim.graph.serialize().length);
  await mobilePage.locator('[data-mobile-panel="tools"]').click();
  await mobilePage.locator('[data-tool="delete"]').click();
  await dispatchTouchTap(session, roadPoints.center, 2);
  await mobilePage.waitForTimeout(80);
  const roadsAfterDelete = await mobilePage.evaluate(() => globalThis.arteryCity.sim.graph.serialize().length);

  await mobilePage.evaluate(() => {
    const game = globalThis.arteryCity;
    game.sim.graph.load([]);
    game.sim.city.water.clear();
    for (let x = -1; x <= 1; x += 1) game.sim.city.water.add(`${x},0`);
    game.renderer.refreshStatic();
  });
  await mobilePage.locator('[data-mobile-panel="tools"]').click();
  await mobilePage.locator('[data-mobile-resource="bridges"]').scrollIntoViewIfNeeded();
  await mobilePage.locator('[data-mobile-resource="bridges"]').click();
  const centerPoint = await mobilePage.evaluate(() => {
    const game = globalThis.arteryCity;
    const rect = game.renderer.renderer.domElement.getBoundingClientRect();
    const point = game.renderer.camera.position.clone().set(0, 0.08, 0).project(game.renderer.camera);
    return {
      x: rect.left + (point.x + 1) * rect.width / 2,
      y: rect.top + (1 - point.y) * rect.height / 2
    };
  });
  await dispatchTouchTap(session, centerPoint, 3);
  await mobilePage.waitForTimeout(80);
  const bridgeEdges = await mobilePage.evaluate(() => (
    globalThis.arteryCity.sim.graph.serialize().filter((edge) => edge.type === 'bridge').length
  ));

  await mobilePage.evaluate(() => {
    const game = globalThis.arteryCity;
    game.sim.city.water.clear();
    game.sim.graph.load([]);
    game.sim.addRoadSegment({ x: -4, z: 0 }, { x: -2, z: 0 }, 'road', true);
    game.sim.addRoadSegment({ x: 2, z: 0 }, { x: 4, z: 0 }, 'road', true);
    game.renderer.refreshStatic();
  });
  await mobilePage.locator('[data-mobile-panel="tools"]').click();
  await mobilePage.locator('[data-tool="motorway"]').click();
  const overbridgePoints = await mobilePage.evaluate(() => {
    const game = globalThis.arteryCity;
    const rect = game.renderer.renderer.domElement.getBoundingClientRect();
    const screen = (x, z) => {
      const point = game.renderer.camera.position.clone().set(x * 4, 0.08, z * 4).project(game.renderer.camera);
      return {
        x: rect.left + (point.x + 1) * rect.width / 2,
        y: rect.top + (1 - point.y) * rect.height / 2
      };
    };
    return { start: screen(-2, 0), end: screen(2, 0) };
  });
  await dispatchTouchDrag(session, overbridgePoints.start, overbridgePoints.end, 4);
  await mobilePage.waitForTimeout(80);
  const overbridgePlaced = await mobilePage.evaluate(() => (
    globalThis.arteryCity.sim.graph.serialize().some((edge) => edge.type === 'motorway')
  ));
  await mobilePage.locator('[data-mobile-panel="tools"]').click();
  await mobilePage.locator('[data-tool="delete"]').click();
  await dispatchTouchTap(session, centerPoint, 5);
  await mobilePage.waitForTimeout(80);
  const overbridgeRemoved = await mobilePage.evaluate(() => (
    !globalThis.arteryCity.sim.graph.serialize().some((edge) => edge.type === 'motorway')
  ));

  await mobilePage.evaluate(() => {
    const game = globalThis.arteryCity;
    game.sim.graph.load([]);
    game.sim.addRoadSegment({ x: -1, z: 0 }, { x: 1, z: 0 }, 'road', true);
    game.sim.addRoadSegment({ x: 0, z: -1 }, { x: 0, z: 1 }, 'road', true);
    game.renderer.refreshStatic();
  });
  await mobilePage.locator('[data-mobile-panel="tools"]').click();
  await mobilePage.locator('[data-tool="light"]').click();
  await dispatchTouchTap(session, centerPoint, 6);
  await mobilePage.waitForTimeout(80);
  const lightPlaced = await mobilePage.evaluate(() => globalThis.arteryCity.sim.roadAddons.get('0,0'));
  await mobilePage.locator('[data-mobile-panel="tools"]').click();
  await mobilePage.locator('[data-tool="delete"]').click();
  await dispatchTouchTap(session, centerPoint, 7);
  await mobilePage.waitForTimeout(80);
  const lightRemoved = await mobilePage.evaluate(() => !globalThis.arteryCity.sim.roadAddons.has('0,0'));

  const result = {
    viewport,
    initialLayout,
    roadReachable: Boolean(roadReachable && roadReachable.x >= 0 && roadReachable.x < viewport.width),
    deleteReachable: Boolean(deleteReachable && deleteReachable.x >= 0 && deleteReachable.x < viewport.width),
    roadsAfterDraw,
    roadsAfterDelete,
    bridgeEdges,
    overbridgePlaced,
    overbridgeRemoved,
    lightPlaced,
    lightRemoved
  };
  await context.close();
  return result;
}

const mobileChecks = [
  await mobileInteractionCheck({ width: 390, height: 844 }),
  await mobileInteractionCheck({ width: 844, height: 390 })
];

const result = await page.evaluate(() => {
  const canvas = document.querySelector('canvas');
  const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
  const pixels = new Uint8Array(4);
  gl.readPixels(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  return {
    title: document.querySelector('.brand-panel strong')?.textContent,
    canvasWidth: canvas.width,
    canvasHeight: canvas.height,
    centerPixel: [...pixels],
    activeTool: document.querySelector('[data-tool].active')?.dataset.tool,
    activeSpeed: document.querySelector('.speed-panel [data-command].active')?.dataset.command,
    iconButtons: [...document.querySelectorAll('.icon-button')].map((button) => ({
      label: button.getAttribute('aria-label'),
      hasSvg: Boolean(button.querySelector('svg'))
    })),
    missionCount: document.querySelectorAll('.mission').length,
    missionText: [...document.querySelectorAll('.mission')].map((item) => item.textContent.trim()),
    missionCatalogLabel: document.querySelector('[data-mission-catalog-count]')?.textContent,
    missionIconCheck: [...document.querySelectorAll('.mission')].map((item) => ({
      icons: item.querySelectorAll('svg').length,
      visibleText: item.textContent.trim(),
      titleLabel: item.querySelector('.mission-icon')?.getAttribute('aria-label'),
      rewardLabel: item.querySelector('em')?.getAttribute('aria-label')
    })),
    collapsiblePanelCheck: {
      total: document.querySelectorAll('[data-collapse-panel]').length,
      collapsedBefore: document.querySelector('.tool-stack')?.classList.contains('collapsed'),
      toggled: (() => {
        const button = document.querySelector('[data-collapse-panel="tool-stack"]');
        button?.click();
        const collapsed = document.querySelector('.tool-stack')?.classList.contains('collapsed');
        button?.click();
        return collapsed;
      })()
    },
    settingsOpen: document.querySelector('.settings-drawer')?.classList.contains('open'),
    statCount: document.querySelectorAll('[data-stat]').length,
    resourceCount: document.querySelectorAll('[data-resource]').length,
    minimapPresent: Boolean(document.querySelector('.minimap-panel')),
    topStatsText: document.querySelector('.top-stats')?.textContent,
    leftControls: {
      width: document.querySelector('.left-hud')?.getBoundingClientRect().width,
      height: document.querySelector('.left-hud')?.getBoundingClientRect().height,
      columns: getComputedStyle(document.querySelector('.tool-stack')).gridTemplateColumns
    },
    tutorialOpen: document.querySelector('.tutorial-panel')?.classList.contains('open'),
    vehicleInstances: (() => {
      const instances = globalThis.arteryCity.renderer.ensureVehicleInstances('red', 500);
      const wheelOffsets = globalThis.arteryCity.renderer.vehicleWheelOffsets();
      return {
        capacity: instances.capacity,
        bodyInstanced: instances.body.isInstancedMesh === true,
        cabinInstanced: instances.cabin.isInstancedMesh === true,
        glowInstanced: instances.glow.isInstancedMesh === true,
        wingRemoved: instances.wing === undefined,
        noseInstanced: instances.nose.isInstancedMesh === true,
        wheelsInstanced: instances.wheels.isInstancedMesh === true,
        wheelCapacity: instances.wheelCapacity,
        wheelCornerSpread: {
          x: Math.max(...wheelOffsets.map((point) => point.x)) - Math.min(...wheelOffsets.map((point) => point.x)),
          z: Math.max(...wheelOffsets.map((point) => point.z)) - Math.min(...wheelOffsets.map((point) => point.z))
        },
        drawObjects: globalThis.arteryCity.renderer.groups.vehicles.children.length
      };
    })(),
    warehouseModelCheck: (() => {
      let warehouses = 0;
      let sourceMarkers = 0;
      let destinationPins = 0;
      let coloredBuildings = 0;
      globalThis.arteryCity.renderer.groups.buildings.traverse((item) => {
        if (item.userData?.warehouseModel) warehouses += 1;
        if (item.userData?.sourceMarker) sourceMarkers += 1;
        if (item.userData?.mapPin) destinationPins += 1;
        if (item.userData?.warehouseModel && item.material?.color) {
          const hex = `#${item.material.color.getHexString()}`;
          if (!['#c8cdc8', '#d5d8d1', '#f0eee4', '#eef0e8'].includes(hex)) coloredBuildings += 1;
        }
      });
      return {
        warehouses,
        sourceMarkers,
        destinationPins,
        coloredBuildings,
        buildings: globalThis.arteryCity.sim.city.buildings.length
      };
    })(),
    hudDepthCheck: (() => {
      const panel = document.querySelector('.hud-panel');
      const button = document.querySelector('.icon-button');
      return {
        panelShadow: getComputedStyle(panel).boxShadow,
        buttonBackground: getComputedStyle(button).backgroundImage
      };
    })(),
    multiplayerCheck: (() => {
      const game = globalThis.arteryCity;
      const first = { id: 'player-blue', name: 'Blue Planner', color: '#36a3ff' };
      const second = { id: 'player-gold', name: 'Gold Planner', color: '#f2b84b' };
      game.multiplayer.players.set(first.id, first);
      game.multiplayer.players.set(second.id, second);
      game.sim.multiplayerPlayers = new Map(game.multiplayer.players);
      game.sim.addRoadSegment({ x: -2, z: -2 }, { x: -1, z: -2 }, 'road', true, { ownerId: first.id });
      game.sim.addRoadSegment({ x: -1, z: -2 }, { x: 0, z: -2 }, 'road', true, { ownerId: second.id });
      game.sim.addRoadSegment({ x: 1, z: 1 }, { x: 2, z: 1 }, 'road', true, { ownerId: first.id });
      game.sim.addRoadSegment({ x: 1, z: 1 }, { x: 1, z: 2 }, 'road', true, { ownerId: first.id });
      game.sim.addRoadSegment({ x: 1, z: 1 }, { x: 0, z: 1 }, 'road', true, { ownerId: first.id });
      game.sim.placeAddon({ x: 1, z: 1 }, 'roundabout', { ownerId: second.id });
      game.renderer.refreshStatic();
      game.ui.updateMultiplayer(game.multiplayer.state());
      game.multiplayer.addFriend('ABCD1234', 'Road Friend');
      const inviteRoom = game.multiplayer.inviteFriend('ABCD1234');
      game.ui.updateMultiplayer(game.multiplayer.state());
      const edges = game.sim.graph.serialize().filter((edge) => edge.ownerId);
      const ownerBatches = [];
      game.renderer.groups.roads.traverse((item) => {
        if (item.userData?.batch?.startsWith('owner:')) ownerBatches.push(item.userData.batch);
      });
      const addonOwnerHalo = game.renderer.groups.addons.children.some((group) => (
        group.children.some((child) => child.userData?.ownerId === second.id)
      ));
      const destinationFixed = game.renderer.groups.buildings.children
        .filter((group) => game.sim.destinations().some((destination) => destination.id === group.userData.buildingId))
        .every((group) => group.userData.fixedDestinationRotation === true);
      return {
        ownedEdges: edges.length,
        ownerIds: [...new Set(edges.map((edge) => edge.ownerId))].length,
        ownerBatches: ownerBatches.length,
        addonOwnerHalo,
        legendPlayers: document.querySelectorAll('[data-player-legend] span').length,
        friendCodeVisible: Boolean(document.querySelector('[data-friend-code]')?.textContent?.length),
        friendRows: document.querySelectorAll('[data-friend-list] article').length,
        inviteRoom,
        destinationFixed
      };
    })()
  };
});
result.tutorial = { before: tutorialBefore, after: tutorialAfter };
result.saveToast = saveToast;
result.pauseActive = pauseActive;
result.canvasGesture = { roadsBeforeGesture, roadsAfterPlant, roadsAfterCanvasClear };
result.minimapCheck = { minimapCameraBefore, minimapCameraAfter, minimapPixel };
result.replayBrowser = {
  liveRoadsBeforeReplay,
  replayOpened,
  settingsClosedDuringReplay,
  replayTotal,
  replayStartState,
  replayAfterForward,
  replayAfterPlay,
  replayExitState
};
result.dragDropCheck = dragDropCheck;
result.overloadBrowserCheck = overloadBrowserCheck;
result.failedBrowserCheck = failedBrowserCheck;
result.audioCheck = { mutedAudioState, activeAudioState, pausedAudioState };
result.staticBatchCheck = staticBatchCheck;
result.initial3DCheck = initial3DCheck;
result.cameraOrbitCheck = { yawBeforeRotate, yawAfterRotate };
result.playerCheck = playerCheck;
result.overbridgeDragBrowserCheck = overbridgeDragBrowserCheck;
result.mobileChecks = mobileChecks;

await browser.close();

if (messages.some((item) => item.startsWith('error') || item.startsWith('pageerror'))) {
  console.error(messages.join('\n'));
  process.exit(1);
}

const allButtonsHaveIcons = result.iconButtons.every((button) => button.label && button.hasSvg);

if (
  !result.title ||
  result.canvasWidth <= 0 ||
  result.canvasHeight <= 0 ||
  result.centerPixel.every((value) => value === 0) ||
  result.activeTool !== 'light' ||
  result.missionCount < 3 ||
  !allButtonsHaveIcons ||
  result.statCount < 6 ||
  result.resourceCount < 6 ||
  !result.minimapPresent ||
  result.minimapCheck.minimapCameraBefore === result.minimapCheck.minimapCameraAfter ||
  result.minimapCheck.minimapPixel.every((value) => value === 0) ||
  !result.topStatsText.includes('POP') ||
  !result.saveToast.includes('Saved') ||
  !result.pauseActive ||
  result.canvasGesture.roadsAfterPlant >= result.canvasGesture.roadsBeforeGesture ||
  result.canvasGesture.roadsAfterCanvasClear <= result.canvasGesture.roadsAfterPlant ||
  cleanMapCheck.initialRoads !== 0 ||
  cleanMapCheck.vehiclesWithoutRoads !== 0 ||
  plantedRoadCheck.plantedRoads <= 0 ||
  plantedRoadCheck.vehiclesWithRoads <= 0 ||
  returnTripCheck.arrivedState !== 'arrived' ||
  returnTripCheck.tripsAfterArrival !== 1 ||
  !returnTripCheck.returnStarted ||
  !returnTripCheck.returnsToOrigin ||
  !returnTripCheck.removedAfterHome ||
  !returnTripCheck.scoredOnce ||
  returnTripCheck.pooledVehicleCount < 1 ||
  !returnTripCheck.reusedVehicle ||
  !returnTripCheck.entryContinuous ||
  !returnTripCheck.exitContinuous ||
  !parkingCheck.distinctSlots ||
  !parkingCheck.distinctPoses ||
  !parkingCheck.bothArrived ||
  realMapCheck.mapId !== 'manhattan' ||
  realMapCheck.restoredMapId !== 'manhattan' ||
  realMapCheck.starterRoads < 100 ||
  realMapCheck.starterControls < 1 ||
  realMapCheck.restoredRoads !== realMapCheck.starterRoads ||
  realMapCheck.mapName !== 'Midtown Manhattan' ||
  realMapCheck.source !== 'OpenStreetMap' ||
  realMapCheck.diagonalRoads < 20 ||
  realMapCheck.junctions < 20 ||
  realMapCheck.alternateRouteAfterClosure < 2 ||
  !diagonalInfrastructureCheck.roadOk ||
  !diagonalInfrastructureCheck.roadHasDiagonal ||
  diagonalInfrastructureCheck.routeLength < 2 ||
  !diagonalInfrastructureCheck.bridgeOk ||
  diagonalInfrastructureCheck.bridgeUsed !== 1 ||
  diagonalInfrastructureCheck.bridgeMidElevation <= diagonalInfrastructureCheck.roadElevation ||
  diagonalInfrastructureCheck.bridgeFractionalElevation <= diagonalInfrastructureCheck.roadElevation ||
  diagonalInfrastructureCheck.bridgeDiagonalEdges < 1 ||
  !diagonalInfrastructureCheck.overbridgeOk ||
  missionCatalogCheck.total < 1000 ||
  missionCatalogCheck.cities < 40 ||
  !rightClickClearCheck.ok ||
  rightClickClearCheck.roadsAfter !== rightClickClearCheck.roadsBefore - 1 ||
  !crossingResourceCheck.bridgeResult.ok ||
  crossingResourceCheck.bridgeResult.bridgesUsed !== 1 ||
  crossingResourceCheck.bridgeEdges !== 3 ||
  crossingResourceCheck.bridgeCrossingsAfterBuild !== 1 ||
  crossingResourceCheck.bridgeInventoryAfterBuild !== crossingResourceCheck.bridgeInventoryBefore - 1 ||
  crossingResourceCheck.duplicateRoadsUsed !== 0 ||
  crossingResourceCheck.bridgeInventoryAfterPartialRemoval !== crossingResourceCheck.bridgeInventoryAfterBuild ||
  crossingResourceCheck.bridgeInventoryAfterFullRemoval !== crossingResourceCheck.bridgeInventoryBefore ||
  !crossingResourceCheck.straightBridgeOk ||
  !crossingResourceCheck.bentBridgeRejected ||
  !crossingResourceCheck.bentBridgeReason.includes('straight') ||
  crossingResourceCheck.doubleBridgesUsed !== 2 ||
  crossingResourceCheck.doubleBridgeInventoryDelta !== 2 ||
  !crossingResourceCheck.atomicFailureRejected ||
  crossingResourceCheck.atomicRoadsAfterFailure !== 0 ||
  !crossingResourceCheck.atomicResourcesRestored ||
  !crossingResourceCheck.atomicReplayRestored ||
  !crossingResourceCheck.previewValid ||
  !crossingResourceCheck.previewLeavesRoadsUnchanged ||
  crossingResourceCheck.restoredCrossings !== 1 ||
  crossingResourceCheck.restoredCrossingEdges < 2 ||
  bridgeMotionCheck.rampRise <= 0 ||
  bridgeMotionCheck.rampSlope <= 0 ||
  bridgeMotionCheck.rampVehicleY <= 0.62 ||
  bridgeMotionCheck.rampVehicleY >= bridgeMotionCheck.deckVehicleY ||
  bridgeMotionCheck.rampVehicleDY <= 0 ||
  bridgeMotionCheck.rampStartDY >= bridgeMotionCheck.rampVehicleDY * 0.1 ||
  bridgeMotionCheck.deckPoseAlignment > 0.001 ||
  !bridgeMotionCheck.aboveDeck ||
  !motorwayCheck.placed ||
  !motorwayCheck.diagonal ||
  motorwayCheck.directEdgeCount !== 0 ||
  motorwayCheck.motorwaysUsed !== 1 ||
  !motorwayCheck.roadsUnchanged ||
  !motorwayCheck.elevatedPose ||
  !motorwayCheck.curvedTangent ||
  motorwayCheck.opposingLaneSeparation < 1.1 ||
  motorwayCheck.smoothRampLaneEntry > 0.02 ||
  motorwayCheck.entryHandoffDistance > 0.04 ||
  motorwayCheck.exitHandoffDistance > 0.04 ||
  motorwayCheck.entryDirectionDot < 0.98 ||
  motorwayCheck.exitDirectionDot < 0.98 ||
  motorwayCheck.maximumDeckOffset > 0.7 ||
  motorwayCheck.minimumDeckClearance < 0.3 ||
  !motorwayCheck.replayDirect ||
  !motorwayCheck.snapshotDirect ||
  !motorwayCheck.removed ||
  !motorwayCheck.motorwayRefunded ||
  !overbridgeEditCheck.endpointFound ||
  !overbridgeEditCheck.outsideRejected ||
  !overbridgeEditCheck.moved ||
  !overbridgeEditCheck.oldEdgeRemoved ||
  !overbridgeEditCheck.newEdgePresent ||
  !overbridgeEditCheck.inventoryUsedOnlyOnce ||
  !overbridgeEditCheck.replayedMove ||
  !mapBoundaryCheck.roadRejected ||
  !mapBoundaryCheck.overbridgeRejected ||
  !mapBoundaryCheck.noRoadAdded ||
  !addonClearCheck.lightRemoved ||
  !addonClearCheck.lightRefunded ||
  !addonClearCheck.roundaboutRemoved ||
  !addonClearCheck.roundaboutRefunded ||
  !addonClearCheck.roadRemains ||
  !signalCheck.placed ||
  signalCheck.phase !== 'vertical' ||
  !signalCheck.verticalAllowed ||
  signalCheck.horizontalAllowed ||
  !(signalMotionCheck.redApproachSpeed < signalMotionCheck.greenApproachSpeed) ||
  signalMotionCheck.redApproachProgress > 0.72 ||
  redQueueSpacingCheck.separation < 0.3 ||
  adaptiveSignalCheck.clearancePhase !== 'all-red' ||
  adaptiveSignalCheck.queuedPhase !== 'horizontal' ||
  adaptiveSignalCheck.horizontalPressure <= 1 ||
  demandSignalCheck.rapidClearance !== 'all-red' ||
  demandSignalCheck.requestedGreen !== 'horizontal' ||
  demandSignalCheck.heldGreenWithoutOpposition !== 'horizontal' ||
  demandSignalCheck.horizontalPressure <= 0 ||
  demandSignalCheck.verticalPressure !== 0 ||
  fourWayFlowCheck.light.crossed !== 24 ||
  !fourWayFlowCheck.light.lockReleased ||
  fourWayFlowCheck.light.maximumWait > 40 ||
  fourWayFlowCheck.roundabout.crossed !== 24 ||
  !fourWayFlowCheck.roundabout.lockReleased ||
  fourWayFlowCheck.roundabout.maximumWait > 40 ||
  rerouteContinuityCheck.progress !== 0.64 ||
  rerouteContinuityCheck.current?.x !== -1 ||
  rerouteContinuityCheck.next?.x !== 0 ||
  rerouteContinuityCheck.destination?.x !== 2 ||
  !stuckBypassRecoveryCheck.lockCleared ||
  !stuckBypassRecoveryCheck.waitReset ||
  !stuckBypassRecoveryCheck.usesBypass ||
  !(opposingCheck.yieldingCarSpeed < opposingCheck.priorityCarSpeed) ||
  !(junctionReservationCheck.yieldingSpeed < junctionReservationCheck.prioritySpeed) ||
  !controlWakeCheck.placed ||
  !controlWakeCheck.lockCleared ||
  !controlWakeCheck.waitReset ||
  !controlWakeCheck.rerouteReady ||
  roundaboutQueueSpacingCheck.separation < 0.3 ||
  !(overlapCheck.rearSpeed < overlapCheck.frontSpeed) ||
  !roundaboutCurveCheck.avoidsCenter ||
  !roundaboutCurveCheck.followsLane ||
  roundaboutCurveCheck.joinDistance > 0.03 ||
  roundaboutCurveCheck.tangentDot < 0.98 ||
  laneContinuityCheck.roundaboutEntryDistance > 0.02 ||
  expansionCheck.initialDistrict.size !== 16 ||
  expansionCheck.levelAfterRoadsOnly !== expansionCheck.initialDistrict.level ||
  expansionCheck.levelAfterTripsOnly !== expansionCheck.initialDistrict.level ||
  !expansionCheck.missionsComplete ||
  expansionCheck.size <= expansionCheck.initialDistrict.size ||
  expansionCheck.level <= expansionCheck.initialDistrict.level ||
  expansionCheck.buildings <= expansionCheck.initialDistrict.buildings ||
  !roadSafePlacementCheck.motorwaySpanProtected ||
  roadSafePlacementCheck.fallback?.x !== 0 ||
  roadSafePlacementCheck.fallback?.z !== 1 ||
  roadSafePlacementCheck.terrainOnRoad ||
  roadSafePlacementCheck.buildingOnRoad ||
  result.leftControls.width > 160 ||
  result.leftControls.height > 500 ||
  pathFollowCheck.length !== 2 ||
  pathFollowCheck.end.x !== 3 ||
  pathFollowCheck.end.z !== 2 ||
  !pathFollowCheck.diagonalPreserved ||
  pathFollowCheck.directVector.x !== 3 ||
  pathFollowCheck.directVector.z !== 2 ||
  pacingCheck.gameOverAfterOneMinuteWithoutRoads ||
  result.activeSpeed !== 'speedSlow' ||
  result.missionIconCheck.some((mission) => mission.icons < 2) ||
  !result.missionIconCheck.some((mission) => mission.titleLabel === 'First Commute') ||
  !result.missionText.some((text) => text.includes('Complete 30 trips')) ||
  result.missionText.some((text) => text.includes('First Commute')) ||
  !result.missionCatalogLabel?.includes('1008+') ||
  result.collapsiblePanelCheck.total < 8 ||
  !result.collapsiblePanelCheck.toggled ||
  !result.tutorialOpen ||
  result.tutorial.before === result.tutorial.after ||
  result.vehicleInstances.capacity < 500 ||
  !result.vehicleInstances.bodyInstanced ||
  !result.vehicleInstances.cabinInstanced ||
  !result.vehicleInstances.glowInstanced ||
  !result.vehicleInstances.wingRemoved ||
  !result.vehicleInstances.noseInstanced ||
  !result.vehicleInstances.wheelsInstanced ||
  result.vehicleInstances.wheelCapacity < 2000 ||
  result.vehicleInstances.wheelCornerSpread.x < 1.3 ||
  result.vehicleInstances.wheelCornerSpread.z < 1.25 ||
  result.vehicleInstances.drawObjects > 45 ||
  result.warehouseModelCheck.warehouses !== result.warehouseModelCheck.buildings ||
  result.warehouseModelCheck.sourceMarkers < 1 ||
  result.warehouseModelCheck.destinationPins !== result.initial3DCheck.mapObjects.buildings - result.initial3DCheck.sourceBuildings ||
  result.warehouseModelCheck.coloredBuildings < result.warehouseModelCheck.buildings ||
  !result.hudDepthCheck.panelShadow.includes('inset') ||
  result.hudDepthCheck.buttonBackground === 'none' ||
  result.multiplayerCheck.ownedEdges < 5 ||
  result.multiplayerCheck.ownerIds < 2 ||
  result.multiplayerCheck.ownerBatches < 4 ||
  !result.multiplayerCheck.addonOwnerHalo ||
  result.multiplayerCheck.legendPlayers < 2 ||
  !result.multiplayerCheck.friendCodeVisible ||
  result.multiplayerCheck.friendRows < 1 ||
  !result.multiplayerCheck.inviteRoom?.includes('abcd') ||
  !result.multiplayerCheck.destinationFixed ||
  !result.initial3DCheck.perspectiveCamera ||
  !result.initial3DCheck.shadows ||
  !result.initial3DCheck.waterSurface ||
  result.initial3DCheck.sourceMarkers !== result.initial3DCheck.sourceBuildings ||
  !result.initial3DCheck.greenSourcesBacked ||
  !result.overbridgeDragBrowserCheck.moved ||
  !result.overbridgeDragBrowserCheck.oldRemoved ||
  !result.overbridgeDragBrowserCheck.inventoryStable ||
  result.overbridgeDragBrowserCheck.handles !== 2 ||
  !result.overbridgeDragBrowserCheck.toast?.includes('reconnected') ||
  result.mobileChecks.length !== 2 ||
  result.mobileChecks.some((check) => (
    check.initialLayout.visibleBlockingPanels !== 0
    || !check.initialLayout.dockVisible
    || check.initialLayout.dockAreaRatio > 0.08
    || check.initialLayout.touchAction !== 'none'
    || !check.roadReachable
    || !check.deleteReachable
    || check.roadsAfterDraw < 1
    || check.roadsAfterDelete >= check.roadsAfterDraw
    || check.bridgeEdges < 1
    || !check.overbridgePlaced
    || !check.overbridgeRemoved
    || check.lightPlaced !== 'light'
    || !check.lightRemoved
  )) ||
  !(result.initial3DCheck.firstWaterSurfaceY > result.initial3DCheck.groundTop + 0.2) ||
  !result.initial3DCheck.terrain.water ||
  !result.initial3DCheck.terrain.mountain ||
  !result.initial3DCheck.terrain.park ||
  !(result.initial3DCheck.cameraHeight > 10) ||
  Math.abs(result.cameraOrbitCheck.yawAfterRotate - result.cameraOrbitCheck.yawBeforeRotate) < 0.1 ||
  replayCheck.eventTypes.filter((type) => type === 'road:add').length !== 2 ||
  !replayCheck.eventTypes.includes('addon:place') ||
  !replayCheck.eventTypes.includes('addon:remove') ||
  !replayCheck.eventTypes.includes('road:remove') ||
  replayCheck.loadedEvents !== replayCheck.snapshotEvents ||
  replayCheck.startRoads !== 0 ||
  replayCheck.roadsAtSecondEvent !== 2 ||
  replayCheck.addonsAtThirdEvent !== 1 ||
  replayCheck.endRoads !== 1 ||
  replayCheck.endAddons !== 0 ||
  replayCheck.viewRoads !== 2 ||
  replayCheck.liveRoads !== 1 ||
  !replayCheck.isolatedBuildings ||
  !result.replayBrowser.replayOpened ||
  !result.replayBrowser.settingsClosedDuringReplay ||
  result.replayBrowser.replayTotal < 2 ||
  result.replayBrowser.replayStartState.rendererRoads !== 0 ||
  result.replayBrowser.replayStartState.liveRoads !== result.replayBrowser.liveRoadsBeforeReplay ||
  result.replayBrowser.replayAfterForward.index !== 1 ||
  result.replayBrowser.replayAfterForward.speed !== 2 ||
  result.replayBrowser.replayAfterPlay.index <= result.replayBrowser.replayAfterForward.index ||
  result.replayBrowser.replayExitState.active ||
  !result.replayBrowser.replayExitState.rendererIsLive ||
  result.replayBrowser.replayExitState.liveRoads !== result.replayBrowser.liveRoadsBeforeReplay ||
  result.dragDropCheck.roundaboutPlaced !== 'roundabout' ||
  result.dragDropCheck.bridgeCrossings !== 1 ||
  result.dragDropCheck.bridgeEdges < 2 ||
  result.dragDropCheck.bridgesUsed !== 1 ||
  !result.dragDropCheck.dragClassCleared ||
  !result.overloadBrowserCheck.open ||
  !result.overloadBrowserCheck.text.includes('10s') ||
  result.overloadBrowserCheck.warningObjects < 1 ||
  !result.overloadBrowserCheck.rooftopMarker ||
  result.overloadBrowserCheck.buildingLabels !== 0 ||
  !result.failedBrowserCheck.text.includes('FAILED') ||
  !result.failedBrowserCheck.failedMarker ||
  !result.audioCheck.mutedAudioState.mixerReady ||
  !result.audioCheck.mutedAudioState.settings.muted ||
  result.audioCheck.activeAudioState.settings.muted ||
  result.audioCheck.activeAudioState.settings.master !== 0.25 ||
  result.audioCheck.activeAudioState.settings.ambient !== 0.3 ||
  result.audioCheck.activeAudioState.settings.traffic !== 0.65 ||
  result.audioCheck.activeAudioState.settings.ui !== 0.4 ||
  result.audioCheck.activeAudioState.persisted.master !== 0.25 ||
  result.audioCheck.activeAudioState.trafficLevel < 0.9 ||
  result.audioCheck.pausedAudioState.trafficLevel !== 0.08 ||
  !result.staticBatchCheck.allRoadBatchesInstanced ||
  result.staticBatchCheck.roadObjects > 6 ||
  result.staticBatchCheck.roadInstances < 1000 ||
  !result.staticBatchCheck.addonStable ||
  result.staticBatchCheck.signalLampCount !== 4 ||
  !result.staticBatchCheck.roundaboutVisual.hasRoadRing ||
  result.staticBatchCheck.roundaboutVisual.innerRadius >=
    result.staticBatchCheck.roundaboutVisual.outerRadius ||
  !result.staticBatchCheck.roundaboutVisual.hasIslandAndCurbs ||
  !result.staticBatchCheck.farLOD.length ||
  result.staticBatchCheck.farLOD.some((detail) => detail.visible) ||
  result.staticBatchCheck.nearLOD.some((detail) => !detail.visible) ||
  result.playerCheck.profile.displayName !== 'Voxel Driver' ||
  result.playerCheck.drawerName !== 'Voxel Driver' ||
  result.playerCheck.session !== playerEmail ||
  'passwordHash' in result.playerCheck.publicProfile ||
  'salt' in result.playerCheck.publicProfile ||
  result.playerCheck.profile.stats.gamesStarted < 1 ||
  result.playerCheck.profile.stats.citiesSaved < 1 ||
  result.playerCheck.profile.stats.playSeconds < 60 ||
  !result.playerCheck.statsText.includes('BEST TRIPS') ||
  !challengeCheck.identity?.id.startsWith('daily:') ||
  challengeCheck.scores.length < 1 ||
  challengeCheck.scores[0].trips !== 42 ||
  challengeCheck.scores[0].week !== 4 ||
  challengeCheck.rankingRows < 1 ||
  challengeCheck.currentPlayerRows !== 1 ||
  !challengeCheck.shareEnabled ||
  !challengeDrawerOpen ||
  failureCountdownCheck.remaining !== 10 ||
  failureCountdownCheck.pins !== 2 ||
  !failedDestinationCheck.gameOver ||
  !failedDestinationCheck.failed ||
  !failedDestinationCheck.warningFailed ||
  !failedDestinationCheck.restoredFailed ||
  levelProgressionCheck.cities[0].hardObstacles >= levelProgressionCheck.cities[1].hardObstacles ||
  levelProgressionCheck.cities[1].hardObstacles >= levelProgressionCheck.cities[2].hardObstacles ||
  levelProgressionCheck.level1Roads <= levelProgressionCheck.level3Roads ||
  levelProgressionCheck.level1DemandScale >= levelProgressionCheck.level3DemandScale ||
  levelProgressionCheck.level1RoundaboutCapacity <= levelProgressionCheck.level3RoundaboutCapacity
) {
  console.error(JSON.stringify({
    result,
    challengeCheck,
    challengeDrawerOpen,
    cleanMapCheck,
    plantedRoadCheck,
    returnTripCheck,
    parkingCheck,
    realMapCheck,
    diagonalInfrastructureCheck,
    missionCatalogCheck,
    rightClickClearCheck,
    addonClearCheck,
    crossingResourceCheck,
    bridgeMotionCheck,
    motorwayCheck,
    overbridgeEditCheck,
    mapBoundaryCheck,
    signalCheck,
    signalMotionCheck,
    redQueueSpacingCheck,
    adaptiveSignalCheck,
    demandSignalCheck,
    fourWayFlowCheck,
    rerouteContinuityCheck,
    stuckBypassRecoveryCheck,
    opposingCheck,
    junctionReservationCheck,
    controlWakeCheck,
    roundaboutQueueSpacingCheck,
    overlapCheck,
    roundaboutCurveCheck,
    laneContinuityCheck,
    expansionCheck,
    roadSafePlacementCheck,
    pathFollowCheck,
    pacingCheck,
    replayCheck,
    failureCountdownCheck,
    failedDestinationCheck,
    levelProgressionCheck
  }, null, 2));
  process.exit(1);
}

console.log(JSON.stringify({
  ...result,
  challengeCheck,
  challengeDrawerOpen,
  cleanMapCheck,
  returnTripCheck,
  parkingCheck,
  realMapCheck,
  diagonalInfrastructureCheck,
  missionCatalogCheck,
  plantedRoadCheck,
  rightClickClearCheck,
  addonClearCheck,
  crossingResourceCheck,
  bridgeMotionCheck,
  motorwayCheck,
  overbridgeEditCheck,
  mapBoundaryCheck,
  signalCheck,
  signalMotionCheck,
  adaptiveSignalCheck,
  demandSignalCheck,
  fourWayFlowCheck,
  rerouteContinuityCheck,
  opposingCheck,
  junctionReservationCheck,
  overlapCheck,
  roundaboutCurveCheck,
  laneContinuityCheck,
  expansionCheck,
  roadSafePlacementCheck,
  pathFollowCheck,
  pacingCheck,
  replayCheck,
  failureCountdownCheck,
  failedDestinationCheck,
  levelProgressionCheck,
  messages
}, null, 2));
