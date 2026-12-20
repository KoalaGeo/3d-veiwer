// three.js scene for one model: layers, clipping (slice box + section cut), markers, rendering.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const BACKGROUND = 0xe9edf1;

export class ModelScene {
  /**
   * @param {HTMLElement} container
   * @param {{bbox:{xmin,ymin,zmin,xmax,ymax,zmax}}} model
   * @param {number} ve initial vertical exaggeration
   */
  constructor(container, model, ve) {
    this.container = container;
    this.bbox = model.bbox;
    this.centre = [(model.bbox.xmin + model.bbox.xmax) / 2, (model.bbox.ymin + model.bbox.ymax) / 2];
    this.ve = ve;
    this.span = Math.max(model.bbox.xmax - model.bbox.xmin, model.bbox.ymax - model.bbox.ymin);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.localClippingEnabled = true;
    renderer.setClearColor(BACKGROUND);
    container.appendChild(renderer.domElement);
    this.renderer = renderer;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, this.span / 2000, this.span * 20);
    this.root = new THREE.Group();
    this.root.scale.y = ve;
    this.scene.add(this.root);
    this.overlay = new THREE.Group(); // markers that must not be clipped
    this.root.add(this.overlay);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x6b6257, 1.3));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(-1, 1.6, -0.8); // from the north-west, like a hill-shade
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight(0xffffff, 0.35);
    fill.position.set(1, 0.3, 1);
    this.scene.add(fill);

    // 6 slice-box planes + 1 section-cut plane, shared by every layer material.
    this.clipPlanes = Array.from({ length: 7 }, () => new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e12));
    this.sliceBox = null; // model-space box or null
    this.sectionCut = null; // {a:[x,y], b:[x,y], flip:boolean} or null

    this.layers = new Map(); // id -> {front, cap, color, opacity, visible}

    this.controls = new OrbitControls(this.camera, renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.screenSpacePanning = true;
    this.controls.maxPolarAngle = Math.PI * 0.98;
    this.controls.addEventListener('change', () => this.requestRender());

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.resetView();
    this.onRender = null;
  }

  // ---- coordinates ---------------------------------------------------------

  /** Map coordinates (x, y, z) -> world Vector3 (includes vertical exaggeration). */
  toWorld(x, y, z) {
    return new THREE.Vector3(x - this.centre[0], z * this.ve, -(y - this.centre[1]));
  }

  /** Map coordinates -> local (unscaled) coordinates inside root. */
  toLocal(x, y, z) {
    return new THREE.Vector3(x - this.centre[0], z, -(y - this.centre[1]));
  }

  // ---- layers --------------------------------------------------------------

  addLayer(id, { positions, normals, index }, color, visible) {
    const geometry = new THREE.BufferGeometry();
    const pos = new THREE.BufferAttribute(positions, 3);
    const nor = new THREE.BufferAttribute(normals, 3, true);
    const idx = new THREE.BufferAttribute(index, 1);
    geometry.setAttribute('position', pos);
    geometry.setAttribute('normal', nor);
    geometry.setIndex(idx);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    // Free the CPU copies once on the GPU: picking works on the grids, not the triangles.
    const release = function () { this.array = null; };
    pos.onUpload(release); nor.onUpload(release); idx.onUpload(release);

    const front = new THREE.Mesh(
      geometry,
      new THREE.MeshLambertMaterial({ color, clippingPlanes: this.clipPlanes, side: THREE.FrontSide }),
    );
    // Back faces drawn flat in the layer colour: where a clip plane opens a layer, you look
    // at its inside and see a solid "cut face". Polygon offset wins against coincident tops.
    const capColor = new THREE.Color(color).multiplyScalar(0.82);
    const cap = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        color: capColor, clippingPlanes: this.clipPlanes, side: THREE.BackSide,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
      }),
    );
    front.userData.layerId = id;
    this.root.add(front, cap);
    const entry = { front, cap, opacity: 1, visible };
    this.layers.set(id, entry);
    this.applyLayerState(entry);
    this.requestRender();
  }

  setLayerVisible(id, visible) {
    const e = this.layers.get(id);
    if (!e) return;
    e.visible = visible;
    this.applyLayerState(e);
    this.requestRender();
  }

  setLayerOpacity(id, opacity) {
    const e = this.layers.get(id);
    if (!e) return;
    e.opacity = opacity;
    this.applyLayerState(e);
    this.requestRender();
  }

  applyLayerState(e) {
    const m = e.front.material;
    const transparent = e.opacity < 0.999;
    if (m.transparent !== transparent) m.needsUpdate = true;
    m.transparent = transparent;
    m.opacity = e.opacity;
    m.depthWrite = !transparent;
    e.front.visible = e.visible && e.opacity > 0.001;
    e.cap.visible = e.front.visible && !transparent && this.isClipping();
  }

  // ---- vertical exaggeration & clipping -------------------------------------

  setExaggeration(ve) {
    const target = this.controls.target.clone();
    const zModel = target.y / this.ve;
    this.ve = ve;
    this.root.scale.y = ve;
    for (const child of this.overlay.children) child.userData.onVe?.(ve);
    // keep the orbit target at the same model elevation
    const dy = zModel * ve - target.y;
    this.controls.target.y += dy;
    this.camera.position.y += dy;
    this.updateClipPlanes();
    this.controls.update();
    this.requestRender();
  }

  isClipping() {
    return !!(this.sliceBox || this.sectionCut);
  }

  /** @param {{xmin,xmax,ymin,ymax,zmin,zmax}|null} box model coordinates */
  setSliceBox(box) {
    this.sliceBox = box;
    this.updateClipPlanes();
  }

  /** Cut the model with the vertical plane through a-b. Keeps the side left of a->b, or right if flip. */
  setSectionCut(cut) {
    this.sectionCut = cut;
    this.updateClipPlanes();
  }

  updateClipPlanes() {
    const P = this.clipPlanes;
    const off = (p) => p.set(new THREE.Vector3(0, 1, 0), 1e12);
    const b = this.sliceBox;
    if (b) {
      const c = this.toWorld((b.xmin + b.xmax) / 2, (b.ymin + b.ymax) / 2, 0);
      P[0].setFromNormalAndCoplanarPoint(new THREE.Vector3(1, 0, 0), this.toWorld(b.xmin, 0, 0).setZ(c.z));
      P[1].setFromNormalAndCoplanarPoint(new THREE.Vector3(-1, 0, 0), this.toWorld(b.xmax, 0, 0).setZ(c.z));
      P[2].setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, -1), this.toWorld(0, b.ymin, 0));
      P[3].setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1), this.toWorld(0, b.ymax, 0));
      P[4].setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), this.toWorld(0, 0, b.zmin));
      P[5].setFromNormalAndCoplanarPoint(new THREE.Vector3(0, -1, 0), this.toWorld(0, 0, b.zmax));
    } else {
      for (let k = 0; k < 6; k++) off(P[k]);
    }
    const s = this.sectionCut;
    if (s) {
      const [ax, ay] = s.a;
      const [bx, by] = s.b;
      // left of a->b in map coords is (-(by-ay), bx-ax); map y maps to world -Z
      let nx = -(by - ay), ny = bx - ax;
      if (s.flip) { nx = -nx; ny = -ny; }
      const n = new THREE.Vector3(nx, 0, -ny).normalize();
      P[6].setFromNormalAndCoplanarPoint(n, this.toWorld(ax, ay, 0));
    } else off(P[6]);
    for (const e of this.layers.values()) this.applyLayerState(e);
    this.requestRender();
  }

  /** Is a model-space point kept by the section cut? (slice box is handled by the caller) */
  keepsPoint(x, y) {
    const s = this.sectionCut;
    if (!s) return true;
    const [ax, ay] = s.a;
    const [bx, by] = s.b;
    let side = (bx - ax) * (y - ay) - (by - ay) * (x - ax); // >0 left of a->b
    if (s.flip) side = -side;
    return side >= 0;
  }

  // ---- camera --------------------------------------------------------------

  resetView() {
    const b = this.bbox;
    const zMid = (b.zmin + b.zmax) / 2;
    const target = this.toWorld(this.centre[0], this.centre[1], zMid);
    // Fit the bounding sphere (with exaggeration) in the narrower field of view.
    const radius = 0.5 * Math.hypot(b.xmax - b.xmin, b.ymax - b.ymin, (b.zmax - b.zmin) * this.ve);
    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * this.camera.aspect);
    const dist = (radius / Math.sin(Math.min(vFov, hFov) / 2)) * 0.92;
    // from the south-south-west, looking north and down ~35°
    const dir = new THREE.Vector3(-0.35, 0.75, 1).normalize();
    this.camera.position.copy(target).addScaledVector(dir, dist);
    this.controls.target.copy(target);
    this.camera.up.set(0, 1, 0);
    this.controls.update();
    this.requestRender();
  }

  /** Look straight down from above. */
  topView() {
    const t = this.controls.target.clone();
    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    this.camera.position.set(t.x, t.y + (this.span * 0.6) / Math.tan(Math.min(vFov, 2 * Math.atan(Math.tan(vFov / 2) * this.camera.aspect)) / 2), t.z + 1e-3);
    this.controls.update();
    this.requestRender();
  }

  /** Centre the orbit on a model point, keeping the viewing direction. */
  focusOn(x, y, z, distance) {
    const t = this.toWorld(x, y, z);
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    const dist = distance ?? this.camera.position.distanceTo(this.controls.target);
    this.controls.target.copy(t);
    this.camera.position.copy(t).addScaledVector(dir, dist);
    this.controls.update();
    this.requestRender();
  }

  /** Camera azimuth in degrees clockwise from north (for the compass). */
  headingDeg() {
    const v = this.controls.target.clone().sub(this.camera.position);
    // world -Z is north, +X is east
    return (THREE.MathUtils.radToDeg(Math.atan2(v.x, -v.z)) + 360) % 360;
  }

  /** World-space ray through a client (mouse) position. */
  rayFromClient(clientX, clientY) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    return ray.ray;
  }

  // ---- markers ---------------------------------------------------------------

  /** Coloured core for a virtual borehole plus a pin above ground. Returns the group. */
  addBorehole(bh, label) {
    const g = new THREE.Group();
    const radius = this.span / 450;
    for (const iv of bh.intervals) {
      const h = Math.max(iv.top - iv.base, 1e-3);
      const geo = new THREE.CylinderGeometry(radius, radius, h, 12);
      const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: iv.color }));
      mesh.position.copy(this.toLocal(bh.x, bh.y, (iv.top + iv.base) / 2));
      g.add(mesh);
    }
    const ground = bh.groundLevel ?? this.bbox.zmax;
    const pin = makePin(label, '#c0392b', this.span);
    pin.position.copy(this.toLocal(bh.x, bh.y, ground));
    const setVe = (ve) => { pin.scale.set(1, 1 / ve, 1); };
    setVe(this.ve);
    pin.userData.onVe = setVe;
    g.add(pin);
    g.userData.onVe = (ve) => setVe(ve);
    this.overlay.add(g);
    this.requestRender();
    return g;
  }

  /** Vertical coloured "fence" showing the computed section in 3D, plus the line on top. */
  addSectionFence(sec) {
    const g = new THREE.Group();
    const positions = [];
    const colors = [];
    const col = new THREE.Color();
    for (const layer of sec.layers) {
      col.set(layer.color);
      for (const [s, e] of layer.runs) {
        for (let k = s; k < e; k++) {
          const p0 = this.toLocal(sec.x[k], sec.y[k], 0), p1 = this.toLocal(sec.x[k + 1], sec.y[k + 1], 0);
          const t0 = layer.top[k], t1 = layer.top[k + 1], b0 = layer.base[k], b1 = layer.base[k + 1];
          positions.push(p0.x, t0, p0.z, p0.x, b0, p0.z, p1.x, b1, p1.z, p0.x, t0, p0.z, p1.x, b1, p1.z, p1.x, t1, p1.z);
          for (let m = 0; m < 6; m++) colors.push(col.r, col.g, col.b);
        }
      }
    }
    if (positions.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      const fence = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
      g.add(fence);
    }
    // Line along the ground (max top) so the trace is visible from above.
    const pts = [];
    for (let k = 0; k < sec.d.length; k++) {
      let top = -Infinity;
      for (const l of sec.layers) if (!Number.isNaN(l.top[k]) && l.top[k] > top) top = l.top[k];
      if (top > -Infinity) pts.push(this.toLocal(sec.x[k], sec.y[k], top + 0.5));
    }
    if (pts.length > 1) {
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xc0392b }));
      line.renderOrder = 2;
      g.add(line);
    }
    // Vertex pins labelled A, B, C...
    sec.points.forEach(([x, y], k) => {
      const pin = makePin(String.fromCharCode(65 + k), '#1f5f8b', this.span);
      pin.position.copy(this.toLocal(x, y, this.bbox.zmax));
      const setVe = (ve) => pin.scale.set(1, 1 / ve, 1);
      setVe(this.ve);
      pin.userData.onVe = setVe;
      g.add(pin);
    });
    g.userData.onVe = (ve) => g.children.forEach((c) => c.userData.onVe?.(ve));
    this.overlay.add(g);
    this.requestRender();
    return g;
  }

  /** Temporary markers while picking section points. */
  setDraftPoints(points) {
    if (this.draft) { this.overlay.remove(this.draft); disposeTree(this.draft); }
    this.draft = null;
    if (!points.length) { this.requestRender(); return; }
    const g = new THREE.Group();
    const top = this.bbox.zmax;
    const pts = points.map(([x, y]) => this.toLocal(x, y, top));
    if (pts.length > 1) g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: 0x1f5f8b, dashSize: this.span / 100, gapSize: this.span / 200 })).computeLineDistances());
    points.forEach(([x, y], k) => {
      const pin = makePin(String.fromCharCode(65 + k), '#1f5f8b', this.span);
      pin.position.copy(this.toLocal(x, y, top));
      pin.scale.set(1, 1 / this.ve, 1);
      pin.userData.onVe = (ve) => pin.scale.set(1, 1 / ve, 1);
      g.add(pin);
    });
    g.userData.onVe = (ve) => g.children.forEach((c) => c.userData.onVe?.(ve));
    this.draft = g;
    this.overlay.add(g);
    this.requestRender();
  }

  /** Small sphere that follows the cursor on the section plot. */
  setCursor(x, y, z) {
    if (!this.cursor) {
      this.cursor = new THREE.Mesh(new THREE.SphereGeometry(this.span / 300, 16, 12), new THREE.MeshBasicMaterial({ color: 0xff3b30, depthTest: false }));
      this.cursor.renderOrder = 10;
      this.overlay.add(this.cursor);
    }
    if (x == null) this.cursor.visible = false;
    else {
      this.cursor.visible = true;
      this.cursor.position.copy(this.toLocal(x, y, z));
      this.cursor.scale.set(1, 1 / this.ve, 1);
    }
    this.requestRender();
  }

  removeObject(obj) {
    if (!obj) return;
    this.overlay.remove(obj);
    disposeTree(obj);
    this.requestRender();
  }

  // ---- rendering -------------------------------------------------------------

  resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.requestRender();
  }

  requestRender() {
    if (this.pending || this.disposed) return;
    this.pending = true;
    requestAnimationFrame(() => {
      this.pending = false;
      if (this.disposed) return;
      const moving = this.controls.update();
      this.renderer.render(this.scene, this.camera);
      this.onRender?.();
      if (moving) this.requestRender();
    });
  }

  /** PNG data URL of the current view. */
  screenshot() {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  dispose() {
    this.disposed = true;
    this.resizeObserver.disconnect();
    this.controls.dispose();
    disposeTree(this.scene);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

function makePin(text, color, span) {
  const g = new THREE.Group();
  const h = span / 25;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(span / 1600, span / 1600, h, 6), new THREE.MeshBasicMaterial({ color }));
  stem.position.y = h / 2;
  g.add(stem);
  const label = makeLabel(text, color);
  label.position.y = h + span / 60;
  label.scale.set(span / 25, span / 50, 1);
  g.add(label);
  return g;
}

function makeLabel(text, color) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = color;
  roundRect(ctx, 4, 4, 120, 56, 14);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 64, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  s.renderOrder = 5;
  return s;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function disposeTree(obj) {
  obj.traverse((o) => {
    o.geometry?.dispose?.();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) { m.map?.dispose?.(); m.dispose(); }
  });
}
