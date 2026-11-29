import { formatT } from './geo.js';
import { minElevationDeg } from './coverage.js';
import { MISSIONS } from './orbit.js';
import type { AppState } from './store.js';

/** 站址表 CSV */
export function stationsCsv(s: AppState): string {
  const band = MISSIONS[s.params.missionIndex].band;
  const minEl = minElevationDeg(s.params.diameterM, band);
  const rows = [
    'station_id,lat_deg,lon_deg,locked,min_elev_deg,band,antenna_m',
    ...s.stations.map((st) =>
      [
        st.id,
        st.lat.toFixed(4),
        st.lon.toFixed(4),
        st.locked ? '1' : '0',
        minEl.toFixed(1),
        band,
        s.params.diameterM,
      ].join(',')
    ),
  ];
  return rows.join('\n');
}

/** 指向参数表 CSV(每站每次过境 AOS/LOS/最大仰角/方位范围) */
export function pointingCsv(s: AppState): string {
  const rows = [
    'station_id,pass_id,band,aos,los,max_el_deg,az_min_deg,az_max_deg',
    ...s.coverage.pointings.map((p) =>
      [
        p.stationId,
        p.passId,
        p.band,
        formatT(p.aosT),
        formatT(p.losT),
        p.maxElDeg.toFixed(1),
        p.azMinDeg.toFixed(1),
        p.azMaxDeg.toFixed(1),
      ].join(',')
    ),
  ];
  return rows.join('\n');
}

/** 完整草案 JSON(站址 + 指向 + 空隙 + 参数,供建设/运控) */
export function draftJson(s: AppState): string {
  return JSON.stringify(
    {
      meta: {
        seed: s.params.seed,
        mission: MISSIONS[s.params.missionIndex].name,
        band: MISSIONS[s.params.missionIndex].band,
        antennaM: s.params.diameterM,
        spacingKm: s.params.spacingKm,
        generatedStations: s.stations.length,
      },
      stations: s.stations,
      pointings: s.coverage.pointings,
      gaps: s.coverage.gaps,
    },
    null,
    2
  );
}

export function download(filename: string, content: string, mime = 'text/plain') {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
