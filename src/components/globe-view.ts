import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { DEG } from '../core/geo.js';
import { fovHalfAngleDeg } from '../core/coverage.js';
import { MISSIONS, REGION } from '../core/orbit.js';
import { store, type AppState } from '../core/store.js';
import type { Gap } from '../core/types.js';

const R = 1;

function llToV3(lat: number, lon: number, r = R): THREE.Vector3 {
  const la = lat * DEG;
  const lo = lon * DEG;
  const c = Math.cos(la);
  return new THREE.Vector3(r * c * Math.cos(lo), r * Math.sin(la), -r * c * Math.sin(lo));
}

function v3ToLl(v: THREE.Vector3): { lat: number; lon: number } {
  const r = v.length();
  return {
    lat: Math.asin(v.y / r) / DEG,
    lon: Math.atan2(-v.z, v.x) / DEG,
  };
}

const COL = {
  track: 0x4a5568,
  covered: 0x34d399,
  gap: 0xef4444,
  station: 0x38bdf8,
  stationSel: 0xfacc15,
  flag: 0xfb923c,
  fov: 0x38bdf8,
  highlight: 0xf472b6,
  region: 0x64748b,
};

/** 球面主视图:覆盖网格、站址、视场扇形、空隙孔洞与联动高亮 */
export class GlobeView extends HTMLElement {
  private renderer!: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera!: THREE.PerspectiveCamera;
  private controls!: OrbitControls;
  private dynamic = new THREE.Group();
  private raycaster = new THREE.Raycaster();
  private stationMeshes: THREE.Object3D[] = [];
  private gapMeshes: THREE.Object3D[] = [];
  private dragId: string | null = null;
  private moved = false;
  private state!: AppState;

