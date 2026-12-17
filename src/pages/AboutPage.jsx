import { Link } from 'react-router-dom';
import {
  BellIcon,
  CloudFogIcon,
  MapIcon,
  RouteIcon,
  ShieldIcon,
} from '../components/Icons';
import './Pages.css';

const TECH_STACK = [
  {
    layer: 'Frontend UI',
    details: 'React 19, Vite 8, React Router DOM, CSS3 (navy & icy-blue weather theme)',
  },
  {
    layer: 'Interactive Mapping',
    details: 'Leaflet, React Leaflet, OpenStreetMap tiles & Nominatim geocoding, spatial clustering',
  },
  {
    layer: 'Weather & Routing APIs',
    details: 'Open-Meteo Forecast API (visibility, temp, humidity, wind, WMO codes) & OSRM driving routes',
  },
  {
    layer: 'Serverless Backend (Local + SAM)',
    details: 'Node.js ESM Lambda handlers, AWS SAM template, API Gateway HTTP API & Amazon DynamoDB design',
  },
];

export default function AboutPage() {
  return (
    <section className="about-page-section">
      <div className="container">
        <div className="about-hero-card">
          <div className="about-hero-pill">
            <CloudFogIcon size={16} />
            <span>Winter Hacks 2026 • Road Visibility &amp; Fog Safety</span>
          </div>
          <h1 className="about-hero-title">About FogGuard</h1>
          <p className="about-hero-subtitle">
            FogGuard is a winter road-safety web application designed to help
            commuters and highway travelers across India anticipate
            low-visibility fog conditions before starting a journey.
          </p>
          <div className="about-cta-row">
            <Link to="/map" className="page-primary-btn">
              <MapIcon size={17} />
              <span>Open Live Fog Map</span>
            </Link>
            <Link to="/route-safety" className="page-secondary-btn">
              <RouteIcon size={17} />
              <span>Analyze Route Safety</span>
            </Link>
            <Link to="/alerts" className="page-secondary-btn">
              <BellIcon size={17} />
              <span>View Weather Alerts</span>
            </Link>
          </div>
        </div>

        <div className="about-grid">
          <article className="about-card">
            <span className="section-eyebrow">Road-Safety Objective</span>
            <h2 className="about-card-title">Why FogGuard Exists</h2>
            <p className="about-card-text">
              Winter morning fog along Indian highways and city outskirts can
              reduce sight distance sharply between neighboring districts.
              Standard weather summaries emphasize temperature rather than
              roadway visibility or route-level fog pockets.
            </p>
            <p className="about-card-text">
              FogGuard surfaces real visibility readings, humidity, and wind
              conditions together with transparent fog-risk levels and explicit
              unavailable/error states—never fabricating weather numbers when
              sensors or upstream APIs do not report them.
            </p>
          </article>

          <article className="about-card">
            <span className="section-eyebrow">Core Capabilities</span>
            <h2 className="about-card-title">How It Helps Drivers</h2>
            <ul className="about-feature-list">
              <li>
                <MapIcon size={18} />
                <div>
                  <strong>India-Wide Live Fog Map:</strong> Search any Indian
                  city or town and inspect live Open-Meteo visibility and fog
                  severity.
                </div>
              </li>
              <li>
                <RouteIcon size={18} />
                <div>
                  <strong>Smart Route Safety:</strong> Fetch OSRM driving
                  routes and inspect sampled weather checkpoints along the
                  corridor.
                </div>
              </li>
              <li>
                <BellIcon size={18} />
                <div>
                  <strong>Real-Time Weather Alerts:</strong> Save cities from
                  the map or search bar and customize Severe/Warning visibility
                  thresholds.
                </div>
              </li>
              <li>
                <ShieldIcon size={18} />
                <div>
                  <strong>Prototype Transparency:</strong> Prototype alert
                  thresholds (&lt; 300 m Severe, &lt; 1,000 m Warning by
                  default) clearly distinguish live data from static sample
                  previews.
                </div>
              </li>
            </ul>
          </article>
        </div>

        <div className="about-stack-card">
          <div className="about-stack-header">
            <div>
              <span className="section-eyebrow">Architecture &amp; Stack</span>
              <h2 className="about-card-title">Technology Stack</h2>
            </div>
            <span className="sample-badge">
              <span className="sample-badge-dot" aria-hidden="true" />
              Local Backend Tested • AWS SAM Ready
            </span>
          </div>

          <div className="about-stack-grid">
            {TECH_STACK.map((item) => (
              <div key={item.layer} className="about-stack-item">
                <h3 className="about-stack-layer">{item.layer}</h3>
                <p className="about-stack-details">{item.details}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
