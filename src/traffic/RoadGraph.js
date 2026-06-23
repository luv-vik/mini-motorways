import { fromKey, key } from '../core/math.js';

export class RoadGraph {
  constructor() {
    this.nodes = new Map();
    this.edges = new Map();
    this.special = new Map();
    this.owners = new Map();
  }

  hasNode(x, z) {
    return this.nodes.has(key(x, z));
  }

  addNode(x, z) {
    const id = key(x, z);
    if (!this.nodes.has(id)) this.nodes.set(id, { id, x, z });
    if (!this.edges.has(id)) this.edges.set(id, new Set());
    return this.nodes.get(id);
  }

  addEdge(a, b, type = 'road', ownerId = null) {
    const ak = key(a.x, a.z);
    const bk = key(b.x, b.z);
    this.addNode(a.x, a.z);
    this.addNode(b.x, b.z);
    this.edges.get(ak).add(bk);
    this.edges.get(bk).add(ak);
    const edgeId = this.edgeKey(ak, bk);
    this.special.set(edgeId, type);
    if (ownerId) this.owners.set(edgeId, ownerId);
    else this.owners.delete(edgeId);
  }

  removeEdge(a, b) {
    const ak = key(a.x, a.z);
    const bk = key(b.x, b.z);
    this.edges.get(ak)?.delete(bk);
    this.edges.get(bk)?.delete(ak);
    const edgeId = this.edgeKey(ak, bk);
    this.special.delete(edgeId);
    this.owners.delete(edgeId);
    this.pruneNode(ak);
    this.pruneNode(bk);
  }

  pruneNode(id) {
    if ((this.edges.get(id)?.size ?? 0) > 0) return;
    this.edges.delete(id);
    this.nodes.delete(id);
  }

  edgeKey(a, b) {
    return [a, b].sort().join('|');
  }

  hasEdge(a, b) {
    return this.special.has(this.edgeKey(key(a.x, a.z), key(b.x, b.z)));
  }

  neighbors(id) {
    return [...(this.edges.get(id) ?? [])];
  }

  node(id) {
    return this.nodes.get(id) ?? fromKey(id);
  }

  serialize() {
    return [...this.special.entries()].map(([id, type]) => {
      const [a, b] = id.split('|').map(fromKey);
      return { a, b, type, ownerId: this.owners.get(id) ?? null };
    });
  }

  load(edges) {
    this.nodes.clear();
    this.edges.clear();
    this.special.clear();
    this.owners.clear();
    edges.forEach(({ a, b, type, ownerId }) => this.addEdge(a, b, type, ownerId));
  }
}
