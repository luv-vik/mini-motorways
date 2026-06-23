import * as THREE from 'three';
import { CSS3DObject } from 'three/examples/jsm/renderers/CSS3DRenderer.js';

/**
 * Helper for creating simple 3‑D UI panels using CSS3DRenderer.
 * It builds CSS3DObjects from existing HTML snippets and positions them
 * in the scene. The panels are static – they stay anchored relative to the
 * city centre and follow the camera automatically because they share the
 * same THREE.Camera instance as the WebGL renderer.
 */
export class ThreeUI {
  /**
   * @param {Renderer} renderer - instance of the game's Renderer (exposes .camera).
   * @param {UI} ui - the existing UI instance (provides HTML snippets).
   */
  constructor(renderer, ui) {
    this.renderer = renderer;
    this.ui = ui;
    this.scene = new THREE.Scene();
    this.objects = {};

    // Build panels for the main HUD sections.
    // Positions are chosen arbitrarily – adjust as needed.
    this.createPanel('toolPanel', this.cloneHTML('.tool-stack'), new THREE.Vector3(-30, 10, 0));
    this.createPanel('resourcePanel', this.cloneHTML('.resource-panel'), new THREE.Vector3(-30, 5, 0));
    this.createPanel('cameraPanel', this.cloneHTML('.camera-stack'), new THREE.Vector3(-30, 0, 0));
    this.createPanel('topStats', this.cloneHTML('.top-stats'), new THREE.Vector3(0, 12, -30));
    this.createPanel('speedPanel', this.cloneHTML('.speed-panel'), new THREE.Vector3(0, 5, -30));
  }

  /**
   * Clone the innerHTML of a selector from the original DOM.
   * Returns a string that can be set as the innerHTML of a new element.
   */
  cloneHTML(selector) {
    const src = this.ui.root.querySelector(selector);
    return src ? src.innerHTML : '';
  }

  /**
   * Create a CSS3DObject panel.
   * @param {string} name - identifier to retrieve later.
   * @param {string} html - raw HTML content for the panel.
   * @param {THREE.Vector3} position - world position of the panel.
   */
  createPanel(name, html, position) {
    const element = document.createElement('div');
    element.className = 'three-ui-panel';
    element.style.minWidth = '200px';
    element.style.padding = '4px';
    element.style.background = 'rgba(30,30,30,0.8)';
    element.style.borderRadius = '4px';
    element.innerHTML = html;
    const obj = new CSS3DObject(element);
    obj.position.copy(position);
    this.scene.add(obj);
    this.objects[name] = obj;
  }

  /**
   * Update a stat element inside a panel.
   * Expects the original HTML to have a data-stat attribute.
   */
  updateStat(key, value) {
    const el = this.scene.children.find(o => o.element?.querySelector(`[data-stat="${key}"]`));
    if (el) {
      const span = el.element.querySelector(`[data-stat="${key}"]`);
      if (span) span.textContent = value;
    }
  }
}
