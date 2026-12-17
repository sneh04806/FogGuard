import {
  FOG_RISK_COLORS,
  UNAVAILABLE_MARKER_STYLE,
} from '../../data/sampleFogMapData';

/*
  Reusable legend explaining the four fog-risk marker colors
  and the unmonitored/data-unavailable marker style.
*/
export default function FogMapLegend() {
  const levels = Object.values(FOG_RISK_COLORS);

  return (
    <aside className="fog-map-legend" aria-label="Fog risk marker color legend">
      <div className="legend-header">
        <h3 className="legend-title">Fog Risk Legend</h3>
        <span className="legend-tag">Marker Colors</span>
      </div>

      <ul className="legend-list">
        {levels.map((item) => (
          <li key={item.label} className="legend-item">
            <span
              className="legend-dot"
              style={{
                backgroundColor: item.fill,
                borderColor: item.stroke,
              }}
              aria-hidden="true"
            />
            <div className="legend-text">
              <span className="legend-label">
                {item.colorName}: {item.label} risk
              </span>
              <span className="legend-desc">{item.description}</span>
            </div>
          </li>
        ))}

        <li className="legend-item legend-item-divider">
          <span
            className="legend-dot"
            style={{
              backgroundColor: UNAVAILABLE_MARKER_STYLE.fill,
              borderColor: UNAVAILABLE_MARKER_STYLE.stroke,
            }}
            aria-hidden="true"
          />
          <div className="legend-text">
            <span className="legend-label">Slate: Click to load</span>
            <span className="legend-desc">
              Click or search to fetch live Open-Meteo readings
            </span>
          </div>
        </li>
      </ul>

      <div className="legend-disclaimer">
        <strong>Data Transparency:</strong> Clicking or searching any Indian
        city/town fetches real-time readings from <strong>Open-Meteo</strong>{' '}
        (badged <em>Live Weather</em>). Unclicked sample corridors display
        labeled <em>Sample Data</em> previews.
      </div>
    </aside>
  );
}
