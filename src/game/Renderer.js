import * as THREE from 'three';
import { COLORS } from './constants.js';
import { GRID, fromKey, gridToWorld, key } from '../core/math.js';

function smoothstep(value) {
  const clamped = Math.max(0, Math.min(1, value));
  return clamped * clamped * (3 - 2 * clamped);
}

export class Renderer {
    constructor(container, sim) {
    this.container = container;
    this.sim = sim;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#a8bec8');
    this.scene.fog = new THREE.Fog('#a8bec8', 155, 335);
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 700);
    this.camera.up.set(0, 1, 0);
    this.cameraTarget = new THREE.Vector3(0, 0.8, 0);
    this.viewSize = 92;
    this.minViewSize = 22;
    this.maxViewSize = 230;
    this.cameraYaw = Math.PI * 0.25;
    this.cameraPitch = Math.PI * 0.3;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.append(this.renderer.domElement);
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.ground = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 240),
      new THREE.MeshBasicMaterial({ color: '#4d6f52', transparent: true, opacity: 0 })
    );
    this.ground.rotateX(-Math.PI / 2);
    this.ground.position.y = 0.06;
    this.scene.add(this.ground);
    this.groups = {
      terrain: new THREE.Group(),
      roads: new THREE.Group(),
      addons: new THREE.Group(),
      buildings: new THREE.Group(),
      warnings: new THREE.Group(),
      vehicles: new THREE.Group(),
      preview: new THREE.Group()
    };
    Object.values(this.groups).forEach((group) => this.scene.add(group));
    this.vehicleInstances = new Map();
    this.vehicleBodyGeometry = new THREE.BoxGeometry(1.05, 0.26, 1.82);
    this.vehicleCabinGeometry = new THREE.BoxGeometry(0.66, 0.24, 0.82);
    this.vehicleGlowGeometry = new THREE.CylinderGeometry(0.62, 0.74, 0.055, 18);
    this.vehicleNoseGeometry = new THREE.ConeGeometry(0.42, 0.62, 4);
    this.vehicleWheelGeometry = new THREE.CylinderGeometry(0.19, 0.19, 0.16, 14);
    this.vehicleCabinMaterial = new THREE.MeshStandardMaterial({
      color: '#dff7ff',
      emissive: '#2c8aa0',
      emissiveIntensity: 0.16,
      roughness: 0.18,
      metalness: 0.02
    });
    this.vehicleGlowMaterial = new THREE.MeshBasicMaterial({
      color: '#80efff',
      transparent: true,
      opacity: 0.42,
      depthWrite: false
    });
    this.vehicleWheelMaterial = new THREE.MeshStandardMaterial({
      color: '#111820',
      emissive: '#1a3340',
      emissiveIntensity: 0.08,
      roughness: 0.62,
      metalness: 0.08
    });
    this.vehicleDummy = new THREE.Object3D();
    this.vehicleCabinDummy = new THREE.Object3D();
    this.vehicleGlowDummy = new THREE.Object3D();
    this.vehicleNoseDummy = new THREE.Object3D();
    this.vehicleWheelDummy = new THREE.Object3D();
    this.staticDummy = new THREE.Object3D();
    this.signalLamps = [];
    this.waterSurface = null;
    this.addLights();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  addLights() {
    this.scene.add(new THREE.HemisphereLight('#dcecff', '#44604a', 2.15));
    const sun = new THREE.DirectionalLight('#fff4dc', 3.2);
    sun.position.set(-55, 90, 35);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -100;
    sun.shadow.camera.right = 100;
    sun.shadow.camera.top = 100;
    sun.shadow.camera.bottom = -100;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 240;
    sun.shadow.bias = -0.0004;
    this.scene.add(sun);
  }

  resize() {
    // also resize CSS3D renderer if present
    if (this.css3DRenderer) {
      this.css3DRenderer.setSize(this.container.clientWidth, this.container.clientHeight);
    }
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    const aspect = width / Math.max(1, height);
    this.aspect = aspect;
    this.updateCameraProjection();
    this.renderer.setSize(width, height, false);
  }

  updateCameraProjection() {
    const horizontal = Math.cos(this.cameraPitch) * this.viewSize;
    this.camera.aspect = this.aspect ?? 1;
    this.camera.position.set(
      this.cameraTarget.x + Math.cos(this.cameraYaw) * horizontal,
      this.cameraTarget.y + Math.sin(this.cameraPitch) * this.viewSize,
      this.cameraTarget.z + Math.sin(this.cameraYaw) * horizontal
    );
    this.camera.lookAt(this.cameraTarget);
    this.camera.updateProjectionMatrix();
  }

  zoom(delta, focus = null) {
    const before = focus ? this.gridFromClientPoint(focus.clientX, focus.clientY) : null;
    this.viewSize = Math.max(this.minViewSize, Math.min(this.maxViewSize, this.viewSize * delta));
    this.updateCameraProjection();
    const after = focus && before ? this.gridFromClientPoint(focus.clientX, focus.clientY) : null;
    if (before && after) {
      this.panBy((before.x - after.x) * GRID, (before.z - after.z) * GRID);
    }
  }

  panBy(worldDx, worldDz) {
    const rightX = Math.sin(this.cameraYaw);
    const rightZ = -Math.cos(this.cameraYaw);
    const forwardX = Math.cos(this.cameraYaw);
    const forwardZ = Math.sin(this.cameraYaw);
    this.cameraTarget.x += worldDx * rightX + worldDz * forwardX;
    this.cameraTarget.z += worldDx * rightZ + worldDz * forwardZ;
    this.updateCameraProjection();
  }

  rotateBy(deltaYaw, deltaPitch = 0) {
    this.cameraYaw += deltaYaw;
    this.cameraPitch = Math.max(0.42, Math.min(1.18, this.cameraPitch + deltaPitch));
    this.updateCameraProjection();
  }

  resetView() {
    this.cameraYaw = Math.PI * 0.25;
    this.cameraPitch = Math.PI * 0.3;
    this.fitCity();
  }

  focusGrid(x, z) {
    this.cameraTarget.set(x * GRID, 0.8, z * GRID);
    this.updateCameraProjection();
  }

  fitCity() {
    this.cameraTarget.set(0, 0.8, 0);
    const citySpan = (this.sim.city.size + 8) * GRID;
    this.viewSize = Math.max(76, citySpan * (this.aspect < 0.8 ? 1.42 : 1.05));
    this.updateCameraProjection();
  }

  refreshStatic() {
    this.clear(this.groups.terrain);
    this.waterSurface = null;
    this.clear(this.groups.roads);
    this.clear(this.groups.addons);
    this.signalLamps = [];
    this.clear(this.groups.buildings);
    this.clear(this.groups.warnings);
    this.warningSignature = null;
    this.drawTerrain();
    this.drawGrid();
    this.drawRoads();
    this.drawAddons();
    this.drawBuildings();
  }

  clear(group) {
    while (group.children.length) {
      const item = group.children.pop();
      item.traverse?.((child) => {
        child.geometry?.dispose();
        if (Array.isArray(child.material)) child.material.forEach((material) => material.dispose?.());
        else child.material?.dispose?.();
      });
      item.geometry?.dispose();
      if (Array.isArray(item.material)) item.material.forEach((material) => material.dispose?.());
      else item.material?.dispose?.();
    }
  }

  drawTerrain() {
    const base = new THREE.Mesh(
      new THREE.BoxGeometry((this.sim.city.size + 4) * GRID, 1.4, (this.sim.city.size + 4) * GRID),
      new THREE.MeshStandardMaterial({ color: '#547b58', roughness: 0.94 })
    );
    base.position.y = -0.68;
    base.receiveShadow = true;
    base.userData.terrainType = 'ground';
    base.userData.groundTop = 0.02;
    this.groups.terrain.add(base);
    this.drawWaterTerrain();
    this.drawParkTerrain();
    this.drawMountainTerrain();
  }

  drawGrid() {
    const helper = new THREE.GridHelper(
      (this.sim.city.size + 4) * GRID,
      this.sim.city.size + 4,
      '#76917a',
      '#6a866e'
    );
    helper.position.y = 0.075;
    helper.material.transparent = true;
    helper.material.opacity = 0.24;
    helper.userData.lodMax = 108;
    helper.userData.lodName = 'city-grid';
    this.groups.terrain.add(helper);
  }

  drawCells(cells, color, height) {
    if (!cells.size) return;
    const geometry = new THREE.BoxGeometry(GRID * 0.96, height, GRID * 0.96);
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.8 });
    const instances = new THREE.InstancedMesh(geometry, material, cells.size);
    let index = 0;
    for (const cell of cells) {
      const { x, z } = fromKey(cell);
      const pos = gridToWorld({ x, z }, height / 2);
      this.staticDummy.position.set(pos.x, pos.y, pos.z);
      this.staticDummy.rotation.set(0, 0, 0);
      this.staticDummy.scale.set(1, 1, 1);
      this.staticDummy.updateMatrix();
      instances.setMatrixAt(index, this.staticDummy.matrix);
      index += 1;
    }
    instances.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    instances.userData.batch = `terrain:${color}`;
    this.groups.terrain.add(instances);
  }

  drawWaterTerrain() {
    const cells = [...this.sim.city.water];
    if (!cells.length) return;
    const bed = new THREE.InstancedMesh(
      new THREE.BoxGeometry(GRID * 0.99, 0.34, GRID * 0.99),
      new THREE.MeshStandardMaterial({
        color: '#2477a6',
        emissive: '#0b3048',
        emissiveIntensity: 0.26,
        roughness: 0.5
      }),
      cells.length
    );
    const surface = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(GRID * 0.97, GRID * 0.97),
      new THREE.MeshPhysicalMaterial({
        color: '#55c5ee',
        emissive: '#0b4261',
        emissiveIntensity: 0.22,
        transparent: true,
        opacity: 0.94,
        roughness: 0.1,
        metalness: 0.08,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
        side: THREE.DoubleSide
      }),
      cells.length
    );
    cells.forEach((cell, index) => {
      const { x, z } = fromKey(cell);
      this.setStaticMatrix(bed, index, x * GRID, 0.17, z * GRID);
      this.staticDummy.position.set(x * GRID, 0.355, z * GRID);
      this.staticDummy.rotation.set(-Math.PI / 2, 0, 0);
      this.staticDummy.scale.set(1, 1, 1);
      this.staticDummy.updateMatrix();
      surface.setMatrixAt(index, this.staticDummy.matrix);
    });
    bed.receiveShadow = true;
    bed.userData.batch = 'terrain:water-bed';
    bed.userData.terrainType = 'water';
    surface.userData.batch = 'terrain:water-surface';
    surface.userData.terrainType = 'water';
    this.waterSurface = surface;
    this.groups.terrain.add(bed, surface);
  }

  drawParkTerrain() {
    const cells = [...this.sim.city.parks];
    if (!cells.length) return;
    const lawn = new THREE.InstancedMesh(
      new THREE.BoxGeometry(GRID * 0.94, 0.14, GRID * 0.94),
      new THREE.MeshStandardMaterial({ color: '#5f9f62', roughness: 0.92 }),
      cells.length
    );
    const treeCount = cells.length * 2;
    const trunks = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.34, 1.15, 0.34),
      new THREE.MeshStandardMaterial({ color: '#76543a', roughness: 1 }),
      treeCount
    );
    const crowns = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1.32, 1.18, 1.32),
      new THREE.MeshStandardMaterial({ color: '#2f7449', roughness: 0.88 }),
      treeCount
    );
    let treeIndex = 0;
    cells.forEach((cell, index) => {
      const { x, z } = fromKey(cell);
      this.setStaticMatrix(lawn, index, x * GRID, 0.07, z * GRID);
      const seed = this.terrainSeed(x, z);
      for (let tree = 0; tree < 2; tree += 1) {
        const angle = seed * 0.017 + tree * Math.PI;
        const radius = 0.62 + ((seed + tree * 13) % 17) / 25;
        const tx = x * GRID + Math.cos(angle) * radius;
        const tz = z * GRID + Math.sin(angle) * radius;
        const scale = 0.82 + ((seed + tree * 29) % 19) / 50;
        this.setStaticMatrix(trunks, treeIndex, tx, 0.64 * scale, tz, scale);
        this.setStaticMatrix(crowns, treeIndex, tx, 1.62 * scale, tz, scale);
        treeIndex += 1;
      }
    });
    lawn.receiveShadow = true;
    trunks.castShadow = true;
    crowns.castShadow = true;
    lawn.userData.batch = 'terrain:park-lawns';
    lawn.userData.terrainType = 'park';
    trunks.userData.batch = 'terrain:park-trunks';
    trunks.userData.terrainType = 'park';
    crowns.userData.batch = 'terrain:park-crowns';
    crowns.userData.terrainType = 'park';
    this.groups.terrain.add(lawn, trunks, crowns);
  }

  drawMountainTerrain() {
    const cells = [...this.sim.city.mountains];
    if (!cells.length) return;
    const foothills = new THREE.InstancedMesh(
      new THREE.BoxGeometry(3.72, 0.58, 3.72),
      new THREE.MeshStandardMaterial({ color: '#74766f', roughness: 0.98 }),
      cells.length
    );
    const middle = new THREE.InstancedMesh(
      new THREE.BoxGeometry(2.88, 1.25, 2.88),
      new THREE.MeshStandardMaterial({ color: '#8c8d85', roughness: 0.96, flatShading: true }),
      cells.length
    );
    const peaks = new THREE.InstancedMesh(
      new THREE.BoxGeometry(2.05, 1.55, 2.05),
      new THREE.MeshStandardMaterial({ color: '#9b9c94', roughness: 0.96, flatShading: true }),
      cells.length
    );
    const snow = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1.36, 0.48, 1.36),
      new THREE.MeshStandardMaterial({ color: '#d9dfdc', roughness: 0.82, flatShading: true }),
      cells.length
    );
    cells.forEach((cell, index) => {
      const { x, z } = fromKey(cell);
      const seed = this.terrainSeed(x, z);
      const scale = 0.76 + (seed % 31) / 70;
      const step = ((seed % 3) - 1) * 0.18;
      this.setStaticMatrix(foothills, index, x * GRID, 0.29, z * GRID, 1);
      this.setStaticMatrix(middle, index, x * GRID + step, 1.18 * scale, z * GRID - step, scale);
      this.setStaticMatrix(peaks, index, x * GRID - step, 2.48 * scale, z * GRID + step, scale);
      this.setStaticMatrix(snow, index, x * GRID - step, 3.48 * scale, z * GRID + step, scale);
    });
    foothills.castShadow = true;
    foothills.receiveShadow = true;
    middle.castShadow = true;
    middle.receiveShadow = true;
    peaks.castShadow = true;
    peaks.receiveShadow = true;
    snow.castShadow = true;
    foothills.userData.batch = 'terrain:mountain-foothills';
    foothills.userData.terrainType = 'mountain';
    middle.userData.batch = 'terrain:mountain-middle';
    middle.userData.terrainType = 'mountain';
    peaks.userData.batch = 'terrain:mountain-peaks';
    peaks.userData.terrainType = 'mountain';
    snow.userData.batch = 'terrain:mountain-snow';
    snow.userData.terrainType = 'mountain';
    this.groups.terrain.add(foothills, middle, peaks, snow);
  }

  terrainSeed(x, z) {
    return Math.abs((x * 73856093) ^ (z * 19349663) ^ this.sim.seed);
  }

  drawRoads() {
    const styles = {
      road: { color: '#5c6570', roughness: 0.68, width: 2.35 },
      bridge: { color: '#c1915f', roughness: 0.55, width: 2.45 },
      tunnel: { color: '#30363d', roughness: 0.74, width: 2.35 },
      arterial: { color: '#505b65', roughness: 0.62, width: 2.78 },
      motorway: { color: '#277c98', roughness: 0.5, width: 1.9 }
    };
    const roadBatches = new Map();
    const stripeEdges = [];
    const ownerEdges = [];
    const allEdges = this.sim.graph.serialize();
    for (const edge of allEdges) {
      const { a, b, type } = edge;
      if (type === 'motorway' || type === 'bridge') continue;
      const batchKey = type;
      if (!roadBatches.has(batchKey)) roadBatches.set(batchKey, []);
      roadBatches.get(batchKey).push(edge);
      if (type !== 'tunnel') stripeEdges.push(edge);
      if (edge.ownerId) ownerEdges.push(edge);
    }

    for (const [type, edges] of roadBatches) {
      const style = styles[type] ?? styles.road;
      const instances = new THREE.InstancedMesh(
        new THREE.BoxGeometry(GRID, 0.2, style.width),
        new THREE.MeshStandardMaterial({ color: style.color, roughness: style.roughness }),
        edges.length
      );
      edges.forEach(({ a, b }, index) => this.setRoadMatrix(instances, index, a, b, type));
      instances.castShadow = true;
      instances.receiveShadow = true;
      instances.userData.batch = `roads:${type}`;
      this.groups.roads.add(instances);
    }

    if (stripeEdges.length) {
      const instances = new THREE.InstancedMesh(
        new THREE.BoxGeometry(GRID * 0.5, 0.025, 0.12),
        new THREE.MeshBasicMaterial({ color: '#fff4bd' }),
        stripeEdges.length
      );
      stripeEdges.forEach(({ a, b, type }, index) => (
        this.setRoadMatrix(instances, index, a, b, type, 0, 0.12)
      ));
      instances.userData.batch = 'markings:roads';
      instances.userData.lodMax = 128;
      instances.userData.lodName = 'road-markings';
      this.groups.roads.add(instances);
    }

    if (ownerEdges.length) this.drawRoadOwnership(ownerEdges);

    const nodes = [...this.sim.graph.nodes.values()].filter((node) => this.nodeNeedsCap(node));
    if (nodes.length) {
      const caps = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(1.34, 1.34, 0.24, 32),
        new THREE.MeshStandardMaterial({ color: '#59636d', roughness: 0.64 }),
        nodes.length
      );
      nodes.forEach((node, index) => (
        this.setStaticMatrix(caps, index, node.x * GRID, this.nodeRoadElevation(node) + 0.03, node.z * GRID)
      ));
      caps.castShadow = true;
      caps.receiveShadow = true;
      caps.userData.batch = 'roads:nodes';
      this.groups.roads.add(caps);
    }
    this.drawInfrastructureDetails(allEdges);
    this.drawMotorways(allEdges.filter((edge) => edge.type === 'motorway'));
  }

  drawRoadOwnership(edges) {
    const byOwner = new Map();
    for (const edge of edges) {
      if (!byOwner.has(edge.ownerId)) byOwner.set(edge.ownerId, []);
      byOwner.get(edge.ownerId).push(edge);
    }
    for (const [ownerId, ownedEdges] of byOwner.entries()) {
      const color = this.ownerColor(ownerId);
      const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.82 });
      const left = new THREE.InstancedMesh(new THREE.BoxGeometry(GRID * 0.82, 0.035, 0.11), material, ownedEdges.length);
      const right = new THREE.InstancedMesh(new THREE.BoxGeometry(GRID * 0.82, 0.035, 0.11), material, ownedEdges.length);
      ownedEdges.forEach(({ a, b, type }, index) => {
        this.setRoadMatrix(left, index, a, b, type, -1.06, 0.18);
        this.setRoadMatrix(right, index, a, b, type, 1.06, 0.18);
      });
      left.userData.batch = `owner:${ownerId}:left`;
      right.userData.batch = `owner:${ownerId}:right`;
      this.groups.roads.add(left, right);
    }
  }

  ownerColor(ownerId) {
    return this.sim?.multiplayerPlayers?.get(ownerId)?.color
      ?? globalThis.arteryCity?.multiplayer?.playerColor?.(ownerId)
      ?? '#9aa7ad';
  }

  roadElevation(type) {
    if (type === 'bridge') return 0.92;
    if (type === 'motorway') return 0.46;
    if (type === 'arterial') return 0.34;
    if (type === 'tunnel') return 0.18;
    return 0.27;
  }

  bridgeEndpointElevation(point) {
    return this.sim.city.water.has(key(Math.round(point.x), Math.round(point.z)))
      ? this.roadElevation('bridge')
      : this.roadElevation('road');
  }

  roadEdgeProfile(a, b, type) {
    const yA = type === 'bridge' ? this.bridgeEndpointElevation(a) : this.roadElevation(type);
    const yB = type === 'bridge' ? this.bridgeEndpointElevation(b) : this.roadElevation(type);
    const rise = yB - yA;
    const horizontalLength = Math.max(0.001, Math.hypot(b.x - a.x, b.z - a.z) * GRID);
    return {
      yA,
      yB,
      centerY: (yA + yB) / 2,
      rise,
      slope: Math.atan2(rise, horizontalLength),
      lengthScale: Math.hypot(horizontalLength, rise) / GRID
    };
  }

  nodeRoadElevation(node) {
    if (this.sim.city.water.has(key(node.x, node.z))) return this.roadElevation('bridge');
    const types = this.sim.graph.neighbors(node.id).map((neighbor) => (
      this.sim.graph.special.get(this.sim.graph.edgeKey(node.id, neighbor))
    ));
    if (types.includes('arterial')) return this.roadElevation('arterial');
    if (types.includes('tunnel')) return this.roadElevation('tunnel');
    return this.roadElevation('road');
  }

  nodeNeedsCap(node) {
    const neighbors = this.sim.graph.neighbors(node.id).map((id) => this.sim.graph.node(id));
    if (neighbors.length !== 2) return true;
    const first = { x: neighbors[0].x - node.x, z: neighbors[0].z - node.z };
    const second = { x: neighbors[1].x - node.x, z: neighbors[1].z - node.z };
    const cross = first.x * second.z - first.z * second.x;
    const dot = first.x * second.x + first.z * second.z;
    return Math.abs(cross) > 0.001 || dot >= 0;
  }

  setRoadMatrix(instances, index, a, b, type, lateralOffset = 0, yOffset = 0) {
    const profile = this.roadEdgeProfile(a, b, type);
    const dx = (b.x - a.x) * GRID;
    const dz = (b.z - a.z) * GRID;
    const length = Math.hypot(dx, dz) || 1;
    const lateralX = -dz / length;
    const lateralZ = dx / length;
    this.staticDummy.position.set(
      ((a.x + b.x) * GRID) / 2 + lateralX * lateralOffset,
      profile.centerY + yOffset,
      ((a.z + b.z) * GRID) / 2 + lateralZ * lateralOffset
    );
    this.staticDummy.quaternion.setFromUnitVectors(
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(dx, profile.rise, dz).normalize()
    );
    this.staticDummy.scale.set(profile.lengthScale, 1, 1);
    this.staticDummy.updateMatrix();
    instances.setMatrixAt(index, this.staticDummy.matrix);
    instances.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  }

  drawInfrastructureDetails(edges) {
    const bridges = edges.filter((edge) => edge.type === 'bridge');
    if (bridges.length) {
      for (const { a, b } of bridges) {
        const curve = this.bridgeCurve(a, b);
        const deck = new THREE.Mesh(
          this.motorwayRibbonGeometry(curve, 2.72, 0.24, 18),
          new THREE.MeshStandardMaterial({ color: '#b8844b', roughness: 0.52, metalness: 0.04 })
        );
        deck.castShadow = true;
        deck.receiveShadow = true;
        deck.userData.mapObject = 'bridge';
        this.groups.roads.add(deck);

        const marking = new THREE.Mesh(
          new THREE.TubeGeometry(this.offsetMotorwayCurve(curve, 0, 0.17), 18, 0.045, 5, false),
          new THREE.MeshBasicMaterial({ color: '#fff4bd' })
        );
        marking.userData.mapObject = 'bridge';
        this.groups.roads.add(marking);

        for (const side of [-1.32, 1.32]) {
          const rail = new THREE.Mesh(
            new THREE.TubeGeometry(this.offsetMotorwayCurve(curve, side, 0.3), 18, 0.06, 5, false),
            new THREE.MeshStandardMaterial({ color: '#d9d3c8', roughness: 0.72 })
          );
          rail.castShadow = true;
          rail.userData.mapObject = 'bridge';
          this.groups.roads.add(rail);
        }
      }

      const piers = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.16, 0.22, 0.64, 8),
        new THREE.MeshStandardMaterial({ color: '#6c6257', roughness: 0.88 }),
        bridges.length * 2
      );
      let pierIndex = 0;
      for (const { a, b } of bridges) {
        const centerX = ((a.x + b.x) * GRID) / 2;
        const centerZ = ((a.z + b.z) * GRID) / 2;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const length = Math.hypot(dx, dz) || 1;
        for (const offset of [-0.74, 0.74]) {
          this.setStaticMatrix(
            piers,
            pierIndex,
            centerX - (dz / length) * offset,
            0.38,
            centerZ + (dx / length) * offset
          );
          pierIndex += 1;
        }
      }
      piers.castShadow = true;
      piers.userData.batch = 'infrastructure:bridge-piers';
      piers.userData.mapObject = 'bridge';
      this.groups.roads.add(piers);
    }

    const tunnels = edges.filter((edge) => edge.type === 'tunnel');
    for (const { a, b } of tunnels) {
      const portal = new THREE.Mesh(
        new THREE.TorusGeometry(1.42, 0.18, 8, 18, Math.PI),
        new THREE.MeshStandardMaterial({ color: '#242a2e', roughness: 0.94 })
      );
      portal.position.set(((a.x + b.x) * GRID) / 2, 0.46, ((a.z + b.z) * GRID) / 2);
      portal.rotation.set(0, -Math.atan2(b.z - a.z, b.x - a.x) + Math.PI / 2, 0);
      portal.castShadow = true;
      portal.userData.mapObject = 'tunnel';
      this.groups.roads.add(portal);
    }
  }

  motorwayConnectionNode(endpoint, opposite) {
    const endpointId = key(endpoint.x, endpoint.z);
    const oppositeId = key(opposite.x, opposite.z);
    const outwardX = endpoint.x - opposite.x;
    const outwardZ = endpoint.z - opposite.z;
    const outwardLength = Math.hypot(outwardX, outwardZ) || 1;
    return this.sim.graph.neighbors(endpointId)
      .filter((neighborId) => neighborId !== oppositeId)
      .map((neighborId) => {
        const node = this.sim.graph.node(neighborId);
        const edgeType = this.sim.graph.special.get(
          this.sim.graph.edgeKey(endpointId, neighborId)
        );
        const dx = node.x - endpoint.x;
        const dz = node.z - endpoint.z;
        const length = Math.hypot(dx, dz) || 1;
        return {
          node,
          edgeType,
          alignment: (dx * outwardX + dz * outwardZ) / (length * outwardLength)
        };
      })
      .filter((candidate) => candidate.edgeType !== 'motorway')
      .sort((a, b) => b.alignment - a.alignment)[0]?.node ?? null;
  }

  motorwayCurve(a, b, entryNode = null, exitNode = null) {
    const start = new THREE.Vector3(a.x * GRID, this.roadElevation('road'), a.z * GRID);
    const end = new THREE.Vector3(b.x * GRID, this.roadElevation('road'), b.z * GRID);
    const span = start.distanceTo(end);
    const height = Math.max(2.4, Math.min(4.2, span * 0.16));
    const spanDirection = end.clone().sub(start).setY(0).normalize();
    const startConnection = entryNode ?? this.motorwayConnectionNode(a, b);
    const endConnection = exitNode ?? this.motorwayConnectionNode(b, a);
    const entryDirection = startConnection
      ? new THREE.Vector3(a.x - startConnection.x, 0, a.z - startConnection.z).normalize()
      : spanDirection.clone();
    const exitDirection = endConnection
      ? new THREE.Vector3(endConnection.x - b.x, 0, endConnection.z - b.z).normalize()
      : spanDirection.clone();
    const handle = Math.min(span * 0.18, GRID * 1.2);
    const firstControl = start.clone()
      .add(entryDirection.multiplyScalar(handle))
      .setY(height);
    const secondControl = end.clone()
      .sub(exitDirection.multiplyScalar(handle))
      .setY(height);
    return new THREE.CubicBezierCurve3(start, firstControl, secondControl, end);
  }

  bridgeCurve(a, b) {
    const startY = this.bridgeEndpointElevation(a);
    const endY = this.bridgeEndpointElevation(b);
    const start = new THREE.Vector3(a.x * GRID, startY, a.z * GRID);
    const end = new THREE.Vector3(b.x * GRID, endY, b.z * GRID);
    const firstControl = start.clone().lerp(end, 1 / 3).setY(startY);
    const secondControl = start.clone().lerp(end, 2 / 3).setY(endY);
    return new THREE.CubicBezierCurve3(start, firstControl, secondControl, end);
  }

  motorwayRibbonGeometry(curve, width = 2.7, thickness = 0.2, segments = 40) {
    const positions = [];
    const indices = [];
    for (let index = 0; index <= segments; index += 1) {
      const t = index / segments;
      const point = curve.getPoint(t);
      const tangent = curve.getTangent(t);
      const perpendicular = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize().multiplyScalar(width / 2);
      const left = point.clone().add(perpendicular);
      const right = point.clone().sub(perpendicular);
      positions.push(
        left.x, left.y + thickness / 2, left.z,
        right.x, right.y + thickness / 2, right.z,
        left.x, left.y - thickness / 2, left.z,
        right.x, right.y - thickness / 2, right.z
      );
      if (index === segments) continue;
      const base = index * 4;
      const next = base + 4;
      indices.push(
        base, next, base + 1, base + 1, next, next + 1,
        base + 2, base + 3, next + 2, base + 3, next + 3, next + 2,
        base, base + 2, next, base + 2, next + 2, next,
        base + 1, next + 1, base + 3, base + 3, next + 1, next + 3
      );
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }

  offsetMotorwayCurve(curve, side, yOffset = 0.28) {
    const points = [];
    for (let index = 0; index <= 32; index += 1) {
      const t = index / 32;
      const point = curve.getPoint(t);
      const tangent = curve.getTangent(t);
      const perpendicular = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize().multiplyScalar(side);
      points.push(point.add(perpendicular).add(new THREE.Vector3(0, yOffset, 0)));
    }
    return new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.5);
  }

  drawMotorways(motorways) {
    for (const { a, b } of motorways) {
      const curve = this.motorwayCurve(a, b);
      const deck = new THREE.Mesh(
        this.motorwayRibbonGeometry(curve, 2.7),
        new THREE.MeshStandardMaterial({ color: '#454d52', roughness: 0.78, metalness: 0.02 })
      );
      deck.castShadow = true;
      deck.receiveShadow = true;
      deck.userData.mapObject = 'motorway';
      this.groups.roads.add(deck);

      const marking = new THREE.Mesh(
        new THREE.TubeGeometry(this.offsetMotorwayCurve(curve, 0, 0.13), 40, 0.045, 5, false),
        new THREE.MeshBasicMaterial({ color: '#fff4bd' })
      );
      marking.userData.mapObject = 'motorway';
      this.groups.roads.add(marking);

      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(
          new THREE.TubeGeometry(this.offsetMotorwayCurve(curve, side * 1.34), 40, 0.07, 6, false),
          new THREE.MeshStandardMaterial({ color: '#dce6e8', roughness: 0.62 })
        );
        rail.castShadow = true;
        rail.userData.mapObject = 'motorway';
        this.groups.roads.add(rail);
      }

      for (const endpoint of [a, b]) {
        const handle = new THREE.Group();
        const apron = new THREE.Mesh(
          new THREE.CylinderGeometry(1.34, 1.34, 0.12, 28),
          new THREE.MeshStandardMaterial({ color: '#3f474c', roughness: 0.82 })
        );
        apron.position.y = this.roadElevation('road') + 0.12;
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(1.18, 0.09, 6, 28),
          new THREE.MeshStandardMaterial({
            color: '#e8b94f',
            emissive: '#6a4711',
            emissiveIntensity: 0.2,
            roughness: 0.55
          })
        );
        ring.rotateX(Math.PI / 2);
        ring.position.y = this.roadElevation('road') + 0.23;
        handle.position.set(endpoint.x * GRID, 0, endpoint.z * GRID);
        handle.userData.mapObject = 'motorway-handle';
        handle.userData.overbridgeEndpoint = { ...endpoint };
        handle.add(apron, ring);
        this.groups.roads.add(handle);
      }

      const piers = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.2, 0.28, 1, 8),
        new THREE.MeshStandardMaterial({ color: '#657078', roughness: 0.86 }),
        2
      );
      [0.36, 0.64].forEach((t, index) => {
        const point = curve.getPoint(t);
        const height = Math.max(0.4, point.y - 0.1);
        this.staticDummy.position.set(point.x, height / 2, point.z);
        this.staticDummy.rotation.set(0, 0, 0);
        this.staticDummy.scale.set(1, height, 1);
        this.staticDummy.updateMatrix();
        piers.setMatrixAt(index, this.staticDummy.matrix);
      });
      piers.castShadow = true;
      piers.userData.mapObject = 'motorway';
      this.groups.roads.add(piers);
    }
  }

  setStaticMatrix(instances, index, x, y, z, scale = 1, rotationY = 0) {
    this.staticDummy.position.set(x, y, z);
    this.staticDummy.rotation.set(0, rotationY, 0);
    this.staticDummy.scale.set(scale, scale, scale);
    this.staticDummy.updateMatrix();
    instances.setMatrixAt(index, this.staticDummy.matrix);
    instances.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  }

  staticBatchStats() {
    return {
      terrainObjects: this.groups.terrain.children.length,
      roadObjects: this.groups.roads.children.length,
      terrainInstances: this.groups.terrain.children.reduce((sum, item) => sum + (item.count ?? 0), 0),
      roadInstances: this.groups.roads.children.reduce((sum, item) => sum + (item.count ?? 0), 0),
      allRoadBatchesInstanced: this.groups.roads.children.every((item) => item.isInstancedMesh === true)
    };
  }

  updateLOD() {
    this.scene.traverse((item) => {
      if (!item.userData.lodMax) return;
      item.visible = this.viewSize <= item.userData.lodMax;
    });
  }

  lodStats() {
    const details = [];
    this.scene.traverse((item) => {
      if (!item.userData.lodName) return;
      details.push({
        name: item.userData.lodName,
        visible: item.visible,
        max: item.userData.lodMax
      });
    });
    return details;
  }

  scene3DStats() {
    const terrain = {};
    this.groups.terrain.traverse((item) => {
      const type = item.userData.terrainType;
      if (type) terrain[type] = (terrain[type] ?? 0) + (item.count ?? 1);
    });
    return {
      perspectiveCamera: this.camera.isPerspectiveCamera === true,
      cameraPitch: this.cameraPitch,
      cameraYaw: this.cameraYaw,
      cameraHeight: this.camera.position.y,
      shadows: this.renderer.shadowMap.enabled,
      waterSurface: Boolean(this.waterSurface),
      terrain,
      mapObjects: {
        buildings: this.groups.buildings.children.length,
        roads: this.groups.roads.children.length,
        addons: this.groups.addons.children.length,
        vehicleBatches: this.groups.vehicles.children.length
      }
    };
  }

  animateEnvironment() {
    if (!this.waterSurface) return;
    const wave = Math.sin(performance.now() * 0.0018);
    this.waterSurface.material.opacity = 0.91 + wave * 0.035;
    this.waterSurface.material.roughness = 0.08 + (wave + 1) * 0.025;
  }

  drawAddons() {
    for (const [node, type] of this.sim.roadAddons.entries()) {
      const { x, z } = fromKey(node);
      const group = new THREE.Group();
      group.position.set(x * GRID, type === 'roundabout' ? 0.43 : 0.62, z * GRID);
      const ownerId = this.sim.addonOwners?.get(node);
      if (ownerId) {
        const ownerHalo = new THREE.Mesh(
          new THREE.TorusGeometry(type === 'roundabout' ? 1.88 : 1.02, 0.055, 5, 32),
          new THREE.MeshBasicMaterial({ color: this.ownerColor(ownerId), transparent: true, opacity: 0.92 })
        );
        ownerHalo.rotateX(Math.PI / 2);
        ownerHalo.position.y = type === 'roundabout' ? 0.14 : 0.04;
        ownerHalo.userData.ownerId = ownerId;
        group.add(ownerHalo);
      }
      if (type === 'roundabout') {
        const roadRing = new THREE.Mesh(
          new THREE.RingGeometry(0.72, 1.62, 32),
          new THREE.MeshStandardMaterial({ color: '#4f5964', roughness: 0.68, side: THREE.DoubleSide })
        );
        roadRing.rotateX(-Math.PI / 2);
        roadRing.receiveShadow = true;
        const island = new THREE.Mesh(
          new THREE.CylinderGeometry(0.62, 0.68, 0.3, 16),
          new THREE.MeshStandardMaterial({ color: '#68a56a', roughness: 0.88 })
        );
        island.position.y = 0.13;
        island.castShadow = true;
        const outerCurb = new THREE.Mesh(
          new THREE.TorusGeometry(1.62, 0.09, 5, 32),
          new THREE.MeshStandardMaterial({ color: '#c9c9c1', roughness: 0.8 })
        );
        outerCurb.rotateX(Math.PI / 2);
        outerCurb.position.y = 0.08;
        const innerCurb = new THREE.Mesh(
          new THREE.TorusGeometry(0.7, 0.09, 5, 28),
          new THREE.MeshStandardMaterial({ color: '#ded8c8', roughness: 0.76 })
        );
        innerCurb.rotateX(Math.PI / 2);
        innerCurb.position.y = 0.08;
        const laneMarking = new THREE.Mesh(
          new THREE.TorusGeometry(1.16, 0.045, 4, 32),
          new THREE.MeshBasicMaterial({ color: '#fff4bd' })
        );
        laneMarking.rotateX(Math.PI / 2);
        laneMarking.position.y = 0.1;
        group.add(roadRing, island, outerCurb, innerCurb, laneMarking);
      } else {
        const phase = this.sim.trafficLightPhase({ x, z });
        const verticalGreen = phase === 'vertical';
        const horizontalGreen = phase === 'horizontal';
        const housingMaterial = new THREE.MeshStandardMaterial({ color: '#1b2229', roughness: 0.5 });
        const signals = [
          { px: -0.82, pz: 0, green: horizontalGreen, direction: 'horizontal' },
          { px: 0.82, pz: 0, green: horizontalGreen, direction: 'horizontal' },
          { px: 0, pz: -0.82, green: verticalGreen, direction: 'vertical' },
          { px: 0, pz: 0.82, green: verticalGreen, direction: 'vertical' }
        ];
        for (const signalData of signals) {
          const housing = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26, 0.34), housingMaterial);
          housing.position.set(signalData.px, 0.34, signalData.pz);
          const lamp = new THREE.Mesh(
            new THREE.BoxGeometry(0.18, 0.18, 0.18),
            new THREE.MeshBasicMaterial({ color: signalData.green ? '#4bd47b' : '#e64b57' })
          );
          lamp.position.set(signalData.px, 0.48, signalData.pz);
          group.add(housing, lamp);
          this.signalLamps.push({
            lamp,
            direction: signalData.direction,
            point: { x, z }
          });
        }
      }
      this.groups.addons.add(group);
    }
  }

  updateAddonSignals() {
    for (const signal of this.signalLamps) {
      const green = this.sim.trafficLightPhase(signal.point) === signal.direction;
      signal.lamp.material.color.set(green ? '#4bd47b' : '#e64b57');
    }
  }

  drawBuildings() {
    for (const building of this.sim.city.buildings) {
      const color = COLORS[building.color];
      const height = building.kind === 'house' ? 1.3 + building.level * 0.28 : 2.1 + building.level * 0.5;
      const group = new THREE.Group();
      if (building.kind === 'destination') this.addDestinationParking(group, building);
      const halo = new THREE.Mesh(
        new THREE.BoxGeometry(
          building.kind === 'house' ? 3.75 : 4.85,
          0.08,
          building.kind === 'house' ? 3.75 : 4.85
        ),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: building.kind === 'house' ? 0.32 : 0.5 })
      );
      halo.position.y = 0.08;
      group.add(halo);
      const mesh = building.kind === 'house'
        ? this.addDepotWarehouse(group, building, color, height)
        : this.addDestinationWarehouse(group, building, color, height);

      const pos = gridToWorld(building, 0);
      group.position.set(pos.x, pos.y, pos.z);
      group.userData.buildingId = building.id;
      mesh.userData.buildingId = building.id;
      this.groups.buildings.add(group);
    }
  }

  addDepotWarehouse(group, building, color, height) {
    const colorMaterial = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.06,
      roughness: 0.66
    });
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(2.62, height, 2.28),
      colorMaterial
    );
    wall.position.y = height / 2 + 0.18;
    wall.castShadow = true;
    wall.receiveShadow = true;
    wall.userData.warehouseModel = 'source-depot';
    const sideBand = new THREE.Mesh(
      new THREE.BoxGeometry(2.78, 0.28, 2.42),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.08, roughness: 0.5 })
    );
    sideBand.position.y = Math.max(0.78, height * 0.58);
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(3.05, 0.18, 2.72),
      new THREE.MeshStandardMaterial({ color: '#aeb3ad', roughness: 0.9 })
    );
    slab.position.y = 0.14;
    const roof = this.createSawtoothRoof(2.88, 2.52, height + 0.32, color, 2);
    const loadingDoor = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.86, 0.12),
      new THREE.MeshStandardMaterial({ color: '#3f484e', roughness: 0.62, metalness: 0.08 })
    );
    loadingDoor.position.set(0, 0.72, 1.2);
    const driveway = new THREE.Mesh(
      new THREE.BoxGeometry(1.08, 0.08, 1.65),
      new THREE.MeshStandardMaterial({ color: '#6e777b', roughness: 0.92 })
    );
    driveway.position.set(0, 0.12, 1.86);
    const sourcePad = new THREE.Mesh(
      new THREE.CylinderGeometry(0.72, 0.72, 0.12, 24),
      new THREE.MeshStandardMaterial({
        color: '#f4f1e8',
        emissive: '#4f5960',
        emissiveIntensity: 0.12,
        roughness: 0.62
      })
    );
    sourcePad.position.set(0, height + 1.0, 0);
    sourcePad.userData.sourceBackdrop = true;
    const hoverMarker = new THREE.Mesh(
      new THREE.CylinderGeometry(0.52, 0.62, 0.16, 20),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.22, roughness: 0.36 })
    );
    hoverMarker.position.set(0, height + 1.18, 0);
    hoverMarker.userData.sourceMarker = true;
    group.add(slab, wall, sideBand, roof, loadingDoor, driveway, sourcePad, hoverMarker);
    return wall;
  }

  addDestinationWarehouse(group, building, color, height) {
    const colorMaterial = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.08,
      roughness: 0.62
    });
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(3.28, height, 3.0),
      colorMaterial
    );
    body.position.y = height / 2 + 0.18;
    body.castShadow = true;
    body.receiveShadow = true;
    body.userData.warehouseModel = 'destination-warehouse';
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(3.68, 0.24, 3.42),
      new THREE.MeshStandardMaterial({ color: '#8e9694', roughness: 0.9 })
    );
    plinth.position.y = 0.16;
    const roof = this.createSawtoothRoof(3.62, 3.28, height + 0.38, color, 3);
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(1.24, 0.54, 0.14),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.18, roughness: 0.36 })
    );
    sign.position.set(0, height + 0.18, 1.57);
    sign.userData.destinationFixedOrientation = true;
    const dockMaterial = new THREE.MeshStandardMaterial({ color: '#354047', roughness: 0.64, metalness: 0.08 });
    for (const x of [-0.88, 0.88]) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.78, 1.08, 0.12), dockMaterial);
      door.position.set(x, 0.82, 1.56);
      group.add(door);
    }
    const ventMaterial = new THREE.MeshStandardMaterial({ color: '#667176', roughness: 0.68, metalness: 0.12 });
    for (const x of [-1.05, 0, 1.05]) {
      const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.42, 12), ventMaterial);
      vent.position.set(x, height + 1.04, -0.32);
      vent.castShadow = true;
      group.add(vent);
    }
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(3.38, 0.34, 0.1),
      new THREE.MeshStandardMaterial({
        color: '#bde7ef',
        emissive: '#2b6470',
        emissiveIntensity: 0.18,
        roughness: 0.22
      })
    );
    glass.position.set(0, Math.max(1.05, height * 0.46), -1.52);
    const mapPin = this.createRooftopMapPin(color);
    mapPin.position.set(0, height + 1.35, 0);
    group.add(plinth, body, roof, sign, glass, mapPin);
    group.userData.fixedDestinationRotation = true;
    return body;
  }

  createRooftopMapPin(color) {
    const group = new THREE.Group();
    group.userData.mapPin = true;
    const stem = new THREE.Mesh(
      new THREE.ConeGeometry(0.34, 0.82, 24),
      new THREE.MeshStandardMaterial({
        color: '#fff7e6',
        emissive: color,
        emissiveIntensity: 0.2,
        roughness: 0.34
      })
    );
    stem.rotation.x = Math.PI;
    stem.position.y = 0.06;
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.36, 24, 12),
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        emissive: color,
        emissiveIntensity: 0.25,
        roughness: 0.28
      })
    );
    head.position.y = 0.46;
    const center = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 16, 8),
      new THREE.MeshBasicMaterial({ color })
    );
    center.position.y = 0.52;
    group.add(stem, head, center);
    return group;
  }

  createSawtoothRoof(width, depth, y, color, teeth = 2) {
    const group = new THREE.Group();
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.68, metalness: 0.03 });
    const segment = width / teeth;
    for (let index = 0; index < teeth; index += 1) {
      const roof = new THREE.Mesh(new THREE.BoxGeometry(segment * 0.92, 0.26, depth), material);
      roof.position.set(-width / 2 + segment * (index + 0.5), y, 0);
      roof.rotation.z = index % 2 === 0 ? 0.16 : -0.16;
      roof.castShadow = true;
      group.add(roof);
    }
    return group;
  }

  destinationParkingLayout(building) {
    const occupied = new Set(this.sim.city.buildings.map((item) => key(item.x, item.z)));
    const candidates = [
      { x: 1, z: 0 },
      { x: 0, z: 1 },
      { x: -1, z: 0 },
      { x: 0, z: -1 }
    ];
    const direction = candidates
      .map((candidate) => {
        const x = building.x + candidate.x;
        const z = building.z + candidate.z;
        const id = key(x, z);
        let score = 0;
        if (x < this.sim.city.min || x > this.sim.city.max || z < this.sim.city.min || z > this.sim.city.max) score += 100;
        if (occupied.has(id)) score += 50;
        if (this.sim.city.water.has(id) || this.sim.city.mountains.has(id)) score += 40;
        if (this.sim.graph.hasNode(x, z)) score += 8;
        return { ...candidate, score };
      })
      .sort((a, b) => a.score - b.score)[0];
    return {
      direction: { x: direction.x, z: direction.z },
      perpendicular: { x: direction.z, z: -direction.x }
    };
  }

  addDestinationParking(group, building) {
    const { direction, perpendicular } = this.destinationParkingLayout(building);
    const angle = Math.atan2(direction.x, direction.z);
    const lot = new THREE.Mesh(
      new THREE.BoxGeometry(5.1, 0.12, 5.2),
      new THREE.MeshStandardMaterial({ color: '#555d61', roughness: 0.96 })
    );
    lot.position.set(direction.x * 3.45, 0.14, direction.z * 3.45);
    lot.rotation.y = angle;
    lot.receiveShadow = true;
    lot.userData.parkingLot = true;
    lot.userData.destinationId = building.id;
    group.add(lot);

    const lineMaterial = new THREE.MeshBasicMaterial({ color: '#e8e4d8' });
    for (const lateral of [-1.7, -0.56, 0.56, 1.7]) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.025, 4.0), lineMaterial);
      stripe.position.set(
        direction.x * 3.58 + perpendicular.x * lateral,
        0.215,
        direction.z * 3.58 + perpendicular.z * lateral
      );
      stripe.rotation.y = angle;
      stripe.userData.parkingBayLine = true;
      group.add(stripe);
    }

    const entrance = new THREE.Mesh(
      new THREE.BoxGeometry(1.45, 0.13, 1.7),
      new THREE.MeshStandardMaterial({ color: '#626a6d', roughness: 0.94 })
    );
    entrance.position.set(direction.x * 1.82, 0.145, direction.z * 1.82);
    entrance.rotation.y = angle;
    entrance.userData.parkingEntrance = true;
    group.add(entrance);
  }

  updateDestinationWarnings() {
    const warnings = this.sim.destinationWarnings();
    const signature = JSON.stringify(warnings.map((warning) => [
      warning.id,
      Math.ceil(warning.remaining),
      warning.demand,
      Math.round(warning.progress * 60),
      warning.failed,
      warning.severity,
      warning.recovering
    ]));
    if (signature === this.warningSignature) return;
    this.warningSignature = signature;
    this.clear(this.groups.warnings);
    for (const warning of warnings) {
      const color = warning.recovering
        ? '#62c58b'
        : warning.failed || warning.severity === 'critical' ? '#e34f5f' : '#e9b949';
      const group = new THREE.Group();
      const demandMarker = this.createDemandMarker(
        warning.demand,
        warning.progress,
        color,
        warning.failed
      );
      demandMarker.position.y = 4.8;
      demandMarker.userData.warningRing = true;
      group.add(demandMarker);
      group.position.set(warning.x * GRID, 0, warning.z * GRID);
      this.groups.warnings.add(group);
    }
  }

  animateDestinationWarnings() {
    const pulse = 1 + Math.sin(performance.now() * 0.006) * 0.04;
    for (const group of this.groups.warnings.children) {
      const ring = group.children.find((child) => child.userData.warningRing);
      if (!ring) continue;
      ring.scale.set(4.6 * pulse, 4.6 * pulse, 1);
      ring.material.opacity = 0.88 + Math.sin(performance.now() * 0.006) * 0.1;
    }
  }

  createDemandMarker(demand, progress, color, failed = false) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const center = 128;
    const radius = 100;
    ctx.lineCap = 'round';
    ctx.lineWidth = 14;
    ctx.strokeStyle = 'rgba(22, 29, 35, 0.42)';
    ctx.beginPath();
    ctx.arc(center, center, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.arc(
      center,
      center,
      radius,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * Math.max(0, Math.min(1, progress))
    );
    ctx.stroke();

    const pins = Math.max(1, Math.min(8, Math.ceil(demand)));
    const columns = Math.min(4, pins);
    const rows = Math.ceil(pins / columns);
    const spacing = 38;
    for (let index = 0; index < pins; index += 1) {
      const row = Math.floor(index / columns);
      const countInRow = Math.min(columns, pins - row * columns);
      const column = index % columns;
      const x = center + (column - (countInRow - 1) / 2) * spacing;
      const y = center + (row - (rows - 1) / 2) * spacing;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x, y - 5, 11, Math.PI, 0);
      ctx.lineTo(x, y + 15);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y - 5, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    if (failed) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.moveTo(76, 76);
      ctx.lineTo(180, 180);
      ctx.moveTo(180, 76);
      ctx.lineTo(76, 180);
      ctx.stroke();
      ctx.strokeStyle = '#d93649';
      ctx.lineWidth = 8;
      ctx.stroke();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false
    }));
    sprite.scale.set(4.6, 4.6, 1);
    sprite.userData.demandMarker = true;
    sprite.userData.failed = failed;
    return sprite;
  }

  drawVehicles() {
    const carsByColor = new Map();
    for (const car of this.sim.vehicles) {
      if (!carsByColor.has(car.color)) carsByColor.set(car.color, []);
      carsByColor.get(car.color).push(car);
    }

    for (const color of Object.keys(COLORS)) {
      const cars = carsByColor.get(color) ?? [];
      const instances = this.ensureVehicleInstances(color, cars.length);
      instances.body.count = cars.length;
      instances.cabin.count = cars.length;
      instances.glow.count = cars.length;
      instances.nose.count = cars.length;
      instances.wheels.count = cars.length * 4;
      for (let index = 0; index < cars.length; index += 1) {
        const car = cars[index];
        const pose = this.vehiclePose(car);
        const angle = Math.atan2(pose.dx, pose.dz);
        const pitch = Math.atan2(pose.dy ?? 0, Math.max(0.001, Math.hypot(pose.dx, pose.dz) * GRID));
        const forwardX = Math.sin(angle);
        const forwardZ = Math.cos(angle);
        const rightX = Math.cos(angle);
        const rightZ = -Math.sin(angle);
        this.vehicleDummy.position.set(pose.x * GRID, pose.y, pose.z * GRID);
        this.vehicleDummy.rotation.set(-pitch, angle, 0);
        this.vehicleDummy.updateMatrix();
        instances.body.setMatrixAt(index, this.vehicleDummy.matrix);

        this.vehicleCabinDummy.position.set(
          pose.x * GRID - Math.sin(angle) * 0.12,
          pose.y + 0.27,
          pose.z * GRID - Math.cos(angle) * 0.12
        );
        this.vehicleCabinDummy.rotation.set(-pitch, angle, 0);
        this.vehicleCabinDummy.updateMatrix();
        instances.cabin.setMatrixAt(index, this.vehicleCabinDummy.matrix);

        this.vehicleGlowDummy.position.set(pose.x * GRID, pose.y - 0.17, pose.z * GRID);
        this.vehicleGlowDummy.rotation.set(Math.PI / 2 - pitch, angle, 0);
        this.vehicleGlowDummy.updateMatrix();
        instances.glow.setMatrixAt(index, this.vehicleGlowDummy.matrix);

        this.vehicleNoseDummy.position.set(
          pose.x * GRID + Math.sin(angle) * 0.02,
          pose.y + 0.08,
          pose.z * GRID + Math.cos(angle) * 0.58
        );
        this.vehicleNoseDummy.rotation.set(Math.PI / 2 - pitch, angle + Math.PI / 4, 0);
        this.vehicleNoseDummy.updateMatrix();
        instances.nose.setMatrixAt(index, this.vehicleNoseDummy.matrix);

        const wheelOffsets = this.vehicleWheelOffsets();
        for (let wheelIndex = 0; wheelIndex < wheelOffsets.length; wheelIndex += 1) {
          const offset = wheelOffsets[wheelIndex];
          const matrixIndex = index * 4 + wheelIndex;
          this.vehicleWheelDummy.position.set(
            pose.x * GRID + rightX * offset.x + forwardX * offset.z,
            pose.y - 0.12,
            pose.z * GRID + rightZ * offset.x + forwardZ * offset.z
          );
          this.vehicleWheelDummy.rotation.set(Math.PI / 2 - pitch, angle + Math.PI / 2, 0);
          this.vehicleWheelDummy.updateMatrix();
          instances.wheels.setMatrixAt(matrixIndex, this.vehicleWheelDummy.matrix);
        }
      }
      if (cars.length > 0) {
        instances.body.instanceMatrix.needsUpdate = true;
        instances.cabin.instanceMatrix.needsUpdate = true;
        instances.glow.instanceMatrix.needsUpdate = true;
        instances.nose.instanceMatrix.needsUpdate = true;
        instances.wheels.instanceMatrix.needsUpdate = true;
      }
    }
  }

  ensureVehicleInstances(color, required) {
    const existing = this.vehicleInstances.get(color);
    if (existing && existing.capacity >= required && existing.wheelCapacity >= required * 4) return existing;
    const capacity = Math.max(64, 2 ** Math.ceil(Math.log2(Math.max(1, required))));
    const wheelCapacity = capacity * 4;
    if (existing) {
      this.groups.vehicles.remove(existing.body, existing.cabin, existing.glow, existing.nose, existing.wheels);
      existing.material.dispose();
    }
    const material = new THREE.MeshStandardMaterial({
      color: COLORS[color],
      emissive: COLORS[color],
      emissiveIntensity: 0.08,
      roughness: 0.34,
      metalness: 0.18
    });
    const body = new THREE.InstancedMesh(this.vehicleBodyGeometry, material, capacity);
    const cabin = new THREE.InstancedMesh(this.vehicleCabinGeometry, this.vehicleCabinMaterial, capacity);
    const glow = new THREE.InstancedMesh(this.vehicleGlowGeometry, this.vehicleGlowMaterial, capacity);
    const nose = new THREE.InstancedMesh(this.vehicleNoseGeometry, material, capacity);
    const wheels = new THREE.InstancedMesh(this.vehicleWheelGeometry, this.vehicleWheelMaterial, wheelCapacity);
    body.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    cabin.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    glow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    nose.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    wheels.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    body.frustumCulled = false;
    cabin.frustumCulled = false;
    glow.frustumCulled = false;
    nose.frustumCulled = false;
    wheels.frustumCulled = false;
    body.castShadow = true;
    body.receiveShadow = true;
    cabin.castShadow = true;
    nose.castShadow = true;
    wheels.castShadow = true;
    body.count = 0;
    cabin.count = 0;
    glow.count = 0;
    nose.count = 0;
    wheels.count = 0;
    this.groups.vehicles.add(glow, wheels, body, cabin, nose);
    const instances = { body, cabin, glow, nose, wheels, material, capacity, wheelCapacity };
    this.vehicleInstances.set(color, instances);
    return instances;
  }

  vehicleWheelOffsets() {
    return [
      { x: -0.68, z: 0.64 },
      { x: 0.68, z: 0.64 },
      { x: -0.68, z: -0.68 },
      { x: 0.68, z: -0.68 }
    ];
  }

  drawVehiclesLegacy() {
    this.clear(this.groups.vehicles);
    for (const car of this.sim.vehicles) {
      const pose = this.vehiclePose(car);
      const group = this.createCar(COLORS[car.color]);
      group.position.set(pose.x * GRID, pose.y, pose.z * GRID);
      group.rotation.y = Math.atan2(pose.dx, pose.dz);
      this.groups.vehicles.add(group);
    }
  }

  vehiclePose(car) {
    if (car.state === 'arrived') {
      const destination = this.sim.city.buildings.find((building) => building.id === car.destinationId);
      if (destination) return this.parkingTransitionPose(car, destination);
    }
    return this.roadVehiclePose(car);
  }

  roadVehiclePose(car) {
    const index = car.pathIndex;
    const previous = car.path[index - 1];
    const current = car.path[index];
    const next = car.path[index + 1] ?? current;
    const nextNext = car.path[index + 2];
    const currentAddon = this.sim.roadAddons.get(key(current.x, current.z));
    const nextAddon = this.sim.roadAddons.get(key(next.x, next.z));

    if (nextAddon === 'roundabout' && nextNext) {
      return { ...this.roundaboutPose(current, next, nextNext, car.progress * 0.5), y: 0.62, dy: 0 };
    }
    if (currentAddon === 'roundabout' && previous) {
      return { ...this.roundaboutPose(previous, current, next, 0.5 + car.progress * 0.5), y: 0.62, dy: 0 };
    }

    const t = Math.max(0, Math.min(1, car.progress));
    const edgeType = this.sim.graph.special.get(
      this.sim.graph.edgeKey(key(current.x, current.z), key(next.x, next.z))
    );
    const previousEdgeType = previous
      ? this.sim.graph.special.get(
        this.sim.graph.edgeKey(key(previous.x, previous.z), key(current.x, current.z))
      )
      : null;
    const followingEdgeType = nextNext
      ? this.sim.graph.special.get(
        this.sim.graph.edgeKey(key(next.x, next.z), key(nextNext.x, nextNext.z))
      )
      : null;
    const segmentDirection = { x: next.x - current.x, z: next.z - current.z };
    const m0 = previous && previousEdgeType !== 'motorway'
      ? { x: (next.x - previous.x) * 0.34, z: (next.z - previous.z) * 0.34 }
      : segmentDirection;
    const m1 = nextNext && followingEdgeType !== 'motorway'
      ? { x: (nextNext.x - current.x) * 0.34, z: (nextNext.z - current.z) * 0.34 }
      : segmentDirection;
    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;
    let x = h00 * current.x + h10 * m0.x + h01 * next.x + h11 * m1.x;
    let z = h00 * current.z + h10 * m0.z + h01 * next.z + h11 * m1.z;
    const dx = (6 * t2 - 6 * t) * current.x
      + (3 * t2 - 4 * t + 1) * m0.x
      + (-6 * t2 + 6 * t) * next.x
      + (3 * t2 - 2 * t) * m1.x;
    const dz = (6 * t2 - 6 * t) * current.z
      + (3 * t2 - 4 * t + 1) * m0.z
      + (-6 * t2 + 6 * t) * next.z
      + (3 * t2 - 2 * t) * m1.z;

    if (edgeType === 'motorway') return this.motorwayPose(current, next, t, previous, nextNext);
    if (['road', 'bridge', 'tunnel', 'arterial'].includes(edgeType)) {
      const length = Math.hypot(dx, dz) || 1;
      const laneOffset = edgeType === 'arterial' ? 0.18 : 0.16;
      x += (dz / length) * laneOffset;
      z -= (dx / length) * laneOffset;
    }
    const profile = this.roadEdgeProfile(current, next, edgeType ?? 'road');
    const elevationT = profile.rise === 0 ? t : t * t * (3 - 2 * t);
    const elevationDerivative = profile.rise === 0 ? 0 : profile.rise * 6 * t * (1 - t);
    return {
      x,
      z,
      y: profile.yA + (profile.yB - profile.yA) * elevationT + 0.35,
      dx,
      dz,
      dy: elevationDerivative
    };
  }

  parkingTransitionPose(car, destination) {
    const parked = this.parkedVehiclePose(car, destination);
    const duration = car.dwellDuration ?? 4.5;
    const remaining = Math.max(0, Math.min(duration, car.dwellRemaining ?? duration));
    const transitionDuration = Math.min(1.25, duration * 0.36);
    if (remaining > duration - transitionDuration) {
      const progress = smoothstep((duration - remaining) / transitionDuration);
      return this.interpolateVehiclePose(this.arrivalRoadPose(car, parked), parked, progress);
    }
    if (remaining < transitionDuration) {
      const progress = smoothstep(1 - remaining / transitionDuration);
      return this.interpolateVehiclePose(parked, this.returnRoadPose(car, parked), progress);
    }
    return parked;
  }

  arrivalRoadPose(car, fallback) {
    if (!car.path?.length || car.path.length < 2) return fallback;
    return this.roadVehiclePose({
      ...car,
      pathIndex: car.path.length - 2,
      progress: 1
    });
  }

  returnRoadPose(car, fallback) {
    if (!car.returnPath?.length || car.returnPath.length < 2) return fallback;
    return this.roadVehiclePose({
      ...car,
      path: car.returnPath,
      pathIndex: 0,
      progress: 0
    });
  }

  interpolateVehiclePose(start, end, progress) {
    const inverse = 1 - progress;
    let dx = start.dx * inverse + end.dx * progress;
    let dz = start.dz * inverse + end.dz * progress;
    const length = Math.hypot(dx, dz);
    if (length > 0.001) {
      dx /= length;
      dz /= length;
    }
    return {
      x: start.x * inverse + end.x * progress,
      z: start.z * inverse + end.z * progress,
      y: start.y * inverse + end.y * progress,
      dx,
      dz,
      dy: (start.dy ?? 0) * inverse + (end.dy ?? 0) * progress
    };
  }

  parkedVehiclePose(car, destination) {
    const { direction, perpendicular } = this.destinationParkingLayout(destination);
    const slot = Number.isInteger(car.parkingSlot) ? car.parkingSlot % 6 : 0;
    const column = slot % 3;
    const row = Math.floor(slot / 3);
    const lateral = (column - 1) * 0.285;
    const forward = 0.65 + row * 0.43;
    return {
      x: destination.x + direction.x * forward + perpendicular.x * lateral,
      z: destination.z + direction.z * forward + perpendicular.z * lateral,
      y: 0.43,
      dx: direction.x,
      dz: direction.z,
      dy: 0
    };
  }

  motorwayPose(start, end, t, entryNode = null, exitNode = null) {
    const canonicalEntry = this.motorwayConnectionNode(start, end) ?? entryNode;
    const canonicalExit = this.motorwayConnectionNode(end, start) ?? exitNode;
    const curve = this.motorwayCurve(start, end, canonicalEntry, canonicalExit);
    const clamped = Math.max(0, Math.min(1, t));
    const lanePoint = (value) => {
      const point = curve.getPoint(value);
      const tangent = curve.getTangent(value);
      const motorwayLane = new THREE.Vector3(tangent.z, 0, -tangent.x)
        .normalize()
        .multiplyScalar(0.6);
      let lane = motorwayLane;
      if (canonicalEntry && value < 0.22) {
        const entryDirection = new THREE.Vector3(
          start.x - canonicalEntry.x,
          0,
          start.z - canonicalEntry.z
        ).normalize();
        const entryLane = new THREE.Vector3(entryDirection.z, 0, -entryDirection.x)
          .multiplyScalar(0.16 * GRID);
        const blend = smoothstep(value / 0.22);
        lane = entryLane.lerp(motorwayLane, blend);
      } else if (canonicalExit && value > 0.78) {
        const exitDirection = new THREE.Vector3(
          canonicalExit.x - end.x,
          0,
          canonicalExit.z - end.z
        ).normalize();
        const exitLane = new THREE.Vector3(exitDirection.z, 0, -exitDirection.x)
          .multiplyScalar(0.16 * GRID);
        const blend = smoothstep((value - 0.78) / 0.22);
        lane = motorwayLane.lerp(exitLane, blend);
      }
      return point.add(lane);
    };
    const point = lanePoint(clamped);
    const before = lanePoint(Math.max(0, clamped - 0.002));
    const after = lanePoint(Math.min(1, clamped + 0.002));
    const tangent = after.sub(before).normalize();
    return {
      x: point.x / GRID,
      z: point.z / GRID,
      y: point.y + 0.35,
      dx: tangent.x / GRID,
      dz: tangent.z / GRID,
      dy: tangent.y
    };
  }

  roundaboutPose(start, center, end, t) {
    const curve = this.roundaboutCurve(start, center, end);
    const clamped = Math.max(0, Math.min(1, t));
    const point = curve.getPointAt(clamped);
    const tangent = curve.getTangentAt(clamped);
    return {
      x: point.x,
      z: point.z,
      dx: tangent.x,
      dz: tangent.z
    };
  }

  roundaboutCurve(start, center, end) {
    const radius = 0.3;
    const entryAngle = Math.atan2(start.z - center.z, start.x - center.x);
    const exitAngle = Math.atan2(end.z - center.z, end.x - center.x);
    let clockwiseDelta = exitAngle - entryAngle;
    while (clockwiseDelta >= 0) clockwiseDelta -= Math.PI * 2;
    const laneOffset = 0.16;
    const startDirection = new THREE.Vector3(center.x - start.x, 0, center.z - start.z).normalize();
    const endDirection = new THREE.Vector3(end.x - center.x, 0, end.z - center.z).normalize();
    const startLane = new THREE.Vector3(
      start.x + startDirection.z * laneOffset,
      0,
      start.z - startDirection.x * laneOffset
    );
    const endLane = new THREE.Vector3(
      end.x + endDirection.z * laneOffset,
      0,
      end.z - endDirection.x * laneOffset
    );
    const points = [
      startLane,
      startLane.clone().lerp(new THREE.Vector3(center.x, 0, center.z), 0.45)
    ];
    const arcSteps = Math.max(6, Math.ceil(Math.abs(clockwiseDelta) / (Math.PI / 10)));
    for (let step = 0; step <= arcSteps; step += 1) {
      const angle = entryAngle + clockwiseDelta * (step / arcSteps);
      points.push(new THREE.Vector3(
        center.x + Math.cos(angle) * radius,
        0,
        center.z + Math.sin(angle) * radius
      ));
    }
    points.push(
      endLane.clone().lerp(new THREE.Vector3(center.x, 0, center.z), 0.45),
      endLane
    );
    return new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.5);
  }

  createCar(color) {
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.05, 0.38, 1.72),
      new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.08 })
    );
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(0.74, 0.28, 0.78),
      new THREE.MeshStandardMaterial({ color: '#dcebf0', roughness: 0.18, metalness: 0.02 })
    );
    cabin.position.set(0, 0.32, -0.12);
    const wheelMaterial = new THREE.MeshStandardMaterial({ color: '#1c2229', roughness: 0.7 });
    for (const x of [-0.58, 0.58]) {
      for (const z of [-0.56, 0.56]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.14, 10), wheelMaterial);
        wheel.position.set(x, -0.04, z);
        wheel.rotateZ(Math.PI / 2);
        group.add(wheel);
      }
    }
    group.add(body, cabin);
    return group;
  }

  setPreview(start, end, valid = true) {
    this.setPreviewPath(start && end ? [start, end] : [], valid);
  }

  setMotorwayPreview(start, end, valid = true) {
    this.clear(this.groups.preview);
    if (!start || !end || (start.x === end.x && start.z === end.z)) return;
    const curve = this.motorwayCurve(start, end);
    const deck = new THREE.Mesh(
      this.motorwayRibbonGeometry(curve, 2.7, 0.14, 32),
      new THREE.MeshBasicMaterial({
        color: valid ? '#1ba6c7' : '#ce3f4d',
        transparent: true,
        opacity: 0.64,
        side: THREE.DoubleSide
      })
    );
    this.groups.preview.add(deck);
    for (const endpoint of [start, end]) {
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.9, 0.9, 0.2, 20),
        new THREE.MeshBasicMaterial({
          color: valid ? '#1ba6c7' : '#ce3f4d',
          transparent: true,
          opacity: 0.78
        })
      );
      cap.position.set(endpoint.x * GRID, this.roadElevation('road') + 0.1, endpoint.z * GRID);
      this.groups.preview.add(cap);
    }
  }

  setPreviewPath(points, valid = true) {
    this.clear(this.groups.preview);
    if (!points || points.length < 2) return;
    const material = new THREE.MeshBasicMaterial({ color: valid ? '#176f9f' : '#ce3f4d', transparent: true, opacity: 0.58 });
    const capMaterial = new THREE.MeshBasicMaterial({ color: valid ? '#176f9f' : '#ce3f4d', transparent: true, opacity: 0.72 });
    for (let i = 1; i < points.length; i += 1) {
      const start = points[i - 1];
      const end = points[i];
      if (start.x === end.x && start.z === end.z) continue;
      const dx = (end.x - start.x) * GRID;
      const dz = (end.z - start.z) * GRID;
      const length = Math.hypot(dx, dz) || GRID;
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(length, 0.22, 2.5),
        material
      );
      mesh.position.set(((start.x + end.x) * GRID) / 2, 0.48, ((start.z + end.z) * GRID) / 2);
      mesh.rotation.y = -Math.atan2(dz, dx);
      this.groups.preview.add(mesh);
    }
    for (const point of points) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 0.24, 20), capMaterial);
      cap.position.set(point.x * GRID, 0.5, point.z * GRID);
      this.groups.preview.add(cap);
    }
  }

  gridFromEvent(event) {
    return this.gridFromClientPoint(event.clientX, event.clientY);
  }

  gridFloatFromEvent(event) {
    const point = this.worldPointFromClient(event.clientX, event.clientY);
    if (!point) return null;
    return { x: point.x / GRID, z: point.z / GRID };
  }

  gridFromClientPoint(clientX, clientY) {
    const point = this.worldPointFromClient(clientX, clientY);
    if (!point) return null;
    return {
      x: Math.round(point.x / GRID),
      z: Math.round(point.z / GRID)
    };
  }

  worldPointFromClient(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObject(this.ground)[0];
    return hit?.point ?? null;
  }

  render() {
    this.updateLOD();
    this.animateEnvironment();
    this.drawVehicles();
    this.updateDestinationWarnings();
    this.animateDestinationWarnings();
    this.updateAddonSignals();
    // Render WebGL scene
    this.renderer.render(this.scene, this.camera);
    // Render CSS3D UI overlay if present
    if (this.css3DRenderer && this.threeUI) {
      this.css3DRenderer.render(this.threeUI.scene, this.camera);
    }
  }
}
