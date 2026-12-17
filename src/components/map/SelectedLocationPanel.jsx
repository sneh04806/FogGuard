import {
  FOG_RISK_COLORS,
  UNAVAILABLE_MARKER_STYLE,
} from '../../data/sampleFogMapData';
import { BellIcon, ShieldIcon, MapIcon } from '../Icons';

/*
  Displays live Open-Meteo weather readings (or sample/error/loading state)
  for whichever Indian city or town the user clicked or searched on the map.
*/
export default function SelectedLocationPanel({
  location,
  weather,
  isLoadingWeather,
  onRetryWeather,
  isSavedAlertCity = false,
  isSavingAlertCity = false,
  saveAlertFeedback = '',
  onSaveToAlerts,
}) {
  if (!location) {
    return (
      <div className="selected-location-panel is-empty">
        <div className="selected-panel-icon">
          <MapIcon size={20} />
        </div>
        <div>
          <h3 className="selected-panel-title">
            Search or Click Any Indian City or Town
          </h3>
          <p className="selected-panel-subtitle">
            Click any marker on the map or search any Indian city/town above to
            fetch live weather, visibility, and fog-risk assessment from
            Open-Meteo.
          </p>
        </div>
      </div>
    );
  }

  const hasWeather =
    weather &&
    (weather.status === 'live' || weather.status === 'sample') &&
    weather.fogRisk;

  const riskStyle = hasWeather
    ? FOG_RISK_COLORS[weather.fogRisk] || FOG_RISK_COLORS.Moderate
    : UNAVAILABLE_MARKER_STYLE;

  const sourceClass = isLoadingWeather
    ? 'is-loading'
    : weather?.isLive
    ? 'is-live'
    : weather?.status === 'sample'
    ? 'is-sample'
    : weather?.status === 'error'
    ? 'is-error'
    : 'is-unavailable';

  const sourceText = isLoadingWeather
    ? 'Fetching live weather from Open-Meteo...'
    : weather?.isLive
    ? weather.fromCache
      ? 'Live Weather • Open-Meteo (Cached)'
      : 'Live Weather • Open-Meteo API'
    : weather?.sourceLabel || 'Weather Data Unavailable';

  return (
    <div className="selected-location-panel">
      <div className="selected-panel-top">
        <div>
          <div className="selected-panel-badges">
            <span className={`data-source-pill ${sourceClass}`}>
              {sourceText}
            </span>
            <span className="osm-place-pill">
              OSM {location.placeType || 'location'}
            </span>
          </div>
          <h3 className="selected-panel-title">
            {location.city}, {location.state}
          </h3>
          <p className="selected-panel-coords">
            Coordinates: {location.coordinates[0].toFixed(3)}°N,{' '}
            {location.coordinates[1].toFixed(3)}°E
            {weather?.observedTime ? ` • Observed: ${weather.observedTime}` : ''}
          </p>
        </div>

        <div className="selected-panel-actions">
          {onSaveToAlerts && (
            <button
              type="button"
              className={`save-alert-city-btn ${
                isSavedAlertCity ? 'is-saved' : ''
              }`}
              onClick={() => onSaveToAlerts(location)}
              disabled={isSavedAlertCity || isSavingAlertCity}
            >
              <BellIcon size={14} />
              <span>
                {isSavingAlertCity
                  ? 'Saving...'
                  : isSavedAlertCity
                  ? '✓ Saved in Alert Cities'
                  : 'Save to My Alert Cities'}
              </span>
            </button>
          )}
          {weather?.isLive && !isLoadingWeather && (
            <button
              type="button"
              className="refresh-weather-btn"
              onClick={() => onRetryWeather(location)}
            >
              Refresh Live Data
            </button>
          )}
          <div
            className="selected-risk-pill"
            style={{
              backgroundColor: riskStyle.badgeBg,
              color: riskStyle.badgeText,
            }}
          >
            <ShieldIcon size={16} />
            <span>
              {isLoadingWeather
                ? 'Checking Risk...'
                : hasWeather
                ? `${weather.fogRisk} Fog Risk`
                : weather?.status === 'error'
                ? 'API Unavailable'
                : 'No Readings'}
            </span>
          </div>
        </div>
      </div>

      {saveAlertFeedback && (
        <p className="save-alert-feedback" role="status">
          {saveAlertFeedback}
        </p>
      )}

      {isLoadingWeather ? (
        <div className="selected-loading-box" role="status">
          <span className="panel-spinner" aria-hidden="true" />
          <span>
            Loading current temperature, humidity, wind speed, and hourly
            visibility for <strong>{location.city}</strong>...
          </span>
        </div>
      ) : weather?.status === 'error' ? (
        <div className="selected-error-box" role="alert">
          <div>
            <strong>Weather API Unavailable:</strong> {weather.errorMessage}
          </div>
          <button
            type="button"
            className="retry-weather-btn"
            onClick={() => onRetryWeather(location)}
          >
            Try Again
          </button>
        </div>
      ) : hasWeather ? (
        <div className="selected-metrics-row">
          <div className="selected-metric-box">
            <span className="selected-metric-label">Temperature</span>
            <strong className="selected-metric-val">
              {weather.temperature}
            </strong>
          </div>
          <div className="selected-metric-box">
            <span className="selected-metric-label">Humidity</span>
            <strong className="selected-metric-val">{weather.humidity}</strong>
          </div>
          <div className="selected-metric-box">
            <span className="selected-metric-label">Wind Speed</span>
            <strong className="selected-metric-val">
              {weather.windSpeed || 'Unavailable'}
            </strong>
          </div>
          <div className="selected-metric-box">
            <span className="selected-metric-label">Visibility</span>
            <strong className="selected-metric-val">
              {weather.visibility}
            </strong>
          </div>
          <div className="selected-metric-box">
            <span className="selected-metric-label">Condition</span>
            <strong className="selected-metric-val is-condition">
              {weather.condition || 'Unavailable'}
            </strong>
          </div>
          <div className="selected-metric-box is-advisory">
            <span className="selected-metric-label">
              Fog-Risk Guidance ({weather.fogRisk})
            </span>
            <p className="selected-metric-advisory">{weather.advisory}</p>
          </div>
        </div>
      ) : (
        <div className="selected-unavailable-box">
          <p>
            <strong>No readings loaded yet:</strong> Select{' '}
            <strong>{location.city}</strong> again to request live weather from
            Open-Meteo.
          </p>
        </div>
      )}
    </div>
  );
}
