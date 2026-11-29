/** 逻辑图层标识 */
export type LayerId = 'resistance' | 'corridor' | 'buffer' | 'disturbance';

/** 图层混合方式（映射 CSS mix-blend-mode / Konva globalCompositeOperation） */
export type BlendMode = 'normal' | 'multiply' | 'overlay' | 'screen' | 'darken' | 'difference';

/** 世界坐标点（1 世界单位 = 10 m） */
export interface Pt {
  x: number;
  y: number;
}

/** 阻力值色带方案 */
export interface ResistanceScheme {
  id: string;
  name: string;
  /** 从低阻力到高阻力的色标 */
  stops: string[];
}

/** 廊道样式方案 */
export interface CorridorScheme {
  id: string;
  name: string;
  color: string;
  width: number;
}

/** 缓冲区填充方案 */
export interface BufferScheme {
  id: string;
  name: string;
  fill: string;
}

/** 干扰要素样式方案 */
export interface DisturbanceScheme {
  id: string;
  name: string;
  color: string;
}

export type AnyScheme = ResistanceScheme | CorridorScheme | BufferScheme | DisturbanceScheme;

/** 单层可配置状态 */
export interface LayerState {
  visible: boolean;
  opacity: number; // 0..1
  blend: BlendMode;
  schemeId: string;
}

/** 廊道冲突段 */
export interface ConflictSegment {
  id: string;
  type: 'high-resistance' | 'disturbance';
  /** 沿廊道的采样折线（世界坐标） */
  points: Pt[];
  lengthM: number;
  /** 关联要素说明 */
  target: string;
}

/** 廊道 */
export interface Corridor {
  id: string;
  name: string;
  points: Pt[];
  lengthM: number;
  conflicts: ConflictSegment[];
}

/** 缓冲区（廊道两侧缓冲带，中心线同廊道） */
export interface BufferZone {
  corridorId: string;
  center: Pt[];
  halfWidth: number; // 世界单位
  areaM2: number;
  /** 与居民点重叠、待擦除的区域（世界坐标圆） */
  settlementOverlaps: { center: Pt; radius: number; settlementName: string }[];
}

/** 人类干扰要素 */
export interface Disturbance {
  id: string;
  name: string;
  kind: 'road' | 'mine' | 'farm' | 'settlement';
  /** road 用折线，其余用质心 + 半径的圆表达 */
  line?: Pt[];
  center?: Pt;
  radius?: number;
}

/** 居民点（蒙版擦除参照，独立于干扰要素开关显示） */
export interface Settlement {
  id: string;
  name: string;
  center: Pt;
  radius: number;
}

/** 阻力面网格 */
export interface ResistanceGrid {
  cols: number;
  rows: number;
  cell: number; // 每格世界单位
  originX: number;
  originY: number;
  min: number;
  max: number;
  /** 行优先，长度 cols*rows，值域 0..1（归一化阻力） */
  values: Float32Array;
}

/** 蒙版擦除笔划（世界坐标，随图层变换天然对齐） */
export interface EraseStroke {
  id: number;
  points: Pt[];
  radius: number; // 世界单位
}

/** 历史快照 —— 按“一步操作”回退，蒙版笔划整体深拷贝，保证 redo 可完整还原 */
export interface Snapshot {
  label: string;
  layers: Record<LayerId, LayerState>;
  strokes: EraseStroke[];
}

/** 评审视角（只保存视觉配置与视口，不含蒙版） */
export interface Viewpoint {
  id: string;
  name: string;
  createdAt: number;
  layers: Record<LayerId, LayerState>;
  viewport: { scale: number; x: number; y: number; rotationDeg: number };
}

/** 圈选区域的分层统计 */
export interface SelectionStats {
  areaM2: number;
  corridorLengthM: number;
  corridorHits: { name: string; lengthM: number }[];
  bufferAreaM2: number;
  bufferHits: { corridorId: string; areaM2: number }[];
  conflicts: { corridor: string; type: ConflictSegment['type']; target: string; lengthM: number; anchor: Pt }[];
  resistanceAvg: number;
  disturbanceHits: string[];
}
