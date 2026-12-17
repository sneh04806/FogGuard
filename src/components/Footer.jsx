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

        {/* Contact */}
        <div className="footer-col">
          <h3 className="footer-heading">Contact</h3>
          <ul className="footer-list">
            <li>Team FogGuard — Hackathon Prototype</li>
            <li>Email: team@fogguard-demo.example</li>
            <li>Support Hours: Winter Safety Demo</li>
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
