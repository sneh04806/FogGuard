import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALERT_THRESHOLDS,
  calculateFogRisk,
  describeWmoWeatherCode,
  evaluateVisibilityAlert,
  formatVisibility,
  normalizeOpenMeteoPayload,
} from '../src/shared/fogLogic.js';

test('describeWmoWeatherCode and formatVisibility handle valid and missing values', () => {
  assert.equal(describeWmoWeatherCode(45), 'Fog');
  assert.equal(describeWmoWeatherCode(48), 'Depositing rime fog');
  assert.equal(describeWmoWeatherCode(null), 'Unavailable');

  assert.equal(formatVisibility(150), '150 m');
  assert.equal(formatVisibility(2400), '2.4 km');
  assert.equal(formatVisibility(undefined), 'Unavailable');
});

test('calculateFogRisk matches documented thresholds', () => {
  assert.equal(
    calculateFogRisk({
      visibilityMeters: 60,
      relativeHumidity: 95,
      windSpeedKmh: 3,
      weatherCode: 45,
    }).fogRisk,
    'Severe'
  );

  assert.equal(
    calculateFogRisk({
      visibilityMeters: 220,
      relativeHumidity: 88,
      windSpeedKmh: 6,
      weatherCode: 3,
    }).fogRisk,
    'High'
  );

  assert.equal(
    calculateFogRisk({
      visibilityMeters: 750,
      relativeHumidity: 80,
      windSpeedKmh: 10,
      weatherCode: 2,
    }).fogRisk,
    'Moderate'
  );

  assert.equal(
    calculateFogRisk({
      visibilityMeters: 3200,
      relativeHumidity: 55,
      windSpeedKmh: 14,
      weatherCode: 0,
    }).fogRisk,
    'Low'
  );
});

test('normalizeOpenMeteoPayload maps current + hourly visibility cleanly', () => {
  const record = normalizeOpenMeteoPayload({
    current: {
      time: '2026-12-17T06:15',
      temperature_2m: 6.4,
      relative_humidity_2m: 94.6,
      wind_speed_10m: 5.2,
      weather_code: 45,
    },
    hourly: {
      time: ['2026-12-17T05:00', '2026-12-17T06:00', '2026-12-17T07:00'],
      visibility: [200, 120, 400],
    },
  });

  assert.equal(record.status, 'live');
  assert.equal(record.isLive, true);
  assert.equal(record.temperature, '6°C');
  assert.equal(record.humidity, '95%');
  assert.equal(record.windSpeed, '5 km/h');
  assert.equal(record.visibility, '120 m');
  assert.equal(record.visibilityMeters, 120);
  assert.equal(record.condition, 'Fog');
  assert.equal(record.fogRisk, 'Severe');
});

test('evaluateVisibilityAlert uses default and custom thresholds without inventing data', () => {
  assert.equal(ALERT_THRESHOLDS.SEVERE_BELOW_METERS, 300);
  assert.equal(ALERT_THRESHOLDS.WARNING_BELOW_METERS, 1000);

  const severeDefault = evaluateVisibilityAlert({
    status: 'live',
    visibility: '250 m',
    visibilityMeters: 250,
    fogRisk: 'High',
  });
  assert.equal(severeDefault.severity, 'severe');
  assert.equal(severeDefault.colorTone, 'red');

  // With custom threshold (severeBelowMeters: 200), 250 m becomes warning instead of severe
  const warningCustom = evaluateVisibilityAlert(
    {
      status: 'live',
      visibility: '250 m',
      visibilityMeters: 250,
      fogRisk: 'High',
    },
    {
      thresholds: { severeBelowMeters: 200, warningBelowMeters: 800 },
    }
  );
  assert.equal(warningCustom.severity, 'warning');
  assert.equal(warningCustom.colorTone, 'orange');

  // Missing visibility never fabricates values
  const missingVis = evaluateVisibilityAlert({
    status: 'live',
    visibility: 'Unavailable',
    visibilityMeters: null,
    fogRisk: 'Low',
  });
  assert.equal(missingVis.severity, 'caution');
  assert.equal(missingVis.hasVisibility, false);

  // Error state stays explicit
  const errState = evaluateVisibilityAlert({
    status: 'error',
    errorMessage: 'Timeout',
  });
  assert.equal(errState.severity, 'error');
});
