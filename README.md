# 廊道方案叠合评审视图

SolidJS + Konva 实现的生态廊道方案叠合评审工具，把 **阻力面 / 关键廊道 / 缓冲区 / 人类干扰要素** 叠成半透明图层逐层评审。

## 启动

```bash
npm install
npm run dev        # 开发服务器
npm run build      # 生产构建（dist/）
npm run typecheck  # TypeScript 严格检查
npm run smoke      # 数据/几何/历史状态机冒烟测试（Node，无需浏览器）
```

## 八项功能与实现位置

| # | 功能 | 实现 |
|---|------|------|
| 1 | 四类独立图层、单独开关 | `StageManager` 为每层创建独立 Konva Layer + DOM canvas；`reviewStore.layers[id].visible` |
| 2 | 每层透明度滑杆、即时变透明不闪 | 透明度写 canvas 的 CSS `style.opacity`（GPU 合成，不触发 Konva 重绘）；`onInput` 实时更新、`onChange` 才记一步历史 |
| 3 | 每层配色切换、图例同步 | 阻力面重绘 ImageData 色带；廊道改线色/线宽；缓冲区重绘位图；`LegendPanel` 由同一份 store 派生 |
| 4 | 图层混合方式切换 | 每层独立 canvas 的 CSS `mix-blend-mode`（正片叠底/叠加/滤色/变暗/差值），可看出廊道穿高阻力区、缓冲区压干扰要素 |
| 5 | 蒙版擦除 + 笔划可调大小 | 缓冲区位图 `destination-out` 合成；笔划按**世界坐标**记录、半径按当前缩放换算，图层缩放/旋转后天然对齐 |
| 6 | 撤销/重做按笔划与每次调参回退 | 快照深拷贝图层状态 + 笔划数组；擦一笔一步、一次透明度操作一步（拖动合并）、配色/混合/开关各一步；Ctrl+Z / Ctrl+Y |
| 7 | 圈选区域分层统计 | 手绘多边形 → 折线裁剪长度、带状面采样面积、冲突段定位（含世界坐标锚点）、阻力均值、干扰命中 |
| 8 | 评审视角多存多切 | 保存图层配置 + 视口（缩放/平移/旋转），切换时 350 ms 缓动动画，便于汇报对比 |

## 架构

```
src/
├── data/
│   ├── mockData.ts      # 确定性随机生成阻力网格/廊道/缓冲区/干扰/居民点 + 冲突检测
│   ├── sampleData.ts    # 数据单例
│   └── schemes.ts       # 色带/线样/填充/混合模式预设
├── konva/
│   └── StageManager.ts  # Konva 舞台：图层、蒙版合成、视口变换、指针交互
├── store/
│   └── reviewStore.ts   # Solid Store：图层状态、笔划、历史快照、视角
├── lib/geometry.ts      # 点在多边形、折线裁剪、缓冲区面积、圈选统计
├── components/          # Toolbar / LayerPanel / LegendPanel / ViewpointPanel / StatsPopup / StageView
└── types.ts
```

### 关键设计决策

- **独立 canvas + CSS 合成**：每个逻辑层是一个 Konva Layer（独立 DOM canvas），透明度与混合模式走 CSS 而非 Konva 属性，滑杆拖动只动合成器，画面不闪；Konva 仅负责矢量绘制与拾取。
- **世界坐标蒙版**：擦除笔划记录在 1000×760 世界坐标系（1 单位 = 10 m），与图层同处一个变换 Group，缩放/旋转/平移自动对齐，无需重采样蒙版。
- **冲突前置检测**：廊道生成时即按重采样点检测高阻力段（阻力 ≥ 0.62）与干扰压覆段，渲染为红/橙虚线，圈选统计直接复用同一分段数据。
- **历史语义**：滑杆类连续交互在 `pointerup`/`change` 时合并为单步；快照包含笔划深拷贝，保证 redo 能完整还回被擦掉的蒙版。

## 数据说明

当前使用内置确定性模拟数据（固定随机种子，每次载入一致）。接入真实 GIS 数据时，替换 `src/data/mockData.ts` 的输出为 GeoJSON 解析结果（保持 `types.ts` 中的结构）即可，渲染与统计层无需改动。
