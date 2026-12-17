import { Link } from 'react-router-dom';
import { CloudFogIcon, RouteIcon, SearchIcon } from './Icons';
import './Hero.css';

export default function Hero({
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  featuredCities = [],
  activeLocationId,
  onSelectLocation,
  searchNotice,
  isSearching = false,
}) {
  return (
    <section id="home" className="hero-section">
      {/* Subtle animated fog cloud layers */}
      <div className="fog-layer fog-layer-one" aria-hidden="true" />
      <div className="fog-layer fog-layer-two" aria-hidden="true" />

      <div className="container hero-grid">
        <div className="hero-content">
          <div className="hero-pill">
            <CloudFogIcon size={16} />
            <span>Winter Road Visibility &amp; Fog Safety</span>
          </div>

          <h1 className="hero-title">See Through the Fog. Travel Safer.</h1>

          <p className="hero-subtitle">
            FogGuard helps winter commuters and highway travelers monitor fog
            density, check road visibility conditions, and get clear safety
            guidance before heading out.
          </p>

          <form className="hero-search-form" onSubmit={onSearchSubmit}>
            <label htmlFor="location-search" className="sr-only">
              Search Indian city or town
            </label>
            <div className="search-input-group">
              <span className="search-icon-wrap">
                <SearchIcon size={18} />
              </span>
              <input
                id="location-search"
                type="text"
                className="search-input"
                placeholder="Search Indian city (e.g. Delhi, Agra, Jaipur, Lucknow, Shimla)..."
                value={searchQuery}
                onChange={(event) => onSearchChange(event.target.value)}
              />
            </div>
            <button
              type="submit"
              className="search-button"
              disabled={isSearching}
            >
              {isSearching ? 'Searching...' : 'Search'}
            </button>
          </form>

          {searchNotice && (
            <p className="search-notice" role="status">
              {searchNotice}
            </p>
          )}

          <div className="quick-locations">
            <span className="quick-label">Featured cities:</span>
            <div className="quick-pills">
              {featuredCities.map((loc) => (
                <button
                  key={loc.id}
                  type="button"
                  className={`quick-pill ${
                    loc.id === activeLocationId ? 'is-active' : ''
                  }`}
                  onClick={() => onSelectLocation(loc)}
                >
                  {loc.city}
                </button>
              ))}
            </div>
          </div>

          <div className="hero-route-cta-card">
            <div className="hero-route-cta-copy">
              <p className="hero-route-cta-text">
                Weather and visibility can change along your journey. Check
                multiple checkpoints before travelling.
              </p>
            </div>
            <Link to="/route-safety" className="hero-route-cta-btn">
              <RouteIcon size={17} />
              <span>Check Route Safety</span>
            </Link>
          </div>
        </div>

        {/* Visual foggy highway illustration */}
        <div className="hero-visual" aria-hidden="true">
          <div className="foggy-road-card">
            <div className="road-scene-header">
              <span className="road-badge">Foggy Highway Preview</span>
              <span className="road-badge-ice">Sample Visual</span>
            </div>

            <svg
              viewBox="0 0 420 270"
              className="foggy-road-svg"
              xmlns="http://www.w3.org/2000/svg"
            >
              <defs>
                <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0b1d3a" />
                  <stop offset="60%" stopColor="#1b3b6f" />
                  <stop offset="100%" stopColor="#bae6fd" stopOpacity="0.85" />
                </linearGradient>
                <linearGradient id="roadGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#334e75" />
                  <stop offset="100%" stopColor="#061020" />
                </linearGradient>
                <linearGradient id="mistGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#e0f2fe" stopOpacity="0.05" />
                  <stop offset="50%" stopColor="#e0f2fe" stopOpacity="0.6" />
                  <stop offset="100%" stopColor="#ffffff" stopOpacity="0.18" />
                </linearGradient>
              </defs>

              {/* Sky */}
              <rect width="420" height="270" rx="16" fill="url(#skyGrad)" />

              {/* Soft winter clouds */}
              <g fill="#e0f2fe" opacity="0.22">
                <ellipse cx="95" cy="68" rx="68" ry="22" />
                <ellipse cx="145" cy="62" rx="45" ry="18" />
                <ellipse cx="315" cy="54" rx="74" ry="20" />
                <ellipse cx="275" cy="62" rx="42" ry="14" />
              </g>

              {/* Distant horizon hills */}
              <path
                d="M0 142 Q90 118 180 138 T360 130 L420 136 L420 165 L0 165 Z"
                fill="#122b52"
                opacity="0.7"
              />

              {/* Perspective highway */}
              <polygon
                points="178,145 242,145 385,270 35,270"
                fill="url(#roadGrad)"
              />

              {/* Icy blue road edge lines */}
              <line
                x1="181"
                y1="146"
                x2="52"
                y2="270"
                stroke="#7dd3fc"
                strokeWidth="2.5"
                opacity="0.7"
              />
              <line
                x1="239"
                y1="146"
                x2="368"
                y2="270"
                stroke="#7dd3fc"
                strokeWidth="2.5"
                opacity="0.7"
              />

              {/* Center dashed lane markers */}
              <line
                x1="210"
                y1="152"
                x2="210"
                y2="165"
                stroke="#f8fafc"
                strokeWidth="3"
                strokeLinecap="round"
                opacity="0.55"
              />
              <line
                x1="210"
                y1="180"
                x2="210"
                y2="202"
                stroke="#f8fafc"
                strokeWidth="4"
                strokeLinecap="round"
                opacity="0.75"
              />
              <line
                x1="210"
                y1="222"
                x2="210"
                y2="254"
                stroke="#f8fafc"
                strokeWidth="5"
                strokeLinecap="round"
                opacity="0.9"
              />

              {/* Soft car headlight glow in the fog */}
              <circle cx="192" cy="188" r="14" fill="#bae6fd" opacity="0.35" />
              <circle cx="228" cy="188" r="14" fill="#bae6fd" opacity="0.35" />
              <circle cx="192" cy="188" r="4" fill="#ffffff" opacity="0.9" />
              <circle cx="228" cy="188" r="4" fill="#ffffff" opacity="0.9" />

              {/* Rolling mist blanket */}
              <rect x="0" y="105" width="420" height="90" fill="url(#mistGrad)" />
              <ellipse cx="120" cy="152" rx="115" ry="22" fill="#e0f2fe" opacity="0.35" />
              <ellipse cx="295" cy="160" rx="125" ry="24" fill="#ffffff" opacity="0.3" />
            </svg>

            <div className="road-scene-footer">
              <div>
                <p className="road-metric-label">Visibility Guidance</p>
                <p className="road-metric-value">Low-Beam &amp; Safe Speed</p>
              </div>
              <span className="road-status-dot" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
