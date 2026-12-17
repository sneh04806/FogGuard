import { useEffect, useRef } from 'react';
import { CircleMarker, Popup } from 'react-leaflet';
import {
  FOG_RISK_COLORS,
  UNAVAILABLE_MARKER_STYLE,
} from '../../data/sampleFogMapData';

/*
  Reusable map marker for any Indian city or town.
  - Uses Green/Yellow/Orange/Red when live or sample fog-risk readings exist.
  - Uses an outlined neutral marker when weather data has not been fetched yet.
*/
export default function FogMapMarker({
  location,
  weather,
  isSelected,
  isLoadingWeather,
  onSelect,
}) {
  const markerRef = useRef(null);
  const hasWeather =
    weather &&
    (weather.status === 'live' || weather.status === 'sample') &&
    weather.fogRisk;

  const riskStyle = hasWeather
    ? FOG_RISK_COLORS[weather.fogRisk] || FOG_RISK_COLORS.Moderate
    : UNAVAILABLE_MARKER_STYLE;

  useEffect(() => {
    if (isSelected && markerRef.current) {
      markerRef.current.openPopup();
    }
  }, [isSelected, weather]);

  return (
    <CircleMarker
      ref={markerRef}
      center={location.coordinates}
      radius={isSelected ? 12 : hasWeather ? 9 : 7}
      pathOptions={{
        color: isSelected ? '#061020' : riskStyle.stroke,
        fillColor: riskStyle.fill,
        fillOpacity: hasWeather ? 0.92 : 0.78,
        weight: isSelected ? 3.5 : 2,
      }}
      eventHandlers={{
        click: () => onSelect(location),
      }}
    >
      <Popup className="fog-map-popup">
        <div className="popup-card">
          <div className="popup-header">
            <div>
              <h3 className="popup-city">{location.city}</h3>
              <p className="popup-state">{location.state}</p>
            </div>
            <span
              className="popup-risk-badge"
              style={{
                backgroundColor: riskStyle.badgeBg,
                color: riskStyle.badgeText,
              }}
            >
              {isSelected && isLoadingWeather
                ? 'Loading...'
                : hasWeather
                ? `${weather.fogRisk} Risk`
                : weather?.status === 'error'
                ? 'API Error'
                : 'Click to Load'}
            </span>
          </div>

          {isSelected && isLoadingWeather ? (
            <div className="popup-loading">
              <span className="mini-spinner" aria-hidden="true" />
              <span>Fetching live weather from Open-Meteo...</span>
            </div>
          ) : weather?.status === 'error' ? (
            <p className="popup-error-text">{weather.errorMessage}</p>
          ) : hasWeather ? (
            <dl className="popup-metrics">
              <div className="popup-metric-row">
                <dt>Temperature</dt>
                <dd>{weather.temperature}</dd>
              </div>
              <div className="popup-metric-row">
                <dt>Humidity</dt>
                <dd>{weather.humidity}</dd>
              </div>
              <div className="popup-metric-row">
                <dt>Wind Speed</dt>
                <dd>{weather.windSpeed || 'Unavailable'}</dd>
              </div>
              <div className="popup-metric-row">
                <dt>Visibility</dt>
                <dd>{weather.visibility}</dd>
              </div>
              <div className="popup-metric-row">
                <dt>Condition</dt>
                <dd>{weather.condition || 'Unavailable'}</dd>
              </div>
              <div className="popup-metric-row">
                <dt>Fog Risk Level</dt>
                <dd>{weather.fogRisk}</dd>
              </div>
            </dl>
          ) : (
            <p className="popup-unavailable-text">
              Click this marker to load live weather readings from Open-Meteo.
            </p>
          )}

          <p
            className={`popup-sample-note ${
              weather?.isLive ? 'is-live-note' : ''
            }`}
          >
            {weather?.isLive
              ? weather.fromCache
                ? 'Live Weather • Open-Meteo (Cached)'
                : 'Live Weather • Open-Meteo API'
              : weather?.status === 'sample'
              ? 'Sample data only • Click to fetch live weather'
              : weather?.status === 'error'
              ? 'Open-Meteo API unreachable'
              : 'OpenStreetMap location • Ready to fetch'}
          </p>
        </div>
      </Popup>
    </CircleMarker>
  );
}
