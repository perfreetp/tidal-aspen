import { centralAngleDeg, elevAz } from './geo.js';
import { ecefAt, MISSIONS, SAMPLE_STEP_S } from './orbit.js';
import { maskFor } from './terrain.js';
/** 天线口径 -> 视场半角(度)。口径越大可跟踪仰角越低、视场越宽 */
export function fovHalfAngleDeg(diameterM, band) {
    const base = diameterM >= 13 ? 18 : diameterM >= 7 ? 14 : 10;
    const bandAdj = band === 'Ka' ? -2 : band === 'S' ? 1 : 0;
    return base + bandAdj;
}
/** 天线口径 -> 最低工作仰角(度),用于导出参数 */
export function minElevationDeg(diameterM, band) {
    const base = diameterM >= 13 ? 5 : diameterM >= 7 ? 7 : 10;
    const bandAdj = band === 'Ka' ? 3 : band === 'X' ? 1 : 0;
    return base + bandAdj;
}
/**
 * 覆盖试算:逐过境逐采样判断是否有站可见
 * (星下点角距 <= 视场半角 且 仰角高于该方位地形遮蔽),
 * 并统计覆盖空隙与单站指向参数。
 */
export function computeCoverage(passes, stations, diameterM, missionIndex) {
    const mission = MISSIONS[missionIndex];
    const fov = fovHalfAngleDeg(diameterM, mission.band);
    const masks = stations.map((s) => maskFor(s.lat, s.lon));
    const coveredPerPass = [];
    const ownerPerPass = [];
    const gaps = [];
    const pointings = [];
    // 每站每过境的连续负责区间 -> 指向参数
    const runs = [];
    passes.forEach((pass, p) => {
        const cov = [];
        const own = [];
        pass.samples.forEach((smp) => {
            const sat = ecefAt(mission, smp.t);
            let bestEl = -Infinity;
            let bestIdx = -1;
            for (let k = 0; k < stations.length; k++) {
                const st = stations[k];
                if (centralAngleDeg(st, smp) > fov)
                    continue;
                const { el, az } = elevAz(st, sat);
                if (el < masks[k](az))
                    continue; // 地形遮蔽
                if (el > bestEl) {
                    bestEl = el;
                    bestIdx = k;
                }
            }
            cov.push(bestIdx >= 0);
            own.push(bestIdx >= 0 ? stations[bestIdx].id : null);
            if (bestIdx >= 0) {
                const last = runs[runs.length - 1];
                if (last && last.stationIdx === bestIdx && last.passIdx === p && last.i1 === cov.length - 2) {
                    last.i1 = cov.length - 1;
                }
                else {
                    runs.push({ stationIdx: bestIdx, passIdx: p, i0: cov.length - 1, i1: cov.length - 1 });
                }
            }
        });
        coveredPerPass.push(cov);
        ownerPerPass.push(own);
        // 空隙 = 未覆盖的连续采样段
        let i = 0;
        while (i < cov.length) {
            if (cov[i]) {
                i++;
                continue;
            }
            let j = i;
            while (j + 1 < cov.length && !cov[j + 1])
                j++;
            const startT = pass.samples[i].t;
            const endT = pass.samples[j].t;
            const midSmp = pass.samples[Math.floor((i + j) / 2)];
            const edge = i === 0 || j === cov.length - 1;
            gaps.push({
                id: `G${gaps.length + 1}`,
                passId: pass.id,
                band: pass.band,
                startT,
                endT,
                durationS: endT - startT + SAMPLE_STEP_S,
                mid: { lat: midSmp.lat, lon: midSmp.lon },
                beforeStation: i > 0 ? own[i - 1] : null,
                afterStation: j < cov.length - 1 ? own[j + 1] : null,
                edge,
            });
            i = j + 1;
        }
    });
    for (const r of runs) {
        const pass = passes[r.passIdx];
        const st = stations[r.stationIdx];
        let maxEl = -Infinity;
        let azMin = Infinity;
        let azMax = -Infinity;
        for (let i = r.i0; i <= r.i1; i++) {
            const smp = pass.samples[i];
            const { el, az } = elevAz(st, ecefAt(mission, smp.t));
            if (el > maxEl)
                maxEl = el;
            if (az < azMin)
                azMin = az;
            if (az > azMax)
                azMax = az;
        }
        pointings.push({
            stationId: st.id,
            passId: pass.id,
            band: pass.band,
            aosT: pass.samples[r.i0].t,
            losT: pass.samples[r.i1].t,
            maxElDeg: maxEl,
            azMinDeg: azMin,
            azMaxDeg: azMax,
        });
    }
    return { coveredPerPass, ownerPerPass, gaps, pointings };
}
