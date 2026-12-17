import { useState } from 'react';
import { Link } from 'react-router-dom';
import { INDIA_LOCATIONS } from '../../data/indiaLocations';
import { FOG_RISK_COLORS } from '../../data/sampleFogMapData';
import { searchAllIndianLocations } from '../../services/indiaGeoService';
import { analyzeRouteFogSafety } from '../../services/routeSafetyService';
import { RouteIcon, ShieldIcon } from '../Icons';
import LocationAutocompleteInput from './LocationAutocompleteInput';
import './SmartRouteSafety.css';

const QUICK_ROUTE_PRESETS = [
  { label: 'Delhi → Agra', fromId: 'delhi', toId: 'agra' },
  { label: 'Lucknow → Kanpur', fromId: 'lucknow', toId: 'kanpur' },
  { label: 'Chandigarh → Shimla', fromId: 'chandigarh', toId: 'shimla' },
];

function formatDuration(minutes) {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins} min`;
  return `${hrs}h ${mins}m`;
}

function getRiskStyle(riskLevel) {
  if (riskLevel && FOG_RISK_COLORS[riskLevel]) {
    return FOG_RISK_COLORS[riskLevel];
  }
  return {
    badgeBg: '#e2e8f0',
    badgeText: '#334155',
  };
}

/*
  Smart Route Safety Analyzer:
  - Lets users pick or search any Indian origin and destination.
  - Fetches an OSRM driving route and samples 3–5 points along it.
  - Checks live Open-Meteo weather at each point and displays route fog risk.
*/
export default function SmartRouteSafety({
  activeRoute,
  onRouteAnalyzed,
  onClearRoute,
}) {
  const [originText, setOriginText] = useState('');
  const [destinationText, setDestinationText] = useState('');
  const [originLocation, setOriginLocation] = useState(null);
  const [destinationLocation, setDestinationLocation] = useState(null);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [routeError, setRouteError] = useState('');

  const resolveInputLocation = async (selectedObj, rawText, fieldName) => {
    if (selectedObj?.coordinates) {
      return selectedObj;
    }

    const trimmed = rawText.trim();
    if (!trimmed) {
      throw new Error(`Please enter a ${fieldName} city or town.`);
    }

    const { results } = await searchAllIndianLocations(trimmed);
    if (results.length === 0) {
      throw new Error(
        `Could not find "${trimmed}" in India. Please select a valid Indian city or town.`
      );
    }
    return results[0];
  };

  const runAnalysis = async (orig, dest) => {
    setRouteError('');
    setIsAnalyzing(true);

    try {
      const analysis = await analyzeRouteFogSafety(orig, dest);
      onRouteAnalyzed(analysis);
    } catch (error) {
      setRouteError(
        error.message ||
          'Unable to analyze route safety right now. Please try again.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleAnalyzeSubmit = async (event) => {
    event.preventDefault();
    setRouteError('');
    setIsAnalyzing(true);

    try {
      const resolvedOrigin = await resolveInputLocation(
        originLocation,
        originText,
        'starting'
      );
      const resolvedDestination = await resolveInputLocation(
        destinationLocation,
        destinationText,
        'destination'
      );

      setOriginLocation(resolvedOrigin);
      setOriginText(`${resolvedOrigin.city}, ${resolvedOrigin.state}`);
      setDestinationLocation(resolvedDestination);
      setDestinationText(
        `${resolvedDestination.city}, ${resolvedDestination.state}`
      );

      const analysis = await analyzeRouteFogSafety(
        resolvedOrigin,
        resolvedDestination
      );
      onRouteAnalyzed(analysis);
    } catch (error) {
      setRouteError(
        error.message || 'Please check your starting and destination locations.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handlePresetClick = async (preset) => {
    const orig = INDIA_LOCATIONS.find((loc) => loc.id === preset.fromId);
    const dest = INDIA_LOCATIONS.find((loc) => loc.id === preset.toId);
    if (!orig || !dest) return;

    setOriginLocation(orig);
    setOriginText(`${orig.city}, ${orig.state}`);
    setDestinationLocation(dest);
    setDestinationText(`${dest.city}, ${dest.state}`);

    await runAnalysis(orig, dest);
  };

  const handleClear = () => {
    setOriginText('');
    setDestinationText('');
    setOriginLocation(null);
    setDestinationLocation(null);
    setRouteError('');
    onClearRoute();
  };

  const overallRiskStyle = getRiskStyle(activeRoute?.overallRisk);

  return (
    <section id="route-safety" className="route-safety-section">
      <div className="container">
        <div className="section-header">
          <div>
            <span className="section-eyebrow">Smart Route Safety</span>
            <h2 className="section-title">
              Highway Fog &amp; Visibility Route Analyzer
            </h2>
            <p className="section-subtitle">
              Enter any starting city and destination in India to inspect OSRM
              driving routes and live Open-Meteo fog conditions along the way.
            </p>
          </div>
          <span className="sample-badge">
            <span className="sample-badge-dot" aria-hidden="true" />
            OSRM Routing + Open-Meteo Live Weather
          </span>
        </div>

        <div className="route-safety-shell">
          <form className="route-form" onSubmit={handleAnalyzeSubmit}>
            <div className="route-inputs-grid">
              <LocationAutocompleteInput
                id="route-origin-input"
                label="Starting Location"
                placeholder="e.g. Delhi, Chandigarh, Jaipur..."
                value={originText}
                hasSelectedLocation={Boolean(originLocation)}
                onInputChange={(text) => {
                  setOriginText(text);
                  setOriginLocation(null);
                }}
                onSelectLocation={(loc) => {
                  setOriginLocation(loc);
                  setOriginText(`${loc.city}, ${loc.state}`);
                }}
              />

              <LocationAutocompleteInput
                id="route-destination-input"
                label="Destination Location"
                placeholder="e.g. Agra, Lucknow, Shimla..."
                value={destinationText}
                hasSelectedLocation={Boolean(destinationLocation)}
                onInputChange={(text) => {
                  setDestinationText(text);
                  setDestinationLocation(null);
                }}
                onSelectLocation={(loc) => {
                  setDestinationLocation(loc);
                  setDestinationText(`${loc.city}, ${loc.state}`);
                }}
              />
            </div>

            <div className="route-form-actions">
              <button
                type="submit"
                className="route-analyze-btn"
                disabled={isAnalyzing}
              >
                <RouteIcon size={18} />
                <span>
                  {isAnalyzing ? 'Analyzing Route...' : 'Analyze Route Safety'}
                </span>
              </button>

              {(activeRoute || originText || destinationText) && (
                <button
                  type="button"
                  className="route-clear-btn"
                  onClick={handleClear}
                  disabled={isAnalyzing}
                >
                  Clear Route
                </button>
              )}

              <div className="route-presets">
                <span className="route-presets-label">Try route:</span>
                {QUICK_ROUTE_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    className="route-preset-chip"
                    onClick={() => handlePresetClick(preset)}
                    disabled={isAnalyzing}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </form>

          {isAnalyzing && (
            <div className="route-loading-banner" role="status">
              <span className="route-spinner" aria-hidden="true" />
              <span>
                Fetching driving route from OSRM and checking live Open-Meteo
                weather at sampled checkpoints...
              </span>
            </div>
          )}

          {routeError && (
            <div className="route-error-banner" role="alert">
              <strong>Route Analysis Error:</strong> {routeError}
            </div>
          )}

          {activeRoute && !isAnalyzing && (
            <div className="route-results">
              <div className="route-results-header">
                <div>
                  <span className="route-live-tag">
                    {activeRoute.hasIncompleteData
                      ? 'Partial Live Data — Safety Unconfirmed for Missing Checkpoints'
                      : 'Live Open-Meteo Route Assessment'}
                  </span>
                  <h3 className="route-results-title">
                    {activeRoute.origin.city} → {activeRoute.destination.city}
                  </h3>
                  <p className="route-results-meta">
                    Driving distance: ~{activeRoute.distanceKm} km • Est.
                    drive time: {formatDuration(activeRoute.durationMinutes)} •{' '}
                    {activeRoute.sampledPoints.length} sampled checkpoints
                  </p>
                </div>

                <div className="route-header-right">
                  <div
                    className="route-overall-pill"
                    style={{
                      backgroundColor: overallRiskStyle.badgeBg,
                      color: overallRiskStyle.badgeText,
                    }}
                  >
                    <ShieldIcon size={17} />
                    <span>
                      {activeRoute.overallRisk === 'Unavailable'
                        ? 'Safety Unconfirmed (Data Unavailable)'
                        : `${activeRoute.overallRisk} Route Risk`}
                    </span>
                  </div>
                  <Link to="/map" className="view-on-map-link">
                    View Route on Map →
                  </Link>
                </div>
              </div>

              {/* Key Route Metrics */}
              <div className="route-summary-grid">
                <div className="route-summary-card">
                  <span className="route-summary-label">
                    Overall Route Fog Risk
                  </span>
                  <strong className="route-summary-val">
                    {activeRoute.overallRisk === 'Unavailable'
                      ? 'Data Unavailable'
                      : activeRoute.overallRisk}
                  </strong>
                </div>
                <div className="route-summary-card">
                  <span className="route-summary-label">
                    Worst Visibility Along Route
                  </span>
                  <strong className="route-summary-val">
                    {activeRoute.worstVisibility}
                  </strong>
                  {activeRoute.worstVisibilityLocation && (
                    <span className="route-summary-sub">
                      At {activeRoute.worstVisibilityLocation}
                    </span>
                  )}
                </div>
                <div className="route-summary-card">
                  <span className="route-summary-label">
                    Highest-Risk Route Segment
                  </span>
                  <strong className="route-summary-val is-segment">
                    {activeRoute.highestRiskSegment}
                  </strong>
                </div>
              </div>

              {/* Safety Recommendation */}
              <div className="route-recommendation-box">
                <div className="route-rec-icon">
                  <ShieldIcon size={20} />
                </div>
                <div>
                  <h4 className="route-rec-title">Route Safety Guidance</h4>
                  <p className="route-rec-text">{activeRoute.recommendation}</p>
                </div>
              </div>

              {/* Sampled Checkpoints */}
              <div>
                <h4 className="checkpoints-heading">
                  Weather Conditions at Sampled Checkpoints
                </h4>
                <div className="checkpoints-grid">
                  {activeRoute.sampledPoints.map((pt) => {
                    const isLive = pt.weather?.status === 'live';
                    const ptStyle = getRiskStyle(
                      isLive ? pt.weather.fogRisk : null
                    );

                    return (
                      <article key={pt.id} className="checkpoint-card">
                        <div className="checkpoint-top">
                          <div>
                            <h5 className="checkpoint-name">{pt.city}</h5>
                            <span className="checkpoint-km">
                              {pt.kmFromStart} km • {pt.state}
                            </span>
                          </div>
                          <span
                            className="checkpoint-risk-badge"
                            style={{
                              backgroundColor: ptStyle.badgeBg,
                              color: ptStyle.badgeText,
                            }}
                          >
                            {isLive ? pt.weather.fogRisk : 'Unavailable'}
                          </span>
                        </div>

                        {isLive ? (
                          <dl className="checkpoint-metrics">
                            <div>
                              <dt>Temp</dt>
                              <dd>{pt.weather.temperature}</dd>
                            </div>
                            <div>
                              <dt>Visibility</dt>
                              <dd>{pt.weather.visibility}</dd>
                            </div>
                            <div>
                              <dt>Humidity</dt>
                              <dd>{pt.weather.humidity}</dd>
                            </div>
                            <div>
                              <dt>Wind</dt>
                              <dd>{pt.weather.windSpeed}</dd>
                            </div>
                            <div className="is-wide">
                              <dt>Condition</dt>
                              <dd>{pt.weather.condition}</dd>
                            </div>
                          </dl>
                        ) : (
                          <p className="checkpoint-error-note">
                            Weather data unavailable from Open-Meteo for this
                            checkpoint.
                          </p>
                        )}
                      </article>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
