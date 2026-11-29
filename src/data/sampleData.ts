import {
  buildBuffers,
  buildCorridors,
  buildDisturbances,
  buildResistance,
  buildSettlements,
} from './mockData';

const grid = buildResistance();
const disturbances = buildDisturbances();
const settlements = buildSettlements();
const corridors = buildCorridors(grid, disturbances);
const buffers = buildBuffers(corridors, settlements);

export const sampleData = {
  grid,
  disturbances,
  settlements,
  corridors,
  buffers,
};
