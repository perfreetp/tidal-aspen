import type {
  BlendMode,
  BufferScheme,
  CorridorScheme,
  DisturbanceScheme,
  LayerId,
  ResistanceScheme,
} from '../types';

/** 阻力面色带：低阻力 → 高阻力 */
export const RESISTANCE_SCHEMES: ResistanceScheme[] = [
  {
    id: 'res-terrain',
    name: '地形色带（绿—黄—红）',
    stops: ['#1a9850', '#91cf60', '#d9ef8b', '#fee08b', '#fc8d59', '#d73027'],
  },
  {
    id: 'res-viridis',
    name: 'Viridis 感知色带',
    stops: ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'],
  },
  {
    id: 'res-grayscale',
    name: '灰度分级',
    stops: ['#f7f7f7', '#cccccc', '#969696', '#636363', '#252525'],
  },
  {
    id: 'res-heat',
    name: '热力色带（蓝—红）',
    stops: ['#2c7bb6', '#abd9e9', '#ffffbf', '#fdae61', '#d7191c'],
  },
];

export const CORRIDOR_SCHEMES: CorridorScheme[] = [
  { id: 'cor-indigo', name: '靛蓝实线 · 4', color: '#3b4fe4', width: 4 },
  { id: 'cor-teal', name: '青绿实线 · 5', color: '#0f9b8e', width: 5 },
  { id: 'cor-magenta', name: '品红实线 · 3', color: '#c218a0', width: 3 },
  { id: 'cor-amber', name: '琥珀实线 · 6', color: '#e08600', width: 6 },
];

export const BUFFER_SCHEMES: BufferScheme[] = [
  { id: 'buf-blue', name: '海蓝填充', fill: '#4f8fdd' },
  { id: 'buf-violet', name: '紫罗兰填充', fill: '#8a63d2' },
  { id: 'buf-teal', name: '湖绿填充', fill: '#2bb3a3' },
  { id: 'buf-orange', name: '橙棕填充', fill: '#dd8452' },
];

export const DISTURBANCE_SCHEMES: DisturbanceScheme[] = [
  { id: 'dis-crimson', name: '警示红', color: '#b3261e' },
  { id: 'dis-slate', name: '深岩灰', color: '#44495d' },
  { id: 'dis-olive', name: '土褐', color: '#7a5c1e' },
];

export const BLEND_MODES: Array<{ id: BlendMode; name: string; css: string }> = [
  { id: 'normal', name: '正常', css: 'normal' },
  { id: 'multiply', name: '正片叠底', css: 'multiply' },
  { id: 'overlay', name: '叠加', css: 'overlay' },
  { id: 'screen', name: '滤色', css: 'screen' },
  { id: 'darken', name: '变暗', css: 'darken' },
  { id: 'difference', name: '差值', css: 'difference' },
];

export function blendToCss(blend: BlendMode): string {
  return BLEND_MODES.find((b) => b.id === blend)?.css ?? 'normal';
}

export const LAYER_META: Record<LayerId, { name: string; hint: string }> = {
  resistance: { name: '阻力面', hint: '按阻力值栅格着色' },
  corridor: { name: '关键廊道', hint: '折线 + 冲突段高亮' },
  buffer: { name: '缓冲区', hint: '廊道两侧 350 m 带状面' },
  disturbance: { name: '人类干扰要素', hint: '公路 / 矿区 / 农田 / 居民点' },
};

export const LAYER_ORDER: LayerId[] = ['resistance', 'disturbance', 'buffer', 'corridor'];

export function getScheme(schemeId: string) {
  const all = [
    ...RESISTANCE_SCHEMES,
    ...CORRIDOR_SCHEMES,
    ...BUFFER_SCHEMES,
    ...DISTURBANCE_SCHEMES,
  ];
  return all.find((s) => s.id === schemeId);
}
