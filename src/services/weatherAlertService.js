/*
  Real-Time Weather Alerts Service
  - Reuses live Open-Meteo weather readings from `weatherService.js`.
  - Evaluates prototype visibility-based fog alert rules without fabricating
    missing sensor values or hiding API errors.

  PROTOTYPE ALERT THRESHOLDS (Demonstration rules, not certified road-safety standards):
  - Below 300 m visibility  -> Severe Fog Warning (Red)
  - Below 1,000 m visibility -> Fog Warning (Orange)
  - Above / at 1,000 m visibility -> No visibility-based fog alert
    (flagged Yellow if elevated mist watch or visibility sensor is missing)
*/

import {
  ALERT_THRESHOLDS,
  evaluateVisibilityAlert,
} from '../../backend/src/shared/fogLogic.js';
import { INDIA_LOCATIONS } from '../data/indiaLocations.js';
import {
  fetchLocationWeather,
  getWeatherSnapshot,
} from './weatherService.js';

export { ALERT_THRESHOLDS, evaluateVisibilityAlert };

export const DEFAULT_ALERT_CITY_IDS = [
  'delhi',
  'lucknow',
  'chandigarh',
  'jaipur',
];

export const QUICK_ALERT_CITY_IDS = [
  'amritsar',
  'agra',
  'kanpur',
  'varanasi',
  'patna',
  'shimla',
  'mumbai',
  'bengaluru',
];

export const ALERT_RULE_LEGEND = [
  {
    id: 'severe',
    tone: 'red',
    label: 'Severe Fog Warning',
    rule: 'Visibility < 300 m',
    description: 'Prototype critical alert for very dense fog.',
  },
  {
    id: 'warning',
    tone: 'orange',
    label: 'Fog Warning',
    rule: 'Visibility 300 m – 999 m',
    description: 'Prototype warning for reduced visibility under 1,000 m.',
  },
  {
    id: 'caution',
    tone: 'yellow',
    label: 'Mist Watch / Missing Data',
    rule: '>= 1,000 m with mist risk or missing visibility',
    description: 'Atmospheric caution or unverified visibility sensor.',
  },
  {
    id: 'clear',
    tone: 'clear',
    label: 'No Visibility Alert',
    rule: 'Visibility >= 1,000 m (Low risk)',
    description: 'No visibility-based fog alert triggered.',
  },
];

/**
 * Returns the initial default list of Indian cities for alert monitoring.
 */
export function getDefaultMonitoredCities() {
  return DEFAULT_ALERT_CITY_IDS.map((id) =>
    INDIA_LOCATIONS.find((loc) => loc.id === id)
  ).filter(Boolean);
}

/**
 * Returns popular Indian cities for one-click quick adding.
 */
export function getQuickAlertCities() {
  return QUICK_ALERT_CITY_IDS.map((id) =>
    INDIA_LOCATIONS.find((loc) => loc.id === id)
  ).filter(Boolean);
}

/**
 * Formats an observation or fetch timestamp safely for display.
 */
export function formatAlertTimestamp({
  observedTime,
  checkedAtIso,
  status,
} = {}) {
  if (status === 'sample') {
    return 'Static sample snapshot (not live)';
  }

  const formatTimePart = (isoString, includeDate) => {
    if (!isoString) return null;
    const parsed = new Date(isoString);
    if (Number.isNaN(parsed.getTime())) {
      return isoString;
    }
    if (includeDate) {
      return new Intl.DateTimeFormat('en-IN', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(parsed);
    }
    return new Intl.DateTimeFormat('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(parsed);
  };

  if (status === 'error' || status === 'unavailable') {
    const attemptStr = formatTimePart(checkedAtIso, false);
    return attemptStr ? `Last attempt: ${attemptStr}` : 'Not fetched yet';
  }

  const observedStr = formatTimePart(observedTime, true);
  const checkedStr = formatTimePart(checkedAtIso, false);

  if (observedStr && checkedStr) {
    return `Observed ${observedStr} • Checked ${checkedStr}`;
  }
  if (observedStr) {
    return `Observed ${observedStr}`;
  }
  if (checkedStr) {
    return `Checked ${checkedStr}`;
  }
  return 'Timestamp unavailable';
}

/**
 * Fetches live Open-Meteo weather for a monitored city and attaches fetch metadata.
 */
export async function fetchCityAlertWeather(location, { forceRefresh = false } = {}) {
  const weather = await fetchLocationWeather(location, { forceRefresh });
  return {
    weather,
    checkedAtIso: new Date().toISOString(),
  };
}

/**
 * Returns static sample snapshot for explicit sample-preview mode only.
 */
export function getCitySampleAlertWeather(location) {
  return {
    weather: getWeatherSnapshot(location),
    checkedAtIso: null,
  };
}
