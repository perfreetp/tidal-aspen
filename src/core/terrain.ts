import { makeRng } from './rng.js';

export type HorizonMask = (azDeg: number) => number;

/**
 * 由站址位置确定性地生成地形遮蔽剖面(各方位地平仰角,度)。
 * 同一位置永远得到同一剖面 -> 布局可复现。
 */
export function maskFor(lat: number, lon: number): HorizonMask {
  const rng = makeRng(`mask:${lat.toFixed(4)}:${lon.toFixed(4)}`);
  const base = 1 + rng() * 4;
  // 三个方位谐波 + 一个偶发高遮蔽瓣(模拟山体)
  const h = [0, 1, 2].map(() => ({
    amp: 2 + rng() * 8,
    k: 1 + Math.floor(rng() * 3),
    ph: rng() * Math.PI * 2,
  }));
  const lobeAmp = rng() < 0.45 ? 8 + rng() * 18 : 0;
  const lobeAz = rng() * 360;
  const lobeWidth = 20 + rng() * 40;
  return (azDeg: number) => {
    const az = (azDeg * Math.PI) / 180;
    let m = base;
    for (const c of h) m += c.amp * (0.5 + 0.5 * Math.sin(c.k * az + c.ph));
    let d = Math.abs(((azDeg - lobeAz + 540) % 360) - 180);
    if (d < lobeWidth) m += lobeAmp * Math.cos((d / lobeWidth) * Math.PI * 0.5);
    return Math.min(35, Math.max(0, m));
  };
}

/** 遮蔽质量:方位上遮蔽角超过 15° 的比例,越大越差 */
export function blockageRatio(mask: HorizonMask): number {
  let bad = 0;
  const N = 72;
  for (let i = 0; i < N; i++) if (mask((i * 360) / N) > 15) bad++;
  return bad / N;
}
