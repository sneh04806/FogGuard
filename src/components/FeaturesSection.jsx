import { Link } from 'react-router-dom';
import { FEATURES_DATA } from '../data/sampleWeatherData';
import { MapIcon, RouteIcon, BellIcon } from './Icons';
import './FeaturesSection.css';

const FEATURE_ROUTES = {
  'live-fog-map': { to: '/map', cta: 'Open Live Fog Map →' },
  'smart-route-safety': { to: '/route-safety', cta: 'Analyze Route Safety →' },
  'real-time-alerts': { to: '/alerts', cta: 'View Weather Alerts →' },
};

function FeatureIcon({ type }) {
  if (type === 'map') return <MapIcon size={24} />;
  if (type === 'route') return <RouteIcon size={24} />;
  return <BellIcon size={24} />;
}

export default function FeaturesSection() {
  return (
    <section id="features" className="features-section">
      <div className="container">
        <div className="section-header">
          <div>
            <span className="section-eyebrow">Core Capabilities</span>
            <h2 className="section-title">Built for Safer Winter Journeys</h2>
            <p className="section-subtitle">
              Key features designed to give drivers clear visibility insights
              before and during winter travel.
            </p>
          </div>
        </div>

        <div className="features-grid">
          {FEATURES_DATA.map((feature) => (
            <article key={feature.id} className="feature-card">
              <div className="feature-card-top">
                <div className="feature-icon-box">
                  <FeatureIcon type={feature.icon} />
                </div>
                <span className="feature-tag">{feature.tag}</span>
              </div>

              <h3 className="feature-title">{feature.title}</h3>
              <p className="feature-description">{feature.description}</p>
              {FEATURE_ROUTES[feature.id] && (
                <Link
                  to={FEATURE_ROUTES[feature.id].to}
                  className="feature-route-link"
                >
                  {FEATURE_ROUTES[feature.id].cta}
                </Link>
              )}
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
