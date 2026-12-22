// three.js scene for one model: layers, clipping (slice box + section cut), markers, rendering.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { cellIndices } from './layerBuild.js';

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

    this.layers = new Map(); // id -> {grid, color, opacity, visible, cells, smooth}
    this.surface = 'cells'; // or 'smooth'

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
  // A layer has up to two representations: 'cells' draws every grid cell as a column (one
  // instanced box per cell, as the data and the Geo3D viewer have it) and 'smooth' is a closed
  // mesh through the cell centres, built on demand. Only the one for this.surface is shown;
  // the cells stand in while a smooth mesh is still being built.

  /**
   * @param {import('./grid.js').SparseGrid} grid
   * @param {{positions, normals, index}|null} [mesh] smooth mesh, if it was built with the load
   */
  addLayer(id, grid, color, visible, mesh = null) {
    const entry = { id, grid, color, opacity: 1, visible, cells: null, smooth: null };
    this.layers.set(id, entry);
    if (mesh && this.surface === 'smooth') entry.smooth = this.makeSmooth(entry, mesh);
    else entry.cells = this.makeCells(entry);
    this.applyLayerState(entry);
    this.requestRender();
  }

  /** Smooth mesh for a layer, from the worker. Ignored once the smooth view is no longer shown. */
  setSmoothMesh(id, mesh) {
    const e = this.layers.get(id);
    if (!e || this.surface !== 'smooth' || e.smooth) return;
    e.smooth = this.makeSmooth(e, mesh);
    this.applyLayerState(e);
    this.requestRender();
  }

  /** Does this layer still need a smooth mesh for the current view? */
  needsSmooth(id) {
    const e = this.layers.get(id);
    return !!e && this.surface === 'smooth' && !e.smooth;
  }

  /**
   * Switch between 'cells' and 'smooth'. Leaving the smooth view frees its meshes (they are
   * the larger of the two); the cells are kept. Returns the ids that need a smooth mesh.
   */
  setSurface(mode) {
    this.surface = mode;
    const missing = [];
    for (const e of this.layers.values()) {
      if (mode === 'cells') {
        if (!e.cells) e.cells = this.makeCells(e);
        if (e.smooth) { this.disposeRep(e.smooth); e.smooth = null; }
      } else if (!e.smooth) {
        if (!e.cells) e.cells = this.makeCells(e);
        missing.push(e.id);
      }
      this.applyLayerState(e);
    }
    this.requestRender();
    return missing;
  }

  /** One instanced column per cell: 12 bytes per cell on the GPU (i, j as Uint16 + top + base). */
  makeCells(e) {
    const g = e.grid;
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setIndex(new THREE.BufferAttribute(BOX_INDEX.slice(), 1));
    geometry.setAttribute('position', new THREE.BufferAttribute(BOX_POS.slice(), 3));
    const ij = new THREE.InstancedBufferAttribute(cellIndices(g), 2);
    ij.onUpload(function () { this.array = null; }); // only the GPU needs it; tools read the grid
    geometry.setAttribute('aCell', ij);
    geometry.setAttribute('aTop', new THREE.InstancedBufferAttribute(g.top, 1)); // shared with the grid
    geometry.setAttribute('aBase', new THREE.InstancedBufferAttribute(g.base, 1));
    geometry.instanceCount = g.count;
    const ext = g.extent();
    geometry.boundingBox = new THREE.Box3(this.toLocal(ext.xmin, ext.ymax, g.zMin), this.toLocal(ext.xmax, ext.ymin, g.zMax));
    geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new THREE.Sphere());

    const uniforms = {
      // local (x, z) of the centre of cell (iMin, j0); local Z points south
      uCellOrigin: { value: new THREE.Vector2(g.ox + g.iMin * g.dx - this.centre[0], -(g.oy + g.j0 * g.dy - this.centre[1])) },
      uCellSize: { value: new THREE.Vector2(g.dx, g.dy) },
    };
    // Depth-only pass, drawn just before the front faces when the layer is see-through, so
    // only its outer surface blends (not the walls between its own cells). Created first:
    // equal-depth transparent objects are drawn in creation order.
    const pre = new THREE.Mesh(geometry, columnMaterial(new THREE.MeshBasicMaterial({
      colorWrite: false, transparent: true, clippingPlanes: this.clipPlanes,
    }), uniforms));
    const front = new THREE.Mesh(geometry, columnMaterial(new THREE.MeshLambertMaterial({
      color: e.color, clippingPlanes: this.clipPlanes, side: THREE.FrontSide, flatShading: true,
    }), uniforms));
    const cap = new THREE.Mesh(geometry, columnMaterial(capMaterial(e.color, this.clipPlanes), uniforms));
    front.userData.layerId = e.id;
    this.root.add(pre, front, cap);
    return { pre, front, cap, geometry };
  }

  makeSmooth(e, { positions, normals, index }) {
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
      new THREE.MeshLambertMaterial({ color: e.color, clippingPlanes: this.clipPlanes, side: THREE.FrontSide }),
    );
    const cap = new THREE.Mesh(geometry, capMaterial(e.color, this.clipPlanes));
    front.userData.layerId = e.id;
    this.root.add(front, cap);
    return { pre: null, front, cap, geometry };
  }

  disposeRep(rep) {
    for (const o of [rep.pre, rep.front, rep.cap]) {
      if (!o) continue;
      this.root.remove(o);
      o.material.dispose();
    }
    rep.geometry.dispose();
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
    const active = this.surface === 'smooth' && e.smooth ? e.smooth : (e.cells ?? e.smooth);
    for (const rep of [e.cells, e.smooth]) {
      if (!rep || rep === active) continue;
      rep.front.visible = false;
      rep.cap.visible = false;
      if (rep.pre) rep.pre.visible = false;
    }
    if (!active) return;
    const m = active.front.material;
    const transparent = e.opacity < 0.999;
    if (m.transparent !== transparent) m.needsUpdate = true;
    m.transparent = transparent;
    m.opacity = e.opacity;
    m.depthWrite = !transparent;
    const shown = e.visible && e.opacity > 0.001;
    active.front.visible = shown;
    if (active.pre) active.pre.visible = shown && transparent;
    // Back faces drawn flat in the layer colour: where a clip plane opens a layer, you look at
    // its inside and see a solid "cut face".
    active.cap.visible = shown && !transparent && this.isClipping();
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

// Unit column: x and z in [-0.5, 0.5] cell widths, y from 0 (base) to 1 (top). Vertex v has
// x = bit 0, y = bit 1, z = bit 2. Triangles wind counter-clockwise seen from outside.
const BOX_POS = new Float32Array(Array.from({ length: 8 }, (_, v) => [v & 1 ? 0.5 : -0.5, v & 2 ? 1 : 0, v & 4 ? 0.5 : -0.5]).flat());
const BOX_INDEX = new Uint16Array([
  6, 7, 3, 6, 3, 2, // top (+Y)
  4, 0, 1, 4, 1, 5, // base (-Y)
  5, 1, 3, 5, 3, 7, // east (+X)
  0, 4, 6, 0, 6, 2, // west (-X)
  4, 5, 7, 4, 7, 6, // south (+Z)
  1, 0, 2, 1, 2, 3, // north (-Z)
]);

/** Turn a material into a column material: each instance is one grid cell (aCell, aTop, aBase). */
function columnMaterial(material, uniforms) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec2 aCell;
attribute float aTop;
attribute float aBase;
uniform vec2 uCellOrigin;
uniform vec2 uCellSize;`)
      .replace('#include <begin_vertex>', `vec3 transformed = vec3(
  uCellOrigin.x + (aCell.x + position.x) * uCellSize.x,
  mix(aBase, aTop, position.y),
  uCellOrigin.y + (position.z - aCell.y) * uCellSize.y);`);
  };
  material.customProgramCacheKey = () => 'geo3d-columns';
  return material;
}

/** Flat "cut face" colour for the inside of a clipped layer. Polygon offset wins against coincident tops. */
function capMaterial(color, clippingPlanes) {
  return new THREE.MeshBasicMaterial({
    color: new THREE.Color(color).multiplyScalar(0.82), clippingPlanes, side: THREE.BackSide,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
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
