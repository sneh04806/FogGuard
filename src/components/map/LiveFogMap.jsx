import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, Polyline, TileLayer } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import {
  FEATURED_SAMPLE_CITY_IDS,
  INDIA_MAP_CONFIG,
} from '../../data/sampleFogMapData';
import { INDIA_LOCATIONS } from '../../data/indiaLocations';
import {
  searchAllIndianLocations,
  searchLocalIndiaLocations,
} from '../../services/indiaGeoService';
import {
  fetchLocationWeather,
  getWeatherSnapshot,
} from '../../services/weatherService';
import {
  clusterMapLocations,
  filterLocationsByZoomAndBounds,
} from '../../utils/mapClustering';
import { SearchIcon, MapIcon } from '../Icons';
import MapViewController from './MapViewController';
import FogMapMarker from './FogMapMarker';
import FogClusterMarker from './FogClusterMarker';
import FogMapLegend from './FogMapLegend';
import SelectedLocationPanel from './SelectedLocationPanel';
import './LiveFogMap.css';

function getZoomTierDescription(zoom) {
  if (zoom >= 8) return 'Major Cities, Regional Cities & Towns';
  if (zoom >= 6) return 'Major & Regional Cities';
  return 'Major Cities Overview';
}

/*
  Scalable India-wide Live Fog Map powered by React Leaflet, OpenStreetMap,
  spatial marker clustering, nationwide location search, and Open-Meteo API.
*/
export default function LiveFogMap({
  activeRoute = null,
  onClearRoute,
  savedAlertCities = [],
  onSaveCityToAlerts,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [isSearchingOsm, setIsSearchingOsm] = useState(false);

  const [selectedLocation, setSelectedLocation] = useState(null);
  const [selectedWeather, setSelectedWeather] = useState(null);
  const [isLoadingWeather, setIsLoadingWeather] = useState(false);

  // Stores live Open-Meteo readings keyed by location.id so markers & popups update
  const [liveWeatherById, setLiveWeatherById] = useState({});

  // Stores custom locations found via OpenStreetMap Nominatim so they stay on the map
  const [customLocations, setCustomLocations] = useState([]);

  const [mapView, setMapView] = useState({
    center: INDIA_MAP_CONFIG.center,
    zoom: INDIA_MAP_CONFIG.zoom,
  });

  const [viewport, setViewport] = useState({
    zoom: INDIA_MAP_CONFIG.zoom,
    bounds: null,
  });

  const [mapStatus, setMapStatus] = useState(
    'Click any marker or search any Indian city/town to fetch live weather from Open-Meteo.'
  );

  const [activeRoutePoint, setActiveRoutePoint] = useState(null);
  const [isSavingAlertCity, setIsSavingAlertCity] = useState(false);
  const [saveAlertFeedback, setSaveAlertFeedback] = useState('');

  const searchAbortRef = useRef(null);
  const skipNextSuggestRef = useRef(false);
  const activeWeatherRequestIdRef = useRef(null);

  const featuredCities = useMemo(
    () =>
      INDIA_LOCATIONS.filter((loc) =>
        FEATURED_SAMPLE_CITY_IDS.includes(loc.id)
      ),
    []
  );

  const allKnownLocations = useMemo(() => {
    const knownIds = new Set(INDIA_LOCATIONS.map((loc) => loc.id));
    const extras = customLocations.filter((loc) => !knownIds.has(loc.id));
    return [...INDIA_LOCATIONS, ...extras];
  }, [customLocations]);

  const handleSearchInputChange = (event) => {
    const nextValue = event.target.value;
    setSearchQuery(nextValue);

    const trimmed = nextValue.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setIsSearchingOsm(false);
    } else {
      setSuggestions(searchLocalIndiaLocations(trimmed, 5));
    }
  };

  // Debounced OpenStreetMap Nominatim lookup for nationwide cities & towns
  useEffect(() => {
    if (skipNextSuggestRef.current) {
      skipNextSuggestRef.current = false;
      return undefined;
    }

    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      return undefined;
    }

    const timer = setTimeout(async () => {
      if (searchAbortRef.current) {
        searchAbortRef.current.abort();
      }
      const controller = new AbortController();
      searchAbortRef.current = controller;
      setIsSearchingOsm(true);

      try {
        const { results } = await searchAllIndianLocations(trimmed, {
          signal: controller.signal,
        });
        setSuggestions(results);
      } catch (err) {
        if (err.name !== 'AbortError') {
          setSuggestions(searchLocalIndiaLocations(trimmed, 5));
        }
      } finally {
        setIsSearchingOsm(false);
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      if (searchAbortRef.current) {
        searchAbortRef.current.abort();
      }
    };
  }, [searchQuery]);

  const handleViewportChange = useCallback((nextViewport) => {
    setViewport((prev) => {
      if (
        prev.zoom === nextViewport.zoom &&
        prev.bounds &&
        nextViewport.bounds &&
        prev.bounds.equals(nextViewport.bounds)
      ) {
        return prev;
      }
      return nextViewport;
    });
  }, []);

  const selectLocation = useCallback(
    async (location, { forceRefresh = false } = {}) => {
      skipNextSuggestRef.current = true;
      setSuggestions([]);
      setSearchQuery(`${location.city}, ${location.state}`);
      setSelectedLocation(location);
      setSaveAlertFeedback('');

      if (location.isOsmSearchResult) {
        setCustomLocations((prev) =>
          prev.some((item) => item.id === location.id)
            ? prev
            : [...prev, location]
        );
      }

      const targetZoom = location.tier === 'town' ? 10 : 8;
      setMapView({
        center: location.coordinates,
        zoom: targetZoom,
      });

      const requestToken = `${location.id}:${Date.now()}`;
      activeWeatherRequestIdRef.current = requestToken;
      setIsLoadingWeather(true);
      setMapStatus(`Fetching live weather from Open-Meteo for ${location.city}...`);

      const weatherResult = await fetchLocationWeather(location, {
        forceRefresh,
      });

      // Ignore stale responses if the user selected a different location meanwhile
      if (activeWeatherRequestIdRef.current !== requestToken) {
        return;
      }

      setSelectedWeather(weatherResult);
      setIsLoadingWeather(false);

      // Sync both live readings and API errors into liveWeatherById so the
      // map marker popup always matches SelectedLocationPanel.
      setLiveWeatherById((prev) => ({
        ...prev,
        [location.id]: weatherResult,
      }));

      if (weatherResult.status === 'live') {
        setMapStatus(
          `${weatherResult.fromCache ? 'Cached live' : 'Live'} Open-Meteo data for ${location.city}: ${weatherResult.temperature}, ${weatherResult.visibility} visibility (${weatherResult.fogRisk} risk).`
        );
      } else {
        setMapStatus(
          `Could not fetch live weather for ${location.city}: ${weatherResult.errorMessage}`
        );
      }
    },
    []
  );

  const handleRetryWeather = useCallback(
    (location) => {
      selectLocation(location, { forceRefresh: true });
    },
    [selectLocation]
  );

  const handleSearchSubmit = async (event) => {
    event.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setMapStatus('Enter any Indian city or town name to search on the map.');
      return;
    }

    setIsSearchingOsm(true);
    try {
      const { results, source } = await searchAllIndianLocations(trimmed);
      if (results.length > 0) {
        await selectLocation(results[0]);
      } else {
        setMapStatus(
          source === 'local-fallback'
            ? `No local match for "${trimmed}". Check your internet connection to search all OpenStreetMap towns in India.`
            : `No Indian city or town found matching "${trimmed}".`
        );
      }
    } catch {
      setMapStatus(`Could not complete search for "${trimmed}".`);
    } finally {
      setIsSearchingOsm(false);
    }
  };

  const handleResetView = () => {
    activeWeatherRequestIdRef.current = null;
    setSelectedLocation(null);
    setSelectedWeather(null);
    setActiveRoutePoint(null);
    setSaveAlertFeedback('');
    setIsLoadingWeather(false);
    setSearchQuery('');
    setSuggestions([]);
    if (onClearRoute) {
      onClearRoute();
    }
    setMapView({
      center: INDIA_MAP_CONFIG.center,
      zoom: INDIA_MAP_CONFIG.zoom,
    });
    setMapStatus(
      'Viewing full India map. Click any city or search a location for live Open-Meteo readings.'
    );
  };

  const handleClusterClick = useCallback(
    (cluster) => {
      const nextZoom = Math.min(viewport.zoom + 2, INDIA_MAP_CONFIG.maxZoom);
      setMapView({
        center: cluster.coordinates,
        zoom: nextZoom,
      });
      setMapStatus(
        `Zoomed into cluster of ${cluster.count} locations (Zoom ${nextZoom}).`
      );
    },
    [viewport.zoom]
  );

  const isSavableLocation = useMemo(() => {
    if (!selectedLocation) return false;
    const isRouteCheckpoint =
      selectedLocation.placeType === 'route checkpoint' ||
      String(selectedLocation.id || '').startsWith('route-cp-');
    return !isRouteCheckpoint;
  }, [selectedLocation]);
  const isSelectedLocationSaved = useMemo(() => {
    if (!selectedLocation) return false;
    const selId = selectedLocation.cityId || selectedLocation.id;
    const selCity = (selectedLocation.city || '').toLowerCase();
    const selState = (selectedLocation.state || '').toLowerCase();

    return savedAlertCities.some((item) => {
      const itemId = item.cityId || item.id;
      return (
        itemId === selId ||
        ((item.city || '').toLowerCase() === selCity &&
          (item.state || '').toLowerCase() === selState)
      );
    });
  }, [selectedLocation, savedAlertCities]);

  const handleSaveToAlerts = useCallback(
    async (location) => {
      if (!onSaveCityToAlerts || !location) return;
      setIsSavingAlertCity(true);
      setSaveAlertFeedback('');
      try {
        const result = await onSaveCityToAlerts(location);
        if (result?.alreadySaved) {
          setSaveAlertFeedback(
            `${location.city} is already in your monitored alert cities.`
          );
        } else if (result?.persistedToBackend === false) {
          setSaveAlertFeedback(
            `Added ${location.city} to Alert Monitor for this session (backend unavailable for persistence).`
          );
        } else {
          setSaveAlertFeedback(
            `Saved ${location.city} to My Alert Cities.`
          );
        }
      } catch {
        setSaveAlertFeedback(
          `Could not save ${location.city} right now. Please try again.`
        );
      } finally {
        setIsSavingAlertCity(false);
      }
    },
    [onSaveCityToAlerts]
  );

  // Compute visible markers -> prefer live Open-Meteo data if fetched, else sample/unavailable -> cluster
  const clusteredMarkers = useMemo(() => {
    const visible = filterLocationsByZoomAndBounds(
      allKnownLocations,
      viewport.zoom,
      viewport.bounds,
      selectedLocation
    ).filter((loc) => {
      if (!activeRoute) return true;
      return (
        loc.id !== activeRoute.origin?.id &&
        loc.id !== activeRoute.destination?.id
      );
    });

    const enriched = visible.map((location) => ({
      location,
      weather: liveWeatherById[location.id] || getWeatherSnapshot(location),
    }));

    return clusterMapLocations(
      enriched,
      viewport.zoom,
      selectedLocation?.id || null
    );
  }, [
    allKnownLocations,
    viewport,
    selectedLocation,
    liveWeatherById,
    activeRoute,
  ]);

  return (
    <section id="live-fog-map" className="live-map-section">
      <div className="container">
        <div className="section-header">
          <div>
            <span className="section-eyebrow">India-Wide Spatial Monitor</span>
            <h2 className="section-title">Live Fog Map — All India</h2>
            <p className="section-subtitle">
              Search any Indian city or town to fetch real-time temperature,
              humidity, wind speed, and visibility from Open-Meteo.
            </p>
          </div>
          <span className="sample-badge">
            <span className="sample-badge-dot" aria-hidden="true" />
            Open-Meteo Live API + Sample Previews
          </span>
        </div>

        <div className="live-map-shell">
          {/* Search Bar + Suggestions + Zoom Tier Status */}
          <div className="map-toolbar">
            <div className="map-search-container">
              <form className="map-search-form" onSubmit={handleSearchSubmit}>
                <label htmlFor="map-city-search" className="sr-only">
                  Search any Indian city or town
                </label>
                <div className="map-search-input-wrap">
                  <span className="map-search-icon">
                    <SearchIcon size={17} />
                  </span>
                  <input
                    id="map-city-search"
                    type="text"
                    className="map-search-input"
                    placeholder="Search any Indian city or town (e.g. Delhi, Shimla, Bareilly, Kochi, Varanasi)..."
                    value={searchQuery}
                    onChange={handleSearchInputChange}
                    autoComplete="off"
                  />
                  {(isSearchingOsm || isLoadingWeather) && (
                    <span className="map-searching-tag">
                      {isLoadingWeather ? 'Fetching weather...' : 'Searching...'}
                    </span>
                  )}
                </div>
                <button type="submit" className="map-search-btn">
                  Search India
                </button>
                <button
                  type="button"
                  className="map-reset-btn"
                  onClick={handleResetView}
                >
                  India View
                </button>
              </form>

              {suggestions.length > 0 && (
                <ul
                  className="map-suggestions-list"
                  role="listbox"
                  aria-label="Indian location suggestions"
                >
                  {suggestions.map((item) => {
                    const snapshot =
                      liveWeatherById[item.id] || getWeatherSnapshot(item);
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          className="map-suggestion-item"
                          onClick={() => selectLocation(item)}
                        >
                          <div>
                            <span className="suggestion-city">{item.city}</span>
                            <span className="suggestion-state">
                              {' '}
                              — {item.state}
                            </span>
                          </div>
                          <span
                            className={`suggestion-badge ${
                              snapshot.isLive
                                ? 'is-live'
                                : snapshot.status === 'sample'
                                ? 'is-sample'
                                : 'is-unavailable'
                            }`}
                          >
                            {snapshot.isLive
                              ? `Live: ${snapshot.fogRisk}`
                              : snapshot.status === 'sample'
                              ? `Sample: ${snapshot.fogRisk}`
                              : 'Fetch Live Data'}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="map-meta-row">
              <div
                className="map-city-chips"
                role="group"
                aria-label="Quick city stations"
              >
                <span className="chips-label">Quick select:</span>
                {featuredCities.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`map-city-chip ${
                      selectedLocation?.id === item.id ? 'is-active' : ''
                    }`}
                    onClick={() => selectLocation(item)}
                  >
                    {item.city}
                  </button>
                ))}
              </div>

              <span className="zoom-tier-pill">
                Zoom {viewport.zoom} • {getZoomTierDescription(viewport.zoom)}
              </span>
            </div>

            <p className="map-status-line" role="status">
              <MapIcon size={15} />
              <span>{mapStatus}</span>
            </p>
          </div>

          {/* Map + Legend responsive grid */}
          <div className="map-content-grid">
            <div className="leaflet-frame">
              <MapContainer
                center={INDIA_MAP_CONFIG.center}
                zoom={INDIA_MAP_CONFIG.zoom}
                minZoom={INDIA_MAP_CONFIG.minZoom}
                maxZoom={INDIA_MAP_CONFIG.maxZoom}
                scrollWheelZoom={true}
                className="fog-leaflet-map"
              >
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />

                <MapViewController
                  targetCenter={mapView.center}
                  targetZoom={mapView.zoom}
                  fitBoundsPositions={activeRoute?.polylinePositions || null}
                  onViewportChange={handleViewportChange}
                />

                {activeRoute?.polylinePositions && (
                  <>
                    <Polyline
                      positions={activeRoute.polylinePositions}
                      pathOptions={{
                        color: '#0b1d3a',
                        weight: 8,
                        opacity: 0.45,
                      }}
                    />
                    <Polyline
                      positions={activeRoute.polylinePositions}
                      pathOptions={{
                        color: '#0ea5e9',
                        weight: 5,
                        opacity: 0.92,
                      }}
                    />
                  </>
                )}

                {clusteredMarkers.map((entry) =>
                  entry.isCluster ? (
                    <FogClusterMarker
                      key={entry.id}
                      cluster={entry}
                      onClusterClick={handleClusterClick}
                    />
                  ) : (
                    <FogMapMarker
                      key={entry.id}
                      location={entry.location}
                      weather={entry.weather}
                      isSelected={selectedLocation?.id === entry.location.id}
                      isLoadingWeather={
                        isLoadingWeather &&
                        selectedLocation?.id === entry.location.id
                      }
                      onSelect={selectLocation}
                    />
                  )
                )}

                {activeRoute?.sampledPoints?.map((point) => {
                  const pointWeather =
                    liveWeatherById[point.id] || point.weather;
                  return (
                    <FogMapMarker
                      key={point.id}
                      location={point}
                      weather={pointWeather}
                      isSelected={activeRoutePoint?.id === point.id}
                      isLoadingWeather={
                        isLoadingWeather &&
                        selectedLocation?.id === point.id
                      }
                      onSelect={(pt) => {
                        setActiveRoutePoint(pt);
                        setSelectedLocation(pt);
                        setSelectedWeather(liveWeatherById[pt.id] || pt.weather);
                        setSaveAlertFeedback('');
                      }}
                    />
                  );
                })}
              </MapContainer>
            </div>

            <FogMapLegend />
          </div>

          {/* Detailed Fog-Risk & Data-Source Panel for the Selected Location */}
          <SelectedLocationPanel
            location={selectedLocation}
            weather={selectedWeather}
            isLoadingWeather={isLoadingWeather}
            onRetryWeather={handleRetryWeather}
            isSavedAlertCity={isSelectedLocationSaved}
            isSavingAlertCity={isSavingAlertCity}
            saveAlertFeedback={saveAlertFeedback}
            onSaveToAlerts={
              onSaveCityToAlerts && isSavableLocation
                ? handleSaveToAlerts
                : undefined
            }
          />
        </div>
      </div>
    </section>
  );
}
