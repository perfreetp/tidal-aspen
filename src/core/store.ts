import { computeCoverage } from './coverage.js';
import { generatePasses, MISSIONS, REGION } from './orbit.js';
import { placeStations } from './placement.js';
import type { CoverageResult, Params, Pass, Station } from './types.js';

export interface AppState {
  params: Params;
  stations: Station[];
  passes: Pass[];
  coverage: CoverageResult;
  selectedGapId: string | null;
  selectedStationId: string | null;
}

type Listener = (s: AppState) => void;

const DEFAULT_PARAMS: Params = {
  seed: 'ALPHA-01',
  count: 8,
  spacingKm: 700,
  diameterM: 7.3,
  missionIndex: 0,
};

/**
 * 应用状态中心。再生成规则(对应需求):
 * - 任何参数改动只影响未锁定站;锁定站原位保留。
 * - 同种子+同参数 -> 完全相同的布局(纯函数)。
 * - 换种子 -> 另一套布局(锁定站仍保留)。
 */
class Store {
  state: AppState;
  private listeners = new Set<Listener>();
  private passCache = new Map<number, Pass[]>();

  constructor() {
    const params = { ...DEFAULT_PARAMS };
    const passes = this.passesFor(params.missionIndex);
    const stations = placeStations(params.seed, params.count, params.spacingKm, REGION, []);
    const coverage = computeCoverage(passes, stations, params.diameterM, params.missionIndex);
    this.state = { params, stations, passes, coverage, selectedGapId: null, selectedStationId: null };
  }

  private passesFor(missionIndex: number): Pass[] {
    const cached = this.passCache.get(missionIndex);
    if (cached) return cached;
    const p = generatePasses(MISSIONS[missionIndex], REGION);
    this.passCache.set(missionIndex, p);
    return p;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    for (const fn of this.listeners) fn(this.state);
  }

  /** 参数改动:只重生成未锁定站,锁定站保留 */
  setParams(patch: Partial<Params>) {
    const params = { ...this.state.params, ...patch };
    const locked = this.state.stations.filter((s) => s.locked);
    const stations = placeStations(params.seed, params.count, params.spacingKm, REGION, locked);
    const passes = this.passesFor(params.missionIndex);
    const coverage = computeCoverage(passes, stations, params.diameterM, params.missionIndex);
    this.state = { ...this.state, params, stations, passes, coverage, selectedGapId: null };
    this.emit();
  }

  randomizeSeed() {
    const s = `SEED-${Math.floor(Math.random() * 90000 + 10000)}`;
    this.setParams({ seed: s });
  }

  toggleLock(id: string) {
    const stations = this.state.stations.map((s) =>
      s.id === id ? { ...s, locked: !s.locked } : s
    );
    this.state = { ...this.state, stations };
    this.emit();
  }

  /** 拖动站址:位置更新并自动锁定(手调过的站址保留不动) */
  moveStation(id: string, lat: number, lon: number) {
    const stations = this.state.stations.map((s) =>
      s.id === id ? { ...s, lat, lon, locked: true } : s
    );
    const { params } = this.state;
    const coverage = computeCoverage(this.state.passes, stations, params.diameterM, params.missionIndex);
    this.state = { ...this.state, stations, coverage };
    this.emit();
  }

  selectGap(id: string | null) {
    this.state = { ...this.state, selectedGapId: id };
    this.emit();
  }

  selectStation(id: string | null) {
    this.state = { ...this.state, selectedStationId: id };
    this.emit();
  }
}

export const store = new Store();
