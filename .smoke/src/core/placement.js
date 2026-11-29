import { centralAngleKm } from './geo.js';
import { makeRng } from './rng.js';
import { blockageRatio, maskFor } from './terrain.js';
/**
 * 程序化撒站:在候选区内按标称站间距做掷镖采样,
 * 避开地形遮蔽大的方位比例过高的位置。
 *
 * 确定性:布局是 (seed, spacingKm, region, 已锁定站集合) 的纯函数。
 * 锁定站作为既有障碍参与间距检查,自身永不移动;
 * 只改站数(间距不变)时,已生成的未锁站位置也保持不变,新站追加。
 */
export function placeStations(seedStr, count, spacingKm, region, locked) {
    const rng = makeRng(`place:${seedStr}`);
    const out = [...locked];
    const usedIds = new Set(locked.map((s) => s.id));
    let serial = 1;
    const nextId = () => {
        while (usedIds.has(`S${serial}`))
            serial++;
        const id = `S${serial}`;
        usedIds.add(id);
        return id;
    };
    let relax = 1; // 实在撒不下时逐步放宽间距
    let attempts = 0;
    while (out.length < count && attempts < 6000) {
        attempts++;
        if (attempts % 2000 === 0)
            relax *= 0.85;
        const lat = region.latMin + 1 + rng() * (region.latMax - region.latMin - 2);
        const lon = region.lonMin + 1 + rng() * (region.lonMax - region.lonMin - 2);
        // 标称间距 ±25% 抖动,布局更自然;间距滑杆改变 -> 接受判据改变 -> 布局重排
        const need = spacingKm * (0.75 + 0.5 * rng()) * relax;
        let ok = true;
        for (const s of out) {
            if (centralAngleKm(s, { lat, lon }) < need) {
                ok = false;
                break;
            }
        }
        if (!ok)
            continue;
        // 避开地形遮蔽大的方位:遮蔽剖面过差的位置重采
        if (blockageRatio(maskFor(lat, lon)) > 0.35)
            continue;
        out.push({ id: nextId(), lat, lon, locked: false });
    }
    return out;
}
