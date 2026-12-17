/*
  Default monitored cities and user alert preferences.
  Matches the frontend defaults in weatherAlertService.js and indiaLocations.js.
*/

import { ALERT_THRESHOLDS } from '../shared/fogLogic.js';

export const DEFAULT_MONITORED_CITIES = [
  {
    cityId: 'delhi',
    city: 'Delhi',
    state: 'NCT Delhi',
    coordinates: [28.6139, 77.209],
    tier: 'major',
    placeType: 'city',
  },
  {
    cityId: 'lucknow',
    city: 'Lucknow',
    state: 'Uttar Pradesh',
    coordinates: [26.8467, 80.9462],
    tier: 'major',
    placeType: 'city',
  },
  {
    cityId: 'chandigarh',
    city: 'Chandigarh',
    state: 'Chandigarh',
    coordinates: [30.7333, 76.7794],
    tier: 'major',
    placeType: 'city',
  },
  {
    cityId: 'jaipur',
    city: 'Jaipur',
    state: 'Rajasthan',
    coordinates: [26.9124, 75.7873],
    tier: 'major',
    placeType: 'city',
  },
];

export const DEFAULT_ALERT_PREFERENCES = {
  severeBelowMeters: ALERT_THRESHOLDS.SEVERE_BELOW_METERS,
  warningBelowMeters: ALERT_THRESHOLDS.WARNING_BELOW_METERS,
  defaultFilter: 'all',
  autoRefreshEnabled: true,
};