  connectedCallback() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(devicePixelRatio);
    this.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.01, 100);
    this.camera.position.set(0.6, 1.1, 2.6);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.minDistance = 1.3;
    this.controls.maxDistance = 6;

    this.scene.add(new THREE.AmbientLight(0xffffff, 0.9));
    const dir = new THREE.DirectionalLight(0xffffff, 1.2);
    dir.position.set(3, 2, 4);
    this.scene.add(dir);

    this.buildStatic();
    this.scene.add(this.dynamic);

    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', (e) => this.onDown(e));
    el.addEventListener('pointermove', (e) => this.onMove(e));
    el.addEventListener('pointerup', (e) => this.onUp(e));

    new ResizeObserver(() => this.resize()).observe(this);
    this.resize();

    store.subscribe((s) => {
      this.state = s;
      this.rebuild();
    });

    const loop = () => {
      requestAnimationFrame(loop);
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    loop();
  }

  private resize() {
    const w = this.clientWidth || 600;
    const h = this.clientHeight || 400;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private buildStatic() {
    // 地球
    const earth = new THREE.Mesh(
      new THREE.SphereGeometry(R * 0.998, 64, 48),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 })
    );
    this.scene.add(earth);

    // 经纬网格
    const pts: THREE.Vector3[] = [];
    for (let lat = -80; lat <= 80; lat += 10) {
      for (let lon = 0; lon < 360; lon += 5) {
        pts.push(llToV3(lat, lon), llToV3(lat, lon + 5));
      }
    }
    for (let lon = 0; lon < 360; lon += 10) {
      for (let lat = -85; lat < 85; lat += 5) {
        pts.push(llToV3(lat, lon), llToV3(lat + 5, lon));
      }
    }
    const grat = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: 0x334155, transparent: true, opacity: 0.6 })
    );
    this.scene.add(grat);

    // 候选区边框
    const rg = REGION;
    const box: THREE.Vector3[] = [];
    const edge = (a: [number, number], b: [number, number]) => {
      for (let i = 0; i < 24; i++) {
        const t0 = i / 24, t1 = (i + 1) / 24;
        box.push(
          llToV3(a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0, R * 1.001),
          llToV3(a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1, R * 1.001)
        );
      }
    };
    edge([rg.latMin, rg.lonMin], [rg.latMin, rg.lonMax]);
    edge([rg.latMax, rg.lonMin], [rg.latMax, rg.lonMax]);
    edge([rg.latMin, rg.lonMin], [rg.latMax, rg.lonMin]);
    edge([rg.latMin, rg.lonMax], [rg.latMax, rg.lonMax]);
    this.scene.add(
      new THREE.LineSegments(
        new THREE.BufferGeometry().setFromPoints(box),
        new THREE.LineBasicMaterial({ color: COL.region })
      )
    );
  }

  /** 按状态整体重建动态层(数据量小,直接重建保证同步) */
  private rebuild() {
    this.dynamic.clear();
    this.stationMeshes = [];
    this.gapMeshes = [];
    const s = this.state;
    const band = MISSIONS[s.params.missionIndex].band;
    const fov = fovHalfAngleDeg(s.params.diameterM, band);

    // 过境轨迹(灰) + 覆盖/空隙网格段(绿/红)
    s.passes.forEach((pass, p) => {
      const trackPts = pass.samples.map((sm) => llToV3(sm.lat, sm.lon, R * 1.002));
      this.dynamic.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(trackPts),
          new THREE.LineBasicMaterial({ color: COL.track, transparent: true, opacity: 0.5 })
        )
      );
      const cov = s.coverage.coveredPerPass[p];
      const segPts: THREE.Vector3[] = [];
      const segCols: number[] = [];
      const cCov = new THREE.Color(COL.covered);
      const cGap = new THREE.Color(COL.gap);
      for (let i = 0; i < pass.samples.length - 1; i++) {
        segPts.push(
          llToV3(pass.samples[i].lat, pass.samples[i].lon, R * 1.004),
          llToV3(pass.samples[i + 1].lat, pass.samples[i + 1].lon, R * 1.004)
        );
        const c = cov[i] ? cCov : cGap;
        segCols.push(c.r, c.g, c.b, c.r, c.g, c.b);
      }
      const g = new THREE.BufferGeometry().setFromPoints(segPts);
      g.setAttribute('color', new THREE.Float32BufferAttribute(segCols, 3));
      this.dynamic.add(
        new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true }))
      );
    });

    // 空隙孔洞标记(可点击)
    for (const gap of s.coverage.gaps) {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(0.008, 12, 8),
        new THREE.MeshBasicMaterial({
          color: gap.id === s.selectedGapId ? COL.highlight : COL.gap,
        })
      );
      m.position.copy(llToV3(gap.mid.lat, gap.mid.lon, R * 1.006));
      m.userData.gapId = gap.id;
      this.dynamic.add(m);
      this.gapMeshes.push(m);
    }

    // 站址:标记 + 视场扇形(覆盖圈) + 锁定小旗
    for (const st of s.stations) {
      const pos = llToV3(st.lat, st.lon, R * 1.002);
      const sel = st.id === s.selectedStationId;
      const involved =
        s.selectedGapId != null &&
        s.coverage.gaps.some(
          (g) => g.id === s.selectedGapId && (g.beforeStation === st.id || g.afterStation === st.id)
        );
      const color = involved ? COL.highlight : sel ? COL.stationSel : COL.station;

      const marker = new THREE.Mesh(
        new THREE.ConeGeometry(0.012, 0.03, 10),
        new THREE.MeshBasicMaterial({ color })
      );
      marker.position.copy(pos.clone().multiplyScalar(1.015));
      marker.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pos.clone().normalize());
      marker.userData.stationId = st.id;
      this.dynamic.add(marker);
      this.stationMeshes.push(marker);

      // 视场扇形圈
      const circle: THREE.Vector3[] = [];
      const up = pos.clone().normalize();
      const east = new THREE.Vector3(-up.z, 0, up.x).normalize();
      if (east.lengthSq() < 1e-6) east.set(1, 0, 0);
      const north = new THREE.Vector3().crossVectors(up, east);
      const th = fov * DEG;
      for (let i = 0; i <= 72; i++) {
        const ph = (i / 72) * Math.PI * 2;
        const dir = up
          .clone()
          .multiplyScalar(Math.cos(th))
          .addScaledVector(east, Math.sin(th) * Math.cos(ph))
          .addScaledVector(north, Math.sin(th) * Math.sin(ph));
        circle.push(dir.multiplyScalar(R * 1.003));
      }
      this.dynamic.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(circle),
          new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.45 })
        )
      );

      // 锁定小旗
      if (st.locked) {
        const poleTop = pos.clone().multiplyScalar(1.06);
        const pole = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([pos.clone().multiplyScalar(1.02), poleTop]),
          new THREE.LineBasicMaterial({ color: COL.flag })
        );
        this.dynamic.add(pole);
        const flag = new THREE.Mesh(
          new THREE.ConeGeometry(0.008, 0.02, 3),
          new THREE.MeshBasicMaterial({ color: COL.flag })
        );
        flag.position.copy(poleTop);
        flag.rotation.z = -Math.PI / 2;
        this.dynamic.add(flag);
      }
    }

    // 选中空隙:高亮断点弧段 + 相邻两站连线
    const gap = s.coverage.gaps.find((g) => g.id === s.selectedGapId);
    if (gap) this.highlightGap(gap);
  }

  private highlightGap(gap: Gap) {
    const s = this.state;
    const pIdx = s.passes.findIndex((p) => p.id === gap.passId);
    if (pIdx < 0) return;
    const pass = s.passes[pIdx];
    const inGap = pass.samples.filter((sm) => sm.t >= gap.startT && sm.t <= gap.endT);
    if (inGap.length >= 2) {
      const curve = new THREE.CatmullRomCurve3(
        inGap.map((sm) => llToV3(sm.lat, sm.lon, R * 1.008))
      );
      this.dynamic.add(
        new THREE.Mesh(
          new THREE.TubeGeometry(curve, 32, 0.004, 6),
          new THREE.MeshBasicMaterial({ color: COL.highlight })
        )
      );
    }
    // 断点两端 -> 相邻两站的弧段
    const ends = [inGap[0], inGap[inGap.length - 1]];
    const ids = [gap.beforeStation, gap.afterStation];
    ids.forEach((sid, k) => {
      const st = s.stations.find((x) => x.id === sid);
      const end = ends[k];
      if (!st || !end) return;
      const a = llToV3(end.lat, end.lon, R * 1.008);
      const b = llToV3(st.lat, st.lon, R * 1.008);
      const mid = a.clone().add(b).normalize().multiplyScalar(R * (1.02 + a.distanceTo(b) * 0.15));
      const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
      this.dynamic.add(
        new THREE.Mesh(
          new THREE.TubeGeometry(curve, 24, 0.0025, 6),
          new THREE.MeshBasicMaterial({ color: COL.highlight })
        )
      );
    });
  }

  private pick(e: PointerEvent, targets: THREE.Object3D[]): THREE.Intersection | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(targets, false);
    return hits[0] ?? null;
  }

  private onDown(e: PointerEvent) {
    this.moved = false;
    const hit = this.pick(e, this.stationMeshes);
    if (hit) {
      this.dragId = hit.object.userData.stationId as string;
      this.controls.enabled = false;
      this.renderer.domElement.setPointerCapture(e.pointerId);
    }
  }

  private onMove(e: PointerEvent) {
    if (!this.dragId) return;
    this.moved = true;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const pt = new THREE.Vector3();
    if (this.raycaster.ray.intersectSphere(new THREE.Sphere(new THREE.Vector3(), R), pt)) {
      const { lat, lon } = v3ToLl(pt);
      const clat = Math.max(REGION.latMin, Math.min(REGION.latMax, lat));
      let clon = ((lon + 540) % 360) - 180;
      clon = Math.max(REGION.lonMin, Math.min(REGION.lonMax, clon));
      store.moveStation(this.dragId, clat, clon);
    }
  }

  private onUp(e: PointerEvent) {
    if (this.dragId) {
      const id = this.dragId;
      this.dragId = null;
      this.controls.enabled = true;
      if (!this.moved) store.selectStation(id); // 单击 = 选中
      return;
    }
    const hit = this.pick(e, this.gapMeshes);
    if (hit) store.selectGap(hit.object.userData.gapId as string);
  }
}

customElements.define('globe-view', GlobeView);
