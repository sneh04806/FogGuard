import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  deleteAlertCity,
  fetchAlertPreferences,
  fetchBackendAlerts,
  fetchSavedCities,
  isBackendConfigured,
  sanitizeCityId,
  saveAlertCity,
  saveAlertPreferences,
} from '../../services/backendApiService';
import { searchAllIndianLocations } from '../../services/indiaGeoService';
import {
  ALERT_RULE_LEGEND,
  ALERT_THRESHOLDS,
  evaluateVisibilityAlert,
  fetchCityAlertWeather,
  formatAlertTimestamp,
  getCitySampleAlertWeather,
  getDefaultMonitoredCities,
  getQuickAlertCities,
} from '../../services/weatherAlertService';
import LocationAutocompleteInput from '../route/LocationAutocompleteInput';
import {
  AlertTriangleIcon,
  BellIcon,
  ClockIcon,
  CloseIcon,
  DropletIcon,
  EyeIcon,
  RefreshIcon,
  ShieldIcon,
  ThermometerIcon,
} from '../Icons';
import './WeatherAlerts.css';

const FILTER_OPTIONS = [
  { id: 'all', label: 'All Cities' },
  { id: 'alerts', label: 'Active Warnings' },
  { id: 'severe', label: 'Severe (Red)' },
  { id: 'warning', label: 'Fog Warning (Orange)' },
  { id: 'clear', label: 'Clear & Watch' },
];

const DEFAULT_PREFERENCES = {
  severeBelowMeters: ALERT_THRESHOLDS.SEVERE_BELOW_METERS,
  warningBelowMeters: ALERT_THRESHOLDS.WARNING_BELOW_METERS,
  defaultFilter: 'all',
  autoRefreshEnabled: true,
};

function findMatchingCity(cities, candidate) {
  const targetId = candidate.cityId || candidate.id;
  const targetCity = (candidate.city || '').toLowerCase();
  const targetState = (candidate.state || '').toLowerCase();

  return cities.find((existing) => {
    const existingId = existing.cityId || existing.id;
    return (
      existingId === targetId ||
      ((existing.city || '').toLowerCase() === targetCity &&
        (existing.state || '').toLowerCase() === targetState)
    );
  });
}

function buildLoadingMap(cities) {
  const next = {};
  for (const city of cities) {
    next[city.id] = {
      weather: null,
      checkedAtIso: null,
      isLoading: true,
    };
  }
  return next;
}

