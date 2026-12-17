import { Link } from 'react-router-dom';
import { RISK_LEVELS } from '../data/sampleWeatherData';
import { RouteIcon, ShieldIcon } from './Icons';
import './FogRiskSection.css';

export default function FogRiskSection({
  location,
  weather,
  isLoading = false,
}) {
  const hasWeather =
    !isLoading &&
    weather &&
    (weather.status === 'live' || weather.status === 'sample') &&
    weather.fogRisk;

  const riskLevel = hasWeather ? weather.fogRisk : null;
  const activeLevelKey = riskLevel ? riskLevel.toLowerCase() : 'unavailable';
  const cityLabel = `${location.city}, ${location.state}`;

  const summaryText = isLoading
    ? `Retrieving live Open-Meteo readings for ${cityLabel}...`
    : weather?.status === 'sample'
      ? `Showing static sample preview for ${cityLabel} (not live Open-Meteo data).`
      : hasWeather
        ? `Based on live Open-Meteo visibility (${weather.visibility}) for ${cityLabel}.`
        : weather?.errorMessage ||
          `Live weather readings for ${cityLabel} are currently unavailable.`;

  const recommendationText = isLoading
    ? 'Checking visibility, humidity, and wind conditions...'
    : hasWeather
      ? weather.advisory
      : 'FogGuard never invents weather readings. Retry fetching live data or inspect route checkpoints before travelling.';

  return (
    <section id="fog-risk" className="fog-risk-section">
      <div className="container">
        <div className="fog-risk-card">
          <div className="fog-risk-header">
            <div>
              <span className="section-eyebrow">City Fog Risk Assessment</span>
              <h2 className="section-title">
                {isLoading
                  ? `Checking Risk for ${location.city}...`
                  : riskLevel
                    ? `Current City Risk: ${riskLevel}`
                    : `Fog Risk Unavailable for ${location.city}`}
              </h2>
              <p className="section-subtitle">{summaryText}</p>
            </div>

            <div className={`risk-status-pill risk-${activeLevelKey}`}>
              <ShieldIcon size={18} />
              <span>
                {isLoading
                  ? 'Checking...'
                  : riskLevel
                    ? `${riskLevel} Risk`
                    : 'Data Unavailable'}
              </span>
            </div>
          </div>

          {/* Visual 4-level risk indicator bar */}
          <div
            className="risk-scale"
            role="list"
            aria-label="Fog risk severity levels"
          >
            {RISK_LEVELS.map((item) => {
              const isActive = Boolean(riskLevel) && item.level === riskLevel;
              return (
                <div
                  key={item.level}
                  role="listitem"
                  className={`risk-step ${item.colorClass} ${
                    isActive ? 'is-active' : ''
                  }`}
                >
                  <div className="risk-step-bar" />
                  <div className="risk-step-label">
                    <span className="risk-step-name">{item.level}</span>
                    <span className="risk-step-range">{item.range}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Safety recommendation box */}
          <div className="safety-advice-box">
            <div className="safety-advice-icon">
              <ShieldIcon size={22} />
            </div>
            <div className="safety-advice-content">
              <h3 className="safety-advice-title">Safety Recommendation</h3>
              <p className="safety-advice-text">{recommendationText}</p>
              <div className="safety-route-promo">
                <p className="safety-route-promo-text">
                  Weather and visibility can change along your journey. Check
                  multiple checkpoints before travelling.
                </p>
                <Link to="/route-safety" className="safety-route-cta-btn">
                  <RouteIcon size={16} />
                  <span>Check Route Safety</span>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
