import { RISK_LEVELS } from '../data/sampleWeatherData';
import { ShieldIcon } from './Icons';
import './FogRiskSection.css';

export default function FogRiskSection({ location }) {
  const { fogRisk, name } = location;
  const activeLevelKey = fogRisk.level.toLowerCase();

  return (
    <section id="fog-risk" className="fog-risk-section">
      <div className="container">
        <div className="fog-risk-card">
          <div className="fog-risk-header">
            <div>
              <span className="section-eyebrow">Fog Risk Assessment</span>
              <h2 className="section-title">
                Current Corridor Risk: {fogRisk.level}
              </h2>
              <p className="section-subtitle">
                Based on sample visibility data for <strong>{name}</strong>.
              </p>
            </div>

            <div className={`risk-status-pill risk-${activeLevelKey}`}>
              <ShieldIcon size={18} />
              <span>{fogRisk.level} Risk</span>
            </div>
          </div>

          {/* Visual 4-level risk indicator bar */}
          <div
            className="risk-scale"
            role="list"
            aria-label="Fog risk severity levels"
          >
            {RISK_LEVELS.map((item) => {
              const isActive = item.level === fogRisk.level;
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
            <div>
              <h3 className="safety-advice-title">Safety Recommendation</h3>
              <p className="safety-advice-summary">{fogRisk.summary}</p>
              <p className="safety-advice-text">{fogRisk.recommendation}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
