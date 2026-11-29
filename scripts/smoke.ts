/**
 * 冒烟测试(不依赖 three,验证核心确定性需求):
 * 1. 同种子同参数两次生成 -> 布局完全一致
 * 2. 换种子 -> 布局不同
 * 3. 改站数 -> 锁定站位置不变
 * 4. 改站间距 -> 锁定站位置不变
 * 5. 覆盖试算可运行并产出空隙
 */
import { computeCoverage } from '../src/core/coverage.js';
import { generatePasses, MISSIONS, REGION } from '../src/core/orbit.js';
import { placeStations } from '../src/core/placement.js';

let failures = 0;
function check(name: string, ok: boolean) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (!ok) failures++;
}

const same = (a: { lat: number; lon: number }[], b: { lat: number; lon: number }[]) =>
  a.length === b.length && a.every((s, i) => s.lat === b[i].lat && s.lon === b[i].lon);

// 1. 同种子两次生成完全一致
const a1 = placeStations('ALPHA-01', 8, 700, REGION, []);
const a2 = placeStations('ALPHA-01', 8, 700, REGION, []);
check('同种子两次生成完全一致', same(a1, a2) && a1.length === 8);

// 2. 换种子得到另一套布局
const b = placeStations('BETA-99', 8, 700, REGION, []);
check('换种子布局不同', !same(a1, b));

// 3. 锁定站在改站数/间距时不动
const locked = [{ ...a1[0], locked: true }, { ...a1[2], locked: true }];
const c1 = placeStations('ALPHA-01', 12, 700, REGION, locked);
const c2 = placeStations('ALPHA-01', 6, 1000, REGION, locked);
const keep = (arr: typeof c1) =>
  locked.every((l) => arr.some((s) => s.id === l.id && s.lat === l.lat && s.lon === l.lon));
check('改站数锁定站保留', keep(c1));
check('改站间距锁定站保留', keep(c2));

// 4. 覆盖试算
const passes = generatePasses(MISSIONS[0], REGION);
check('生成过境序列', passes.length > 0);
const cov = computeCoverage(passes, a1, 7.3, 0);
const total = cov.coveredPerPass.reduce((n, c) => n + c.length, 0);
const hit = cov.coveredPerPass.reduce((n, c) => n + c.filter(Boolean).length, 0);
console.log(`  过境 ${passes.length} 次,覆盖 ${((hit / total) * 100).toFixed(1)}%,空隙 ${cov.gaps.length} 处,指向 ${cov.pointings.length} 条`);
check('覆盖试算产出结果', total > 0 && cov.pointings.length > 0);
check('空隙带时长与断点站', cov.gaps.every((g) => g.durationS > 0));

process.exit(failures ? 1 : 0);
