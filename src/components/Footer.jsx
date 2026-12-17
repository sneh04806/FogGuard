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
            <li>Built for the AWS Hackathon</li>
            <li>Frontend: React + Vite (UI Preview)</li>
            <li>Data Mode: Sample demonstration data only</li>
          </ul>
        </div>
      </div>

      <div className="footer-bottom">
        <div className="container footer-bottom-inner">
          <p>FogGuard — Smart Winter Fog &amp; Road Safety</p>
          <p>Sample data displayed for UI demonstration purposes</p>
        </div>
      </div>
    </footer>
  );
}
