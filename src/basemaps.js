// Token-free raster basemaps and optional overlays.
// Imagery basemaps are used (rather than vector street maps) so that the only
// administrative lines on screen are the district and state boundaries bundled
// with this app, which follow the Survey of India / LGD depiction of India.

const GIBS = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best';

export const BASEMAPS = {
  blackmarble: {
    label: 'NASA Black Marble (night lights)',
    tiles: [`${GIBS}/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png`],
    maxzoom: 8,
    attribution: 'Imagery: NASA EOSDIS GIBS / VIIRS Black Marble',
  },
  bluemarble: {
    label: 'NASA Blue Marble (relief)',
    tiles: [`${GIBS}/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg`],
    maxzoom: 8,
    attribution: 'Imagery: NASA EOSDIS GIBS / Blue Marble',
  },
  modis: {
    label: 'NASA MODIS true colour',
    tiles: [`${GIBS}/MODIS_Terra_CorrectedReflectance_TrueColor/default/2024-11-15/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`],
    maxzoom: 9,
    attribution: 'Imagery: NASA EOSDIS GIBS / MODIS Terra',
  },
  esri: {
    label: 'Esri World Imagery',
    tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
    maxzoom: 18,
    attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
  },
  none: { label: 'Plain (no imagery)', tiles: null, attribution: '' },
};

// Optional overlays. Each is only offered when it has a URL.
export const OVERLAYS = [
  {
    id: 'ndvi',
    label: 'NASA MODIS vegetation (NDVI)',
    note: 'Monthly NDVI from NASA GIBS. A proxy for green cover alongside FSI forest data.',
    tiles: [`${GIBS}/MODIS_Terra_NDVI_Monthly/default/2024-06-01/GoogleMapsCompatible_Level9/{z}/{y}/{x}.png`],
    maxzoom: 9,
    attribution: 'NDVI: NASA EOSDIS GIBS / MODIS',
  },
  {
    id: 'gee',
    label: 'Google Earth Engine layer',
    note: 'Tile URL exported from Earth Engine (set VITE_GEE_TILE_URL at build time).',
    tiles: import.meta.env.VITE_GEE_TILE_URL ? [import.meta.env.VITE_GEE_TILE_URL] : null,
    maxzoom: 14,
    attribution: 'Google Earth Engine',
  },
  {
    id: 'bhuvan',
    label: 'ISRO Bhuvan WMS layer',
    note: 'Bhuvan (NRSC) WMS, e.g. land use / land cover (set VITE_BHUVAN_WMS_URL at build time).',
    tiles: import.meta.env.VITE_BHUVAN_WMS_URL ? [import.meta.env.VITE_BHUVAN_WMS_URL] : null,
    maxzoom: 14,
    attribution: 'Bhuvan, NRSC/ISRO',
  },
];

export function buildStyle(basemapKey) {
  const b = BASEMAPS[basemapKey];
  const style = {
    version: 8,
    projection: { type: 'mercator' },
    sources: {},
    layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#060b14' } }],
  };
  if (b.tiles) {
    style.sources.base = { type: 'raster', tiles: b.tiles, tileSize: 256, maxzoom: b.maxzoom, attribution: b.attribution };
    style.layers.push({
      id: 'base', type: 'raster', source: 'base',
      paint: { 'raster-opacity': basemapKey === 'blackmarble' ? 0.95 : 0.75, 'raster-saturation': -0.25, 'raster-brightness-max': 0.8 },
    });
  }
  return style;
}
