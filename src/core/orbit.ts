import { EARTH_R_KM, DEG } from './geo.js';
import type { Mission, Pass, PassSample, Region } from './types.js';

const MU = 398600.4418; // km^3/s^2
const WE = 7.2921159e-5; // 地球自转角速度 rad/s

/** 预置任务轨道(圆轨道简化模型)与测控频段需求 */
export const MISSIONS: Mission[] = [
  { name: 'SSO-600 遥感', band: 'X', altitudeKm: 600, inclinationDeg: 97.8, raanDeg: 40, m0Deg: 0, theta0Deg: 0 },
  { name: 'LEO-45 通信', band: 'S', altitudeKm: 800, inclinationDeg: 45, raanDeg: 120, m0Deg: 90, theta0Deg: 30 },
  { name: 'LEO-98 数传', band: 'Ka', altitudeKm: 550, inclinationDeg: 98, raanDeg: 300, m0Deg: 180, theta0Deg: 200 },
];

/** 候选建站区(简化演示区域) */
export const REGION: Region = { latMin: 18, latMax: 50, lonMin: 85, lonMax: 130 };

export const SIM_SECONDS = 24 * 3600;
export const SAMPLE_STEP_S = 60;

/** 圆轨道 -> t 秒时的 ECEF 位置(km) */
export function ecefAt(m: Mission, t: number): [number, number, number] {
  const a = EARTH_R_KM + m.altitudeKm;
  const n = Math.sqrt(MU / (a * a * a));
  const M = m.m0Deg * DEG + n * t;
  const i = m.inclinationDeg * DEG;
  const O = m.raanDeg * DEG;
  const xp = a * Math.cos(M);
  const yp = a * Math.sin(M);
  const cosO = Math.cos(O), sinO = Math.sin(O);
  const cosi = Math.cos(i), sini = Math.sin(i);
  const x = cosO * xp - sinO * yp * cosi;
  const y = sinO * xp + cosO * yp * cosi;
  const z = yp * sini;
  const th = m.theta0Deg * DEG + WE * t;
  const c = Math.cos(th), s = Math.sin(th);
  return [x * c + y * s, -x * s + y * c, z];
}

export function subPoint(ecef: [number, number, number]): { lat: number; lon: number } {
  const [x, y, z] = ecef;
  const r = Math.sqrt(x * x + y * y + z * z);
  return { lat: Math.asin(z / r) / DEG, lon: Math.atan2(y, x) / DEG };
}

function inRegion(lat: number, lon: number, r: Region, marginDeg: number): boolean {
  return (
    lat >= r.latMin - marginDeg && lat <= r.latMax + marginDeg &&
    lon >= r.lonMin - marginDeg && lon <= r.lonMax + marginDeg
  );
}

/** 按任务轨道生成 24h 内经过候选区上空的过境序列(含频段需求) */
export function generatePasses(m: Mission, region: Region = REGION): Pass[] {
  const samples: PassSample[] = [];
  for (let t = 0; t <= SIM_SECONDS; t += SAMPLE_STEP_S) {
    const sp = subPoint(ecefAt(m, t));
    samples.push({ t, lat: sp.lat, lon: sp.lon });
  }
  const passes: Pass[] = [];
  let cur: PassSample[] = [];
  const margin = 15;
  for (const s of samples) {
    if (inRegion(s.lat, s.lon, region, margin)) {
      cur.push(s);
    } else if (cur.length) {
      if (cur.length >= 4) {
        const id = `P${passes.length + 1}`;
        passes.push({
          id, orbit: m.name, band: m.band,
          startT: cur[0].t, endT: cur[cur.length - 1].t,
          samples: cur,
        });
      }
      cur = [];
    }
  }
  if (cur.length >= 4) {
    passes.push({
      id: `P${passes.length + 1}`, orbit: m.name, band: m.band,
      startT: cur[0].t, endT: cur[cur.length - 1].t, samples: cur,
    });
  }
  return passes;
}
