import { distance, key } from '../core/math.js';

export function findPath(graph, start, goal, edgePenalty = null) {
  const startKey = key(start.x, start.z);
  const goalKey = key(goal.x, goal.z);
  if (!graph.nodes.has(startKey) || !graph.nodes.has(goalKey)) return [];

  const open = new Set([startKey]);
  const cameFrom = new Map();
  const gScore = new Map([[startKey, 0]]);
  const fScore = new Map([[startKey, heuristic(graph.node(startKey), graph.node(goalKey))]]);

  while (open.size) {
    let current = null;
    let best = Infinity;
    for (const item of open) {
      const score = fScore.get(item) ?? Infinity;
      if (score < best) {
        best = score;
        current = item;
      }
    }

    if (current === goalKey) return reconstruct(cameFrom, current).map((id) => graph.node(id));
    open.delete(current);

    for (const neighbor of graph.neighbors(current)) {
      const edgeType = graph.special.get(graph.edgeKey(current, neighbor));
      const speedBonus = edgeType === 'motorway' ? 0.45 : edgeType === 'arterial' ? 0.72 : 1;
      const dynamicPenalty = edgePenalty?.(graph.node(current), graph.node(neighbor), edgeType) ?? 0;
      const tentative = (gScore.get(current) ?? Infinity)
        + distance(graph.node(current), graph.node(neighbor)) * speedBonus
        + dynamicPenalty;
      if (tentative < (gScore.get(neighbor) ?? Infinity)) {
        cameFrom.set(neighbor, current);
        gScore.set(neighbor, tentative);
        fScore.set(neighbor, tentative + heuristic(graph.node(neighbor), graph.node(goalKey)));
        open.add(neighbor);
      }
    }
  }
  return [];
}

function heuristic(a, b) {
  return distance(a, b) * 0.45;
}

function reconstruct(cameFrom, current) {
  const total = [current];
  while (cameFrom.has(current)) {
    current = cameFrom.get(current);
    total.unshift(current);
  }
  return total;
}
