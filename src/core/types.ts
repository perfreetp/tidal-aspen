/** 全局共享类型 */

export interface LatLon {
  lat: number; // 度
  lon: number; // 度
}

export interface Region {
  latMin: number;
  latMax: number;
  lonMin: number;
  lonMax: number;
}

/** 任务轨道 + 测控需求(频段) */
export interface Mission {
  name: string;
  band: string; // 测控频段 S/X/Ka
  altitudeKm: number;
  inclinationDeg: number;
  raanDeg: number;
  m0Deg: number; // 历元平近点角
  theta0Deg: number; // 历元格林尼治恒星时角(简化)
}

export interface Station {
  id: string;
  lat: number;
  lon: number;
  locked: boolean; // 手调/锁定后任何参数改动都不再移动它
}

export interface PassSample {
  t: number; // 仿真秒
  lat: number;
  lon: number;
}

export interface Pass {
  id: string;
  orbit: string;
  band: string;
  startT: number;
  endT: number;
  samples: PassSample[];
}

export interface Gap {
  id: string;
  passId: string;
  band: string;
  startT: number;
  endT: number;
  durationS: number;
  mid: LatLon;
  beforeStation: string | null; // 空隙上游(造成断点的)站
  afterStation: string | null; // 空隙下游站
  edge: boolean; // 是否贴着过境出入界边缘
}

/** 单站对单次过境的指向参数 */
export interface Pointing {
  stationId: string;
  passId: string;
  band: string;
  aosT: number;
  losT: number;
  maxElDeg: number;
  azMinDeg: number;
  azMaxDeg: number;
}

export interface CoverageResult {
  /** coveredPerPass[p][i] : 第 p 次过境第 i 个采样是否被任一站覆盖 */
  coveredPerPass: boolean[][];
  /** ownerPerPass[p][i] : 覆盖该采样的站(取仰角最高者) */
  ownerPerPass: (string | null)[][];
  gaps: Gap[];
  pointings: Pointing[];
}

export interface Params {
  seed: string;
  count: number;
  spacingKm: number;
  diameterM: number;
  missionIndex: number;
}
