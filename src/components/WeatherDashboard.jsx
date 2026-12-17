import WeatherCard from './WeatherCard';
import { FOG_RISK_COLORS, UNAVAILABLE_MARKER_STYLE } from '../data/sampleFogMapData';
import { getWeatherSnapshot } from '../services/weatherService';
import {
  ThermometerIcon,
  EyeIcon,
  DropletIcon,
  WindIcon,
} from './Icons';
import './WeatherDashboard.css';

function getRiskBadgeStyle(fogRisk) {
  if (fogRisk && FOG_RISK_COLORS[fogRisk]) {
    return FOG_RISK_COLORS[fogRisk];
  }
  return UNAVAILABLE_MARKER_STYLE;
}

export default function WeatherDashboard({
  featuredCities = [],
  weatherByCityId = {},
  activeLocation,
  activeWeather,
  isLoadingActive = false,
  onSelectCity,
  onRetryCity,
  onPreviewSampleCity,
}) {
  const isLive = activeWeather?.status === 'live';
  const isSample = activeWeather?.status === 'sample';
  const isError = activeWeather?.status === 'error';
  const hasWeather = isLive || isSample;

  const badgeLabel = isLoadingActive
    ? 'Fetching Live Open-Meteo Data...'
    : isLive
      ? activeWeather.fromCache
        ? 'Live Weather • Open-Meteo (Cached)'
        : 'Live Weather • Open-Meteo API'
      : isSample
        ? 'Sample Data • Static Preview (Not Live)'
        : isError
          ? 'Live Weather API Unavailable'
          : 'Weather Data Unavailable';

  const cards = [
    {
      title: 'Temperature',
      value: isLoadingActive
        ? 'Loading...'
        : hasWeather && activeWeather.temperature
          ? activeWeather.temperature
          : 'Unavailable',
      note: isLoadingActive
        ? 'Requesting Open-Meteo reading'
        : hasWeather
          ? activeWeather.condition || 'Current surface reading'
          : activeWeather?.errorMessage || 'Live reading unavailable',
      icon: <ThermometerIcon size={22} />,
    },
    {
      title: 'Visibility',
      value: isLoadingActive
        ? 'Loading...'
        : hasWeather && activeWeather.visibility
          ? activeWeather.visibility
          : 'Unavailable',
      note: isLoadingActive
        ? 'Checking hourly visibility'
        : hasWeather
          ? 'Roadway sight distance'
          : 'Visibility not reported',
      icon: <EyeIcon size={22} />,
    },
    {
      title: 'Humidity',
      value: isLoadingActive
        ? 'Loading...'
        : hasWeather && activeWeather.humidity
          ? activeWeather.humidity
          : 'Unavailable',
      note: isLoadingActive
        ? 'Checking relative humidity'
        : hasWeather
          ? 'Relative atmospheric moisture'
          : 'Humidity not reported',
      icon: <DropletIcon size={22} />,
    },
    {
      title: 'Wind Speed',
      value: isLoadingActive
        ? 'Loading...'
        : hasWeather && activeWeather.windSpeed
          ? activeWeather.windSpeed
          : 'Unavailable',
      note: isLoadingActive
        ? 'Checking 10m wind speed'
        : hasWeather
          ? 'Surface air movement'
          : 'Wind speed not reported',
      icon: <WindIcon size={22} />,
    },
  ];

  return (
    <section id="weather-dashboard" className="dashboard-section">
      <div className="container">
        <div className="section-header">
          <div>
            <span className="section-eyebrow">Featured Indian Cities</span>
            <h2 className="section-title">Live City Weather Overview</h2>
            <p className="section-subtitle">
              Real-time Open-Meteo snapshots for four representative Indian
              cities. Select any city card—or search any Indian city above—to
              inspect full conditions.
            </p>
          </div>
          <span className="sample-badge">
            <span className="sample-badge-dot" aria-hidden="true" />
            Open-Meteo Live Weather
          </span>
        </div>

        {/* Four Representative Indian City Cards */}
        <div className="featured-cities-grid">
          {featuredCities.map((city) => {
            const entry = weatherByCityId[city.id] || {
              weather: null,
              isLoading: false,
            };
            const cityWeather = entry.weather;
            const cityLoading = Boolean(entry.isLoading);
            const cityLive = cityWeather?.status === 'live';
            const citySample = cityWeather?.status === 'sample';
            const cityError = cityWeather?.status === 'error';
            const cityHasData = cityLive || citySample;
            const isSelected = activeLocation?.id === city.id;
            const riskStyle = getRiskBadgeStyle(
              cityHasData ? cityWeather.fogRisk : null
            );
            const hasStaticSample =
              getWeatherSnapshot(city).status === 'sample';

            return (
              <article
                key={city.id}
                className={`featured-city-card ${isSelected ? 'is-selected' : ''}`}
              >
                <button
                  type="button"
                  className="featured-city-select-area"
                  onClick={() => onSelectCity(city)}
                  aria-pressed={isSelected}
                >
                  <div className="featured-city-top">
                    <div>
                      <h3 className="featured-city-name">{city.city}</h3>
                      <span className="featured-city-state">{city.state}</span>
                    </div>
                    <span
                      className="featured-city-risk-pill"
                      style={{
                        backgroundColor: riskStyle.badgeBg,
                        color: riskStyle.badgeText,
                      }}
                    >
                      {cityLoading
                        ? 'Loading...'
                        : cityHasData && cityWeather.fogRisk
                          ? `${cityWeather.fogRisk} Risk`
                          : 'Unavailable'}
                    </span>
                  </div>

                  {cityLoading ? (
                    <div className="featured-city-status-box">
                      <span className="dashboard-spinner" aria-hidden="true" />
                      <span>Fetching Open-Meteo readings...</span>
                    </div>
                  ) : cityHasData ? (
                    <div className="featured-city-metrics">
                      <div className="featured-city-temp-row">
                        <strong className="featured-city-temp">
                          {cityWeather.temperature || 'Unavailable'}
                        </strong>
                        <span className="featured-city-condition">
                          {cityWeather.condition || 'Unavailable'}
                        </span>
                      </div>
                      <div className="featured-city-vis-row">
                        <span>Visibility</span>
                        <strong>{cityWeather.visibility || 'Unavailable'}</strong>
                      </div>
                    </div>
                  ) : (
                    <div className="featured-city-error-box">
                      <p>
                        {cityError
                          ? 'Unable to load live Open-Meteo readings.'
                          : 'Weather data unavailable.'}
                      </p>
                    </div>
                  )}

                  <div className="featured-city-footer">
                    <span
                      className={`city-source-tag ${
                        cityLive
                          ? 'is-live'
                          : citySample
                            ? 'is-sample'
                            : 'is-unavailable'
                      }`}
                    >
                      {cityLoading
                        ? 'Checking Open-Meteo...'
                        : cityLive
                          ? 'Live Open-Meteo'
                          : citySample
                            ? 'Sample Preview (Not Live)'
                            : 'API Unavailable'}
                    </span>
                    <span className="city-inspect-hint">
                      {isSelected ? 'Selected' : 'Inspect →'}
                    </span>
                  </div>
                </button>

                {!cityLoading && !cityLive && (
                  <div className="featured-city-recovery">
                    {onRetryCity && (
                      <button
                        type="button"
                        className="city-recovery-btn"
                        onClick={() => onRetryCity(city)}
                      >
                        Retry Live
                      </button>
                    )}
                    {hasStaticSample && !citySample && onPreviewSampleCity && (
                      <button
                        type="button"
                        className="city-recovery-btn is-secondary"
                        onClick={() => onPreviewSampleCity(city)}
                      >
                        View Sample
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>

        {/* Selected / Searched City Detailed Weather Metrics */}
        <div className="selected-city-dashboard-header">
          <div>
            <span className="section-eyebrow">Selected City Details</span>
            <h2 className="section-title">
              {activeLocation.city}, {activeLocation.state}
            </h2>
            <p className="section-subtitle">
              Point-in-city atmospheric conditions from Open-Meteo. Highway
              conditions between cities may vary.
            </p>
          </div>
          <div className="selected-city-badge-row">
            <span className="sample-badge">
              <span className="sample-badge-dot" aria-hidden="true" />
              {badgeLabel}
            </span>
            {!isLoadingActive && onRetryCity && (
              <button
                type="button"
                className="dashboard-refresh-btn"
                onClick={() => onRetryCity(activeLocation)}
              >
                Refresh Live
              </button>
            )}
          </div>
        </div>

        <div className="weather-grid">
          {cards.map((card) => (
            <WeatherCard
              key={card.title}
              title={card.title}
              value={card.value}
              note={card.note}
              icon={card.icon}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
