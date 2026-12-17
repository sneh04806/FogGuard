import { Link } from 'react-router-dom';
import { CloudFogIcon } from './Icons';
import './Footer.css';

export default function Footer() {
  return (
    <footer id="about" className="footer-wrapper">
      <div className="container footer-grid">
        {/* About FogGuard */}
        <div className="footer-col">
          <div className="footer-brand">
            <span className="footer-brand-icon">
              <CloudFogIcon size={22} />
            </span>
            <span className="footer-brand-name">FogGuard</span>
          </div>
          <p className="footer-text">
            FogGuard is a smart winter fog and road safety web application
            designed to help drivers anticipate low-visibility zones and make
            safer travel decisions.
          </p>
        </div>

        {/* Quick Navigation */}
        <div className="footer-col">
          <h3 className="footer-heading">Navigation</h3>
          <ul className="footer-list">
            <li>
              <Link to="/" className="footer-nav-link">
                Home Dashboard
              </Link>
            </li>
            <li>
              <Link to="/map" className="footer-nav-link">
                Live Fog Map
              </Link>
            </li>
            <li>
              <Link to="/route-safety" className="footer-nav-link">
                Smart Route Safety
              </Link>
            </li>
            <li>
              <Link to="/alerts" className="footer-nav-link">
                Weather Alerts
              </Link>
            </li>
            <li>
              <Link to="/about" className="footer-nav-link">
                About FogGuard
              </Link>
            </li>
          </ul>
        </div>

        {/* Project Information */}
        <div className="footer-col">
          <h3 className="footer-heading">Project Information</h3>
          <ul className="footer-list">
            <li>Winter Hacks 2026 • AWS Serverless Prototype</li>
            <li>Frontend: React + Vite + Leaflet</li>
            <li>Data: Live Open-Meteo &amp; OSRM (with Sample Previews)</li>
          </ul>
        </div>
      </div>

      <div className="footer-bottom">
        <div className="container footer-bottom-inner">
          <p>FogGuard — Smart Winter Fog &amp; Road Safety</p>
          <p>Live Open-Meteo &amp; OSRM integration with labeled sample previews</p>
        </div>
      </div>
    </footer>
  );
}
