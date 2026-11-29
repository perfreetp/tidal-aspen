import type { LatLon } from './types.js';

export const EARTH_R_KM = 6371;
export const DEG = Math.PI / 180;

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** 经纬度 -> 地固系单位向量(乘半径得 ECEF,km) */
export function llToEcef(latDeg: number, lonDeg: number, rKm = 1): [number, number, number] {
  const lat = latDeg * DEG;
  const lon = lonDeg * DEG;
  const c = Math.cos(lat);
  return [rKm * c * Math.cos(lon), rKm * c * Math.sin(lon), rKm * Math.sin(lat)];
}

/** 两点大圆角距(度) */
export function centralAngleDeg(a: LatLon, b: LatLon): number {
  const la1 = a.lat * DEG, la2 = b.lat * DEG;
  const dLa = la2 - la1;
  const dLo = (b.lon - a.lon) * DEG;
  const h =
    Math.sin(dLa / 2) ** 2 +
    Math.cos(la1) * Math.cos(la2) * Math.sin(dLo / 2) ** 2;
  return 2 * Math.asin(Math.min(1, Math.sqrt(h))) / DEG;
}

export function centralAngleKm(a: LatLon, b: LatLon): number {
  return centralAngleDeg(a, b) * DEG * EARTH_R_KM;
}

/** 从 a 指向 b 的方位角(度,北起顺时针) */
export function bearingDeg(a: LatLon, b: LatLon): number {
  const la1 = a.lat * DEG, la2 = b.lat * DEG;
  const dLo = (b.lon - a.lon) * DEG;
  const y = Math.sin(dLo) * Math.cos(la2);
  const x = Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(dLo);
  return (Math.atan2(y, x) / DEG + 360) % 360;
}

/** 站址看卫星(ECEF,km)的仰角/方位角/斜距 */
export function elevAz(
  station: LatLon,
  satEcefKm: [number, number, number]
): { el: number; az: number; range: number } {
  const [sx, sy, sz] = llToEcef(station.lat, station.lon, EARTH_R_KM);
  const dx = satEcefKm[0] - sx;
  const dy = satEcefKm[1] - sy;
  const dz = satEcefKm[2] - sz;
  const lat = station.lat * DEG, lon = station.lon * DEG;
  const sLat = Math.sin(lat), cLat = Math.cos(lat);
  const sLon = Math.sin(lon), cLon = Math.cos(lon);
  // ENU 基
  const east = dx * -sLon + dy * cLon;
  const north = dx * -sLat * cLon + dy * -sLat * sLon + dz * cLat;
  const up = dx * cLat * cLon + dy * cLat * sLon + dz * sLat;
  const range = Math.sqrt(east * east + north * north + up * up);
  const el = Math.asin(clamp(up / range, -1, 1)) / DEG;
  const az = (Math.atan2(east, north) / DEG + 360) % 360;
  return { el, az, range };
}

/** 由轨道高度与最低仰角求几何覆盖中心角(度) */
export function coverageAngleDeg(altKm: number, minElDeg: number): number {
  const e = minElDeg * DEG;
  const ratio = (EARTH_R_KM / (EARTH_R_KM + altKm)) * Math.cos(e);
  return Math.acos(clamp(ratio, -1, 1)) / DEG - minElDeg;
}

export function formatT(tSec: number): string {
  const s = Math.floor(tSec % 60);
  const m = Math.floor((tSec / 60) % 60);
  const h = Math.floor(tSec / 3600);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
