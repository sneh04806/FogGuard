import { Link } from 'react-router-dom';
import { CloudFogIcon } from '../components/Icons';
import './Pages.css';

export default function NotFoundPage() {
  return (
    <section className="not-found-section">
      <div className="container">
        <div className="not-found-card">
          <div className="not-found-icon">
            <CloudFogIcon size={30} />
          </div>
          <span className="section-eyebrow">404 • Route Not Found</span>
          <h1 className="not-found-title">This FogGuard page could not be found</h1>
          <p className="not-found-text">
            The route you entered does not exist. Use the links below to return
            to the FogGuard dashboard or jump to a feature screen.
          </p>
          <div className="not-found-actions">
            <Link to="/" className="page-primary-btn">
              Return to Home
            </Link>
            <Link to="/map" className="page-secondary-btn">
              Live Fog Map
            </Link>
            <Link to="/route-safety" className="page-secondary-btn">
              Smart Route Safety
            </Link>
            <Link to="/alerts" className="page-secondary-btn">
              Weather Alerts
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
