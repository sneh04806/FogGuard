/*
  Homepage featured city definitions and shared risk-level/feature metadata.
  NOTE: Featured homepage cities come from `indiaLocations.js` and fetch real
  weather readings from Open-Meteo via `weatherService.js`.
*/

import { INDIA_LOCATIONS } from './indiaLocations.js';

export const FEATURED_HOME_CITY_IDS = [
  'delhi',
  'agra',
  'jaipur',
  'lucknow',
];

export function getFeaturedHomeCities() {
  return FEATURED_HOME_CITY_IDS.map((id) =>
    INDIA_LOCATIONS.find((loc) => loc.id === id)
  ).filter(Boolean);
}

export const RISK_LEVELS = [
  {
    level: 'Low',
    range: '> 1,000 m visibility',
    colorClass: 'risk-low',
  },
  {
    level: 'Moderate',
    range: '300 m - 1,000 m',
    colorClass: 'risk-moderate',
  },
  {
    level: 'High',
    range: '80 m - 300 m',
    colorClass: 'risk-high',
  },
  {
    level: 'Severe',
    range: '< 80 m visibility',
    colorClass: 'risk-severe',
  },
];

export const FEATURES_DATA = [
  {
    id: 'live-fog-map',
    icon: 'map',
    title: 'Live Fog Map',
    tag: 'Spatial Visibility',
    description:
      'View color-coded fog density zones across highways and city outskirts so you can spot low-visibility pockets before starting your trip.',
  },
  {
    id: 'smart-route-safety',
    icon: 'route',
    title: 'Smart Route Safety',
    tag: 'Safer Corridors',
    description:
      'Compare winter travel corridors with clear safety scores, speed guidance, and rest-stop suggestions tailored to current fog severity.',
  },
  {
    id: 'real-time-alerts',
    icon: 'bell',
    title: 'Real-time Weather Alerts',
    tag: 'Early Warnings',
    description:
      'Receive timely notifications when temperature drops, humidity spikes, or sudden dense fog forms along your saved daily commute.',
  },
];
