/*
  Map configuration and fog-risk color definitions.
  Note: Geographic coordinates live in indiaLocations.js (and OpenStreetMap Nominatim),
  while sample vs live weather readings live in weatherService.js.
*/

export const INDIA_MAP_CONFIG = {
  center: [22.5, 79.0],
  zoom: 5,
  minZoom: 4,
  maxZoom: 13,
};

export const FOG_RISK_COLORS = {
  Low: {
    label: 'Low',
    colorName: 'Green',
    fill: '#22c55e',
    stroke: '#15803d',
    badgeBg: '#dcfce7',
    badgeText: '#166534',
    description: 'Clear or light haze (> 1,000 m visibility)',
  },
  Moderate: {
    label: 'Moderate',
    colorName: 'Yellow',
    fill: '#eab308',
    stroke: '#a16207',
    badgeBg: '#fef9c3',
    badgeText: '#854d0e',
    description: 'Patchy morning mist (300 m - 1,000 m)',
  },
  High: {
    label: 'High',
    colorName: 'Orange',
    fill: '#f97316',
    stroke: '#c2410c',
    badgeBg: '#ffedd5',
    badgeText: '#9a3412',
    description: 'Dense highway fog (80 m - 300 m)',
  },
  Severe: {
    label: 'Severe',
    colorName: 'Red',
    fill: '#ef4444',
    stroke: '#b91c1c',
    badgeBg: '#fee2e2',
    badgeText: '#991b1b',
    description: 'Very low visibility (< 80 m)',
  },
};

export const UNAVAILABLE_MARKER_STYLE = {
  fill: '#cbd5e1',
  stroke: '#1b3b6f',
  badgeBg: '#e2e8f0',
  badgeText: '#334155',
};

export const FEATURED_SAMPLE_CITY_IDS = [
  'delhi',
  'lucknow',
  'chandigarh',
  'jaipur',
  'kanpur',
];
