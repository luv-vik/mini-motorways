export const GRID = 4;

export function key(x, z) {
  return `${x},${z}`;
}

export function fromKey(value) {
  const [x, z] = value.split(',').map(Number);
  return { x, z };
}

export function worldToGrid(point) {
  return {
    x: Math.round(point.x / GRID),
    z: Math.round(point.z / GRID)
  };
}

export function gridToWorld(node, y = 0) {
  return {
    x: node.x * GRID,
    y,
    z: node.z * GRID
  };
}

export function distance(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}