export default function WeatherAlerts({
  onSavedCitiesChange,
  incomingMapCity = null,
}) {
  const [monitoredCities, setMonitoredCities] = useState(() =>
    getDefaultMonitoredCities()
  );
  const [alertsByCityId, setAlertsByCityId] = useState(() =>
    buildLoadingMap(getDefaultMonitoredCities())
  );

  const [dataMode, setDataMode] = useState('live'); // 'live' | 'sample'
  const [searchText, setSearchText] = useState('');
  const [selectedSearchCity, setSelectedSearchCity] = useState(null);
  const [searchFeedback, setSearchFeedback] = useState('');
  const [isAddingCity, setIsAddingCity] = useState(false);

  const [preferences, setPreferences] = useState(DEFAULT_PREFERENCES);
  const [prefDraft, setPrefDraft] = useState(DEFAULT_PREFERENCES);
  const [isPrefsOpen, setIsPrefsOpen] = useState(false);
  const [isSavingPrefs, setIsSavingPrefs] = useState(false);
  const [prefsFeedback, setPrefsFeedback] = useState('');

  const [backendStatus, setBackendStatus] = useState({
    configured: isBackendConfigured(),
    connected: false,
    storageBackend: null,
    notice: '',
  });

  const [activeFilter, setActiveFilter] = useState('all');
  const [isRefreshingAll, setIsRefreshingAll] = useState(false);
  const [lastBatchCheckedIso, setLastBatchCheckedIso] = useState(null);

  const requestTokenByCityRef = useRef({});
  const lastProcessedMapTokenRef = useRef(null);
  const dataModeRef = useRef(dataMode);
  const monitoredCitiesRef = useRef(monitoredCities);
  const isMountedRef = useRef(true);

  useEffect(() => {
    dataModeRef.current = dataMode;
  }, [dataMode]);

  useEffect(() => {
    monitoredCitiesRef.current = monitoredCities;
  }, [monitoredCities]);

  const quickCities = useMemo(() => getQuickAlertCities(), []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadLiveCity = useCallback(async (city, { forceRefresh = false } = {}) => {
    const token = (requestTokenByCityRef.current[city.id] || 0) + 1;
    requestTokenByCityRef.current[city.id] = token;

    setAlertsByCityId((prev) => ({
      ...prev,
      [city.id]: {
        weather: prev[city.id]?.weather || null,
        checkedAtIso: prev[city.id]?.checkedAtIso || null,
        isLoading: true,
      },
    }));

    const result = await fetchCityAlertWeather(city, { forceRefresh });

    if (!isMountedRef.current) return;
    if (requestTokenByCityRef.current[city.id] !== token) return;

    setAlertsByCityId((prev) => ({
      ...prev,
      [city.id]: {
        weather: result.weather,
        checkedAtIso: result.checkedAtIso,
        isLoading: false,
      },
    }));
    setLastBatchCheckedIso(result.checkedAtIso);
  }, []);

  useEffect(() => {
    onSavedCitiesChange?.(monitoredCities);
  }, [monitoredCities, onSavedCitiesChange]);

  const loadBrowserBatch = useCallback(async (cities, isCancelled) => {
    const results = await Promise.all(
      cities.map(async (city) => {
        const token = (requestTokenByCityRef.current[city.id] || 0) + 1;
        requestTokenByCityRef.current[city.id] = token;
        const res = await fetchCityAlertWeather(city);
        return { cityId: city.id, token, ...res };
      })
    );

    if (isCancelled() || !isMountedRef.current) return;

    setAlertsByCityId((prev) => {
      const next = { ...prev };
      for (const item of results) {
        if (requestTokenByCityRef.current[item.cityId] === item.token) {
          next[item.cityId] = {
            weather: item.weather,
            checkedAtIso: item.checkedAtIso,
            isLoading: false,
          };
        }
      }
      return next;
    });
    setLastBatchCheckedIso(new Date().toISOString());
  }, []);

  // Load saved cities & preferences from backend (if configured), then load live alerts
  useEffect(() => {
    let cancelled = false;
    const isCancelled = () => cancelled;

    async function hydrateFromBackendAndLoad() {
      const defaultCities = getDefaultMonitoredCities();

      if (!isBackendConfigured()) {
        await loadBrowserBatch(defaultCities, isCancelled);
        return;
      }

      try {
        const [citiesRes, prefsRes] = await Promise.all([
          fetchSavedCities(),
          fetchAlertPreferences(),
        ]);

        if (cancelled || !isMountedRef.current) return;

        const loadedCities = Array.isArray(citiesRes?.cities)
          ? citiesRes.cities.map((c) => ({ ...c, id: c.id || c.cityId }))
          : defaultCities;

        const loadedPrefs = {
          ...DEFAULT_PREFERENCES,
          ...(prefsRes?.preferences || {}),
        };

        setMonitoredCities(loadedCities);
        setPreferences(loadedPrefs);
        setPrefDraft(loadedPrefs);
        setActiveFilter(loadedPrefs.defaultFilter || 'all');
        setBackendStatus({
          configured: true,
          connected: true,
          storageBackend: citiesRes?.storageBackend || null,
          notice: '',
        });

        if (loadedCities.length === 0) {
          setAlertsByCityId({});
          return;
        }

        if (loadedPrefs.autoRefreshEnabled === false) {
          const pausedMap = {};
          for (const city of loadedCities) {
            pausedMap[city.id] = {
              weather: null,
              checkedAtIso: null,
              isLoading: false,
            };
          }
          setAlertsByCityId(pausedMap);
          setSearchFeedback(
            'Auto-load is paused in your Alert Preferences. Click "Refresh Live" to fetch readings.'
          );
          return;
        }

        setAlertsByCityId(buildLoadingMap(loadedCities));

        try {
          const alertsRes = await fetchBackendAlerts();
          if (cancelled || !isMountedRef.current) return;

          const nextAlerts = {};
          for (const entry of alertsRes?.alerts || []) {
            const cid = entry.city?.id || entry.city?.cityId;
            if (!cid) continue;
            nextAlerts[cid] = {
              weather: entry.weather,
              checkedAtIso: entry.checkedAtIso || alertsRes.checkedAtIso,
              isLoading: false,
            };
          }
          setAlertsByCityId(nextAlerts);
          setLastBatchCheckedIso(
            alertsRes?.checkedAtIso || new Date().toISOString()
          );
        } catch {
          // If /alerts fails, preserve loaded cities and fall back to browser Open-Meteo calls
          if (!cancelled && isMountedRef.current) {
            await loadBrowserBatch(loadedCities, isCancelled);
          }
        }
      } catch {
        if (cancelled || !isMountedRef.current) return;

        setBackendStatus({
          configured: true,
          connected: false,
          storageBackend: null,
          notice:
            'Local backend not reachable — running in browser-only live mode. Changes will not persist after refresh.',
        });
        await loadBrowserBatch(defaultCities, isCancelled);
      }
    }

    hydrateFromBackendAndLoad();

    return () => {
      cancelled = true;
    };
  }, [loadBrowserBatch]);

  // Sync cities added via LiveFogMap -> SelectedLocationPanel ("Save to My Alert Cities")
  useEffect(() => {
    if (!incomingMapCity?.city) return;
    if (lastProcessedMapTokenRef.current === incomingMapCity.token) return;
    lastProcessedMapTokenRef.current = incomingMapCity.token;

    const incoming = {
      ...incomingMapCity.city,
      id: incomingMapCity.city.id || incomingMapCity.city.cityId,
    };

    const currentCities = monitoredCitiesRef.current;
    const alreadyExists = Boolean(findMatchingCity(currentCities, incoming));
    const nextCities = alreadyExists
      ? currentCities
      : [incoming, ...currentCities];

    if (!alreadyExists) {
      setMonitoredCities(nextCities);
    }

    if (dataModeRef.current === 'sample') {
      setDataMode('live');
      setSearchFeedback('');
      setAlertsByCityId(buildLoadingMap(nextCities));
      loadBrowserBatch(nextCities, () => false);
    } else {
      loadLiveCity(incoming);
    }
  }, [incomingMapCity, loadBrowserBatch, loadLiveCity]);

  const refreshAllLive = async (citiesToRefresh = monitoredCities) => {
    setDataMode('live');
    setIsRefreshingAll(true);
    try {
      if (isBackendConfigured() && citiesToRefresh === monitoredCities) {
        try {
          setAlertsByCityId(buildLoadingMap(citiesToRefresh));
          const alertsRes = await fetchBackendAlerts({ refresh: true });
          if (!isMountedRef.current) return;

          const nextAlerts = {};
          for (const entry of alertsRes?.alerts || []) {
            const cid = entry.city?.id || entry.city?.cityId;
            if (!cid) continue;
            nextAlerts[cid] = {
              weather: entry.weather,
              checkedAtIso: entry.checkedAtIso || alertsRes.checkedAtIso,
              isLoading: false,
            };
          }
          setAlertsByCityId(nextAlerts);
          setLastBatchCheckedIso(
            alertsRes?.checkedAtIso || new Date().toISOString()
          );
          setBackendStatus((prev) => ({
            ...prev,
            connected: true,
            storageBackend: alertsRes?.storageBackend || prev.storageBackend,
            notice: '',
          }));
          return;
        } catch {
          if (!isMountedRef.current) return;
          setBackendStatus((prev) => ({
            ...prev,
            connected: false,
            notice:
              'Local backend unavailable — refreshed live Open-Meteo readings directly in browser.',
          }));
        }
      }

      await Promise.all(
        citiesToRefresh.map((city) => loadLiveCity(city, { forceRefresh: true }))
      );
      if (isMountedRef.current) {
        setLastBatchCheckedIso(new Date().toISOString());
      }
    } finally {
      if (isMountedRef.current) {
        setIsRefreshingAll(false);
      }
    }
  };

  const handleToggleSamplePreview = async () => {
    if (dataMode === 'live') {
      setDataMode('sample');
      setSearchFeedback(
        'Showing static sample previews where available (not live Open-Meteo data).'
      );
      const sampleMap = {};
      for (const city of monitoredCities) {
        const sampleRes = getCitySampleAlertWeather(city);
        sampleMap[city.id] = {
          weather: sampleRes.weather,
          checkedAtIso: null,
          isLoading: false,
        };
      }
      setAlertsByCityId(sampleMap);
      return;
    }

    setSearchFeedback('');
    await refreshAllLive(monitoredCities);
  };

  const addAndMonitorCity = async (cityObj) => {
    setSearchFeedback('');
    const matched = findMatchingCity(monitoredCities, cityObj);
    const alreadyExists = Boolean(matched);
    const normalizedId = sanitizeCityId(cityObj.id || cityObj.cityId);
    const normalizedCity = {
      ...cityObj,
      id: normalizedId,
      cityId: normalizedId,
    };
    const targetCity = matched || normalizedCity;

    let nextCities = monitoredCities;
    if (!alreadyExists) {
      nextCities = [normalizedCity, ...monitoredCities];
      setMonitoredCities(nextCities);

      if (isBackendConfigured()) {
        try {
          await saveAlertCity(normalizedCity);
          if (isMountedRef.current) {
            setBackendStatus((prev) => ({
              ...prev,
              connected: true,
              notice: '',
            }));
          }
        } catch {
          if (isMountedRef.current) {
            setSearchFeedback(
              `Added ${normalizedCity.city} for this session (backend unavailable — will not persist after refresh).`
            );
          }
        }
      }
    }

    if (dataMode === 'sample') {
      setDataMode('live');
      // Reload existing cities in live mode alongside the new city
      await refreshAllLive(nextCities);
    } else {
      await loadLiveCity(targetCity, { forceRefresh: alreadyExists });
    }
  };

  const handleSearchSubmit = async (event) => {
    event.preventDefault();
    setSearchFeedback('');

    if (selectedSearchCity?.coordinates) {
      const cityToAdd = selectedSearchCity;
      setSearchText('');
      setSelectedSearchCity(null);
      await addAndMonitorCity(cityToAdd);
      return;
    }

    const trimmed = searchText.trim();
    if (!trimmed) {
      setSearchFeedback('Enter an Indian city or town name to monitor.');
      return;
    }

    setIsAddingCity(true);
    try {
      const { results } = await searchAllIndianLocations(trimmed);
      if (results.length === 0) {
        setSearchFeedback(
          `No Indian city or town matched "${trimmed}". Try selecting a suggestion from the list.`
        );
        return;
      }
      const chosen = results[0];
      setSearchText('');
      setSelectedSearchCity(null);
      await addAndMonitorCity(chosen);
    } catch {
      setSearchFeedback(
        'Could not look up that location right now. Please select from the city suggestions.'
      );
    } finally {
      if (isMountedRef.current) {
        setIsAddingCity(false);
      }
    }
  };

  const handleSelectSuggestion = async (city) => {
    setSearchText('');
    setSelectedSearchCity(null);
    await addAndMonitorCity(city);
  };

  const handleRemoveCity = async (cityId) => {
    setMonitoredCities((prev) => prev.filter((city) => city.id !== cityId));
    setAlertsByCityId((prev) => {
      const next = { ...prev };
      delete next[cityId];
      return next;
    });

    if (isBackendConfigured()) {
      try {
        await deleteAlertCity(cityId);
      } catch (error) {
        if (error.status !== 404 && isMountedRef.current) {
          setSearchFeedback(
            'Removed from view for this session (could not sync deletion with backend).'
          );
        }
      }
    }
  };

  const applyAndSavePreferences = async (nextPrefsInput) => {
    setPrefsFeedback('');
    const severe = Number(nextPrefsInput.severeBelowMeters);
    const warning = Number(nextPrefsInput.warningBelowMeters);

    if (!Number.isFinite(severe) || severe < 50 || severe > 5000) {
      setPrefsFeedback('Severe threshold must be between 50 m and 5,000 m.');
      return;
    }
    if (!Number.isFinite(warning) || warning < 100 || warning > 10000) {
      setPrefsFeedback('Warning threshold must be between 100 m and 10,000 m.');
      return;
    }
    if (warning <= severe) {
      setPrefsFeedback(
        'Fog Warning threshold must be greater than Severe Fog threshold.'
      );
      return;
    }

    const normalized = {
      severeBelowMeters: Math.round(severe),
      warningBelowMeters: Math.round(warning),
      defaultFilter: nextPrefsInput.defaultFilter || 'all',
      autoRefreshEnabled: Boolean(nextPrefsInput.autoRefreshEnabled),
    };

    setPreferences(normalized);
    setPrefDraft(normalized);
    setActiveFilter(normalized.defaultFilter);

    if (!isBackendConfigured()) {
      setPrefsFeedback('Applied preferences for this session.');
      return;
    }

    setIsSavingPrefs(true);
    try {
      const res = await saveAlertPreferences(normalized);
      if (!isMountedRef.current) return;
      const saved = { ...normalized, ...(res?.preferences || {}) };
      setPreferences(saved);
      setPrefDraft(saved);
      setBackendStatus((prev) => ({ ...prev, connected: true, notice: '' }));
      setPrefsFeedback('Alert preferences saved and applied.');
    } catch {
      if (isMountedRef.current) {
        setPrefsFeedback(
          'Applied preferences for this session (backend unavailable for persistence).'
        );
      }
    } finally {
      if (isMountedRef.current) {
        setIsSavingPrefs(false);
      }
    }
  };

  const handlePreferencesSubmit = async (event) => {
    event.preventDefault();
    await applyAndSavePreferences(prefDraft);
  };

  const handleResetPreferences = async () => {
    await applyAndSavePreferences(DEFAULT_PREFERENCES);
  };

  const handlePreviewSingleSample = (city) => {
    const sampleRes = getCitySampleAlertWeather(city);
    setAlertsByCityId((prev) => ({
      ...prev,
      [city.id]: {
        weather: sampleRes.weather,
        checkedAtIso: null,
        isLoading: false,
      },
    }));
  };

  // Build evaluated cards sorted by severity rank (highest risk first)
  const evaluatedEntries = useMemo(() => {
    return monitoredCities
      .map((city) => {
        const record = alertsByCityId[city.id] || {
          weather: null,
          checkedAtIso: null,
          isLoading: false,
        };
        const evaluation = evaluateVisibilityAlert(record.weather, {
          isLoading: record.isLoading,
          thresholds: {
            severeBelowMeters: preferences.severeBelowMeters,
            warningBelowMeters: preferences.warningBelowMeters,
          },
        });
        return {
          city,
          record,
          evaluation,
        };
      })
      .sort((a, b) => b.evaluation.rank - a.evaluation.rank);
  }, [monitoredCities, alertsByCityId, preferences]);

  const activeLegendItems = useMemo(() => {
    const severeStr = `${preferences.severeBelowMeters.toLocaleString('en-US')} m`;
    const warningMaxStr = `${(preferences.warningBelowMeters - 1).toLocaleString('en-US')} m`;
    const warningStr = `${preferences.warningBelowMeters.toLocaleString('en-US')} m`;

    return ALERT_RULE_LEGEND.map((item) => {
      if (item.id === 'severe') {
        return { ...item, rule: `Visibility < ${severeStr}` };
      }
      if (item.id === 'warning') {
        return { ...item, rule: `Visibility ${severeStr} – ${warningMaxStr}` };
      }
      if (item.id === 'caution') {
        return {
          ...item,
          rule: `>= ${warningStr} with mist risk or missing visibility`,
        };
      }
      if (item.id === 'clear') {
        return { ...item, rule: `Visibility >= ${warningStr} (Low risk)` };
      }
      return item;
    });
  }, [preferences]);

  const counts = useMemo(() => {
    const summary = {
      total: evaluatedEntries.length,
      severe: 0,
      warning: 0,
      cautionOrWatch: 0,
      clear: 0,
      unavailable: 0,
      liveCount: 0,
      sampleCount: 0,
    };

    for (const { record, evaluation } of evaluatedEntries) {
      if (record.weather?.isLive) summary.liveCount += 1;
      if (record.weather?.status === 'sample') summary.sampleCount += 1;

      if (evaluation.severity === 'severe') summary.severe += 1;
      else if (evaluation.severity === 'warning') summary.warning += 1;
      else if (
        evaluation.severity === 'watch' ||
        evaluation.severity === 'caution'
      ) {
        summary.cautionOrWatch += 1;
      } else if (evaluation.severity === 'clear') summary.clear += 1;
      else if (
        evaluation.severity === 'error' ||
        evaluation.severity === 'unavailable'
      ) {
        summary.unavailable += 1;
      }
    }
    return summary;
  }, [evaluatedEntries]);

  const filteredEntries = useMemo(() => {
    if (activeFilter === 'all') return evaluatedEntries;
    if (activeFilter === 'alerts') {
      return evaluatedEntries.filter(
        ({ evaluation }) =>
          evaluation.severity === 'severe' ||
          evaluation.severity === 'warning' ||
          evaluation.severity === 'watch' ||
          evaluation.severity === 'caution'
      );
    }
    if (activeFilter === 'severe') {
      return evaluatedEntries.filter(
        ({ evaluation }) => evaluation.severity === 'severe'
      );
    }
    if (activeFilter === 'warning') {
      return evaluatedEntries.filter(
        ({ evaluation }) => evaluation.severity === 'warning'
      );
    }
    return evaluatedEntries.filter(
      ({ evaluation }) =>
        evaluation.severity === 'clear' || evaluation.severity === 'watch'
    );
  }, [evaluatedEntries, activeFilter]);

  const monitoredIdSet = useMemo(
    () => new Set(monitoredCities.map((c) => c.id)),
    [monitoredCities]
  );

  return (
    <section id="weather-alerts" className="alerts-section">
      <div className="container">
        <div className="section-header">
          <div>
            <span className="section-eyebrow">Real-Time Weather Alerts</span>
            <h2 className="section-title">
              City Fog &amp; Visibility Alert Monitor
            </h2>
            <p className="section-subtitle">
              Track live Open-Meteo visibility, temperature, and humidity across
              selected Indian cities with clear prototype fog warnings.
            </p>
          </div>

          <div className="alerts-header-badges">
            <span
              className={`alerts-mode-badge ${
                dataMode === 'sample' ? 'is-sample' : 'is-live'
              }`}
            >
              <span className="alerts-mode-dot" aria-hidden="true" />
              {dataMode === 'sample'
                ? 'Sample Data • Static Preview (Not Live)'
                : `Live Open-Meteo API${
                    lastBatchCheckedIso
                      ? ` • ${formatAlertTimestamp({
                          checkedAtIso: lastBatchCheckedIso,
                          status: 'live',
                        })}`
                      : ''
                  }`}
            </span>
          </div>
        </div>

        <div className="alerts-shell">
          {/* Prototype Alert Threshold Legend */}
          <div className="alerts-rules-strip" role="region" aria-label="Prototype alert thresholds">
            <div className="alerts-rules-grid">
              {activeLegendItems.map((item) => (
                <div
                  key={item.id}
                  className={`alert-rule-chip is-${item.tone}`}
                >
                  <div className="alert-rule-top">
                    <span className={`alert-rule-dot is-${item.tone}`} aria-hidden="true" />
                    <strong className="alert-rule-name">{item.label}</strong>
                  </div>
                  <span className="alert-rule-threshold">{item.rule}</span>
                </div>
              ))}
            </div>
            <p className="alerts-prototype-note">
              <ShieldIcon size={15} />
              <span>
                Prototype alert rules only (&lt;{' '}
                {preferences.severeBelowMeters.toLocaleString('en-US')} m severe,
                &lt; {preferences.warningBelowMeters.toLocaleString('en-US')} m
                fog warning, &gt;={' '}
                {preferences.warningBelowMeters.toLocaleString('en-US')} m no
                visibility-based alert) — not certified road-safety standards.
              </span>
            </p>
          </div>

          {backendStatus.notice && (
            <p className="alerts-backend-notice" role="status">
              {backendStatus.notice}
            </p>
          )}

          {/* Search & Actions Bar */}
          <form className="alerts-controls-form" onSubmit={handleSearchSubmit}>
            <div className="alerts-search-row">
              <div className="alerts-search-input-col">
                <LocationAutocompleteInput
                  id="alerts-city-search"
                  label="Search & Add Indian City"
                  placeholder="Search any Indian city or town (e.g. Delhi, Amritsar, Pune)..."
                  value={searchText}
                  hasSelectedLocation={Boolean(selectedSearchCity)}
                  onInputChange={(text) => {
                    setSearchText(text);
                    setSelectedSearchCity(null);
                    setSearchFeedback('');
                  }}
                  onSelectLocation={handleSelectSuggestion}
                />
              </div>

              <div className="alerts-action-buttons">
                <button
                  type="submit"
                  className="alerts-primary-btn"
                  disabled={isAddingCity}
                >
                  <BellIcon size={17} />
                  <span>{isAddingCity ? 'Adding...' : 'Monitor City'}</span>
                </button>

                <button
                  type="button"
                  className="alerts-refresh-btn"
                  onClick={() => refreshAllLive()}
                  disabled={isRefreshingAll || monitoredCities.length === 0}
                >
                  <RefreshIcon size={16} />
                  <span>
                    {isRefreshingAll ? 'Refreshing...' : 'Refresh Live'}
                  </span>
                </button>

                <button
                  type="button"
                  className={`alerts-sample-toggle-btn ${
                    dataMode === 'sample' ? 'is-active' : ''
                  }`}
                  onClick={handleToggleSamplePreview}
                  disabled={isRefreshingAll || monitoredCities.length === 0}
                >
                  {dataMode === 'sample'
                    ? 'Switch to Live Weather'
                    : 'Preview Sample Data'}
                </button>

                <button
                  type="button"
                  className={`alerts-prefs-toggle-btn ${
                    isPrefsOpen ? 'is-active' : ''
                  }`}
                  onClick={() => {
                    setPrefsFeedback('');
                    setIsPrefsOpen((prev) => !prev);
                  }}
                  aria-expanded={isPrefsOpen}
                >
                  {isPrefsOpen ? 'Hide Preferences' : 'Alert Preferences'}
                </button>
              </div>
            </div>

            {searchFeedback && (
              <p className="alerts-feedback-banner" role="status">
                {searchFeedback}
              </p>
            )}

            {/* Quick-Add Popular Indian Cities */}
            <div className="alerts-quick-cities">
              <span className="alerts-quick-label">Quick add cities:</span>
              <div className="alerts-quick-chips">
                {quickCities.map((city) => {
                  const isAdded = monitoredIdSet.has(city.id);
                  return (
                    <button
                      key={city.id}
                      type="button"
                      className={`alerts-quick-chip ${isAdded ? 'is-added' : ''}`}
                      onClick={() => addAndMonitorCity(city)}
                      disabled={isRefreshingAll}
                      title={
                        isAdded
                          ? `${city.city} is already monitored (click to refresh)`
                          : `Add ${city.city} to alerts monitor`
                      }
                    >
                      <span>{isAdded ? `✓ ${city.city}` : `+ ${city.city}`}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </form>

          {isPrefsOpen && (
            <form
              className="alerts-prefs-panel"
              onSubmit={handlePreferencesSubmit}
              aria-label="Alert preferences"
            >
              <div className="alerts-prefs-header">
                <div>
                  <h3 className="alerts-prefs-title">
                    Alert Threshold &amp; Monitor Preferences
                  </h3>
                  <p className="alerts-prefs-subtitle">
                    Customize visibility warning thresholds and default dashboard
                    behavior. Saved per browser profile.
                  </p>
                </div>
                {backendStatus.connected && (
                  <span className="alerts-prefs-sync-pill">
                    Synced with Backend (
                    {backendStatus.storageBackend === 'dynamodb'
                      ? 'DynamoDB'
                      : 'Local Dev Store'}
                    )
                  </span>
                )}
              </div>

              <div className="alerts-prefs-grid">
                <label className="alerts-pref-field">
                  <span>Severe Fog Below (m)</span>
                  <input
                    type="number"
                    min="50"
                    max="5000"
                    step="50"
                    value={prefDraft.severeBelowMeters}
                    onChange={(e) =>
                      setPrefDraft((prev) => ({
                        ...prev,
                        severeBelowMeters: e.target.value,
                      }))
                    }
                  />
                </label>

                <label className="alerts-pref-field">
                  <span>Fog Warning Below (m)</span>
                  <input
                    type="number"
                    min="100"
                    max="10000"
                    step="50"
                    value={prefDraft.warningBelowMeters}
                    onChange={(e) =>
                      setPrefDraft((prev) => ({
                        ...prev,
                        warningBelowMeters: e.target.value,
                      }))
                    }
                  />
                </label>

                <label className="alerts-pref-field">
                  <span>Default Filter Tab</span>
                  <select
                    value={prefDraft.defaultFilter}
                    onChange={(e) =>
                      setPrefDraft((prev) => ({
                        ...prev,
                        defaultFilter: e.target.value,
                      }))
                    }
                  >
                    {FILTER_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="alerts-pref-checkbox">
                  <input
                    type="checkbox"
                    checked={Boolean(prefDraft.autoRefreshEnabled)}
                    onChange={(e) =>
                      setPrefDraft((prev) => ({
                        ...prev,
                        autoRefreshEnabled: e.target.checked,
                      }))
                    }
                  />
                  <span>Auto-load live alerts on page open</span>
                </label>
              </div>

              <div className="alerts-prefs-actions">
                <button
                  type="submit"
                  className="alerts-primary-btn"
                  disabled={isSavingPrefs}
                >
                  {isSavingPrefs ? 'Saving...' : 'Save Preferences'}
                </button>
                <button
                  type="button"
                  className="alerts-sample-toggle-btn"
                  onClick={handleResetPreferences}
                  disabled={isSavingPrefs}
                >
                  Reset Defaults
                </button>
              </div>

              {prefsFeedback && (
                <p className="alerts-feedback-banner" role="status">
                  {prefsFeedback}
                </p>
              )}
            </form>
          )}

          {/* Summary Counts & Filter Tabs */}
          <div className="alerts-toolbar">
            <div className="alerts-summary-counts" aria-label="Alert summary counts">
              <span className="summary-count-pill">
                Monitored: <strong>{counts.total}</strong>
              </span>
              <span className="summary-count-pill is-red">
                Severe: <strong>{counts.severe}</strong>
              </span>
              <span className="summary-count-pill is-orange">
                Fog Warning: <strong>{counts.warning}</strong>
              </span>
              <span className="summary-count-pill is-yellow">
                Watch / Caution: <strong>{counts.cautionOrWatch}</strong>
              </span>
              <span className="summary-count-pill is-clear">
                Clear: <strong>{counts.clear}</strong>
              </span>
              {counts.unavailable > 0 && (
                <span className="summary-count-pill is-unavailable">
                  Unavailable: <strong>{counts.unavailable}</strong>
                </span>
              )}
            </div>

            <div className="alerts-filter-tabs" role="tablist" aria-label="Filter city alerts">
              {FILTER_OPTIONS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeFilter === tab.id}
                  className={`alerts-filter-tab ${
                    activeFilter === tab.id ? 'is-active' : ''
                  }`}
                  onClick={() => setActiveFilter(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* City Alert Cards */}
          {monitoredCities.length === 0 ? (
            <div className="alerts-empty-state">
              <BellIcon size={26} />
              <h3>No cities currently monitored</h3>
              <p>
                Search for any Indian city above or click a quick-add city chip
                to start monitoring live fog alerts.
              </p>
            </div>
          ) : filteredEntries.length === 0 ? (
            <div className="alerts-empty-state">
              <ShieldIcon size={26} />
              <h3>No cities match this alert filter</h3>
              <p>
                None of your monitored cities currently fall under the selected
                filter. Switch to &ldquo;All Cities&rdquo; to see every monitored
                location.
              </p>
            </div>
          ) : (
            <div className="alerts-cards-grid">
              {filteredEntries.map(({ city, record, evaluation }) => {
                const weather = record.weather;
                const isLive = Boolean(weather?.isLive);
                const isSample = weather?.status === 'sample';
                const isError = weather?.status === 'error';
                const isUnavailable =
                  !record.isLoading &&
                  (!weather ||
                    weather.status === 'error' ||
                    weather.status === 'unavailable');

                const sourceBadgeLabel = record.isLoading
                  ? 'Fetching Live Data...'
                  : isLive
                    ? weather.fromCache
                      ? 'Live • Open-Meteo (Cached)'
                      : 'Live • Open-Meteo API'
                    : isSample
                      ? 'Sample Data (Static Preview)'
                      : isError
                        ? 'API Error • Unavailable'
                        : 'Data Unavailable';

                const sourceBadgeClass = record.isLoading
                  ? 'is-loading'
                  : isLive
                    ? 'is-live'
                    : isSample
                      ? 'is-sample'
                      : 'is-unavailable';

                const hasStaticSampleFallback =
                  isUnavailable &&
                  getCitySampleAlertWeather(city).weather.status === 'sample';

                const updatedText = formatAlertTimestamp({
                  observedTime: weather?.observedTime,
                  checkedAtIso: record.checkedAtIso,
                  status: record.isLoading ? 'loading' : weather?.status,
                });

                return (
                  <article
                    key={city.id}
                    className={`alert-city-card alert-tone-${evaluation.colorTone}`}
                  >
                    <div className="alert-card-top">
                      <span className={`alert-source-pill ${sourceBadgeClass}`}>
                        {sourceBadgeLabel}
                      </span>
                      <button
                        type="button"
                        className="alert-remove-btn"
                        onClick={() => handleRemoveCity(city.id)}
                        aria-label={`Remove ${city.city} from monitored alerts`}
                        title={`Remove ${city.city}`}
                      >
                        <CloseIcon size={15} />
                      </button>
                    </div>

                    <div className="alert-city-header">
                      <div>
                        <h3 className="alert-city-name">{city.city}</h3>
                        <p className="alert-city-state">{city.state}</p>
                      </div>
                      <span
                        className={`alert-severity-badge is-${evaluation.colorTone}`}
                      >
                        <AlertTriangleIcon size={14} />
                        <span>{evaluation.badgeLabel}</span>
                      </span>
                    </div>

                    {/* Alert Rule Headline & Detail */}
                    <div
                      className={`alert-message-box is-${evaluation.colorTone}`}
                      role="status"
                    >
                      <strong className="alert-message-headline">
                        {evaluation.headline}
                      </strong>
                      <p className="alert-message-detail">{evaluation.detail}</p>
                    </div>

                    {/* Weather Metrics */}
                    {record.isLoading ? (
                      <div className="alert-loading-metrics">
                        <span className="alerts-spinner" aria-hidden="true" />
                        <span>
                          Requesting live visibility, temperature &amp; humidity...
                        </span>
                      </div>
                    ) : isUnavailable ? (
                      <div className="alert-unavailable-metrics">
                        <p>
                          No live metrics displayed — weather values are never
                          invented when Open-Meteo is unreachable.
                        </p>
                      </div>
                    ) : (
                      <dl className="alert-metrics-grid">
                        <div className="alert-metric-item">
                          <dt>
                            <EyeIcon size={14} />
                            <span>Visibility</span>
                          </dt>
                          <dd
                            className={
                              !evaluation.hasVisibility ? 'is-missing' : ''
                            }
                          >
                            {weather.visibility || 'Unavailable'}
                          </dd>
                        </div>

                        <div className="alert-metric-item">
                          <dt>
                            <ThermometerIcon size={14} />
                            <span>Temperature</span>
                          </dt>
                          <dd>{weather.temperature || 'Unavailable'}</dd>
                        </div>

                        <div className="alert-metric-item">
                          <dt>
                            <DropletIcon size={14} />
                            <span>Humidity</span>
                          </dt>
                          <dd>{weather.humidity || 'Unavailable'}</dd>
                        </div>

                        <div className="alert-metric-item">
                          <dt>
                            <ShieldIcon size={14} />
                            <span>Fog Risk</span>
                          </dt>
                          <dd>{weather.fogRisk || 'Unavailable'}</dd>
                        </div>
                      </dl>
                    )}

                    {/* Card Footer: Last Updated + Actions */}
                    <div className="alert-card-footer">
                      <span className="alert-updated-time">
                        <ClockIcon size={14} />
                        <span>{updatedText}</span>
                      </span>

                      <div className="alert-card-actions">
                        {hasStaticSampleFallback && (
                          <button
                            type="button"
                            className="alert-card-sample-btn"
                            onClick={() => handlePreviewSingleSample(city)}
                          >
                            View Sample
                          </button>
                        )}
                        <button
                          type="button"
                          className="alert-card-refresh-btn"
                          onClick={() =>
                            loadLiveCity(city, { forceRefresh: true })
                          }
                          disabled={record.isLoading}
                        >
                          <RefreshIcon size={13} />
                          <span>
                            {isError || isSample ? 'Fetch Live' : 'Refresh'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
