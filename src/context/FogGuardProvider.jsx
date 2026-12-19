import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_ALERT_PREFERENCES,
  FogGuardContext,
} from './fogGuardState';
import { getFeaturedHomeCities } from '../data/sampleWeatherData';
import {
  fetchLocationWeather,
  getWeatherSnapshot,
} from '../services/weatherService';
import {
  deleteAlertCity,
  fetchAlertPreferences,
  fetchBackendAlerts,
  fetchSavedCities,
  isBackendConfigured,
  sanitizeCityId,
  saveAlertCity,
  saveAlertPreferences,
} from '../services/backendApiService';
import {
  fetchCityAlertWeather,
  getCitySampleAlertWeather,
  getDefaultMonitoredCities,
} from '../services/weatherAlertService';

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

export default function FogGuardProvider({ children }) {
  const featuredHomeCities = useMemo(() => getFeaturedHomeCities(), []);

  // Homepage city weather state (real Open-Meteo readings, no hardcoded live data)
  const [heroSearchQuery, setHeroSearchQuery] = useState('');
  const [activeHomeCity, setActiveHomeCity] = useState(
    () => getFeaturedHomeCities()[0]
  );
  const [heroSearchNotice, setHeroSearchNotice] = useState('');
  const [homeWeatherById, setHomeWeatherById] = useState(() => {
    const initial = {};
    for (const city of getFeaturedHomeCities()) {
      initial[city.id] = { weather: null, isLoading: true };
    }
    return initial;
  });

  // Shared Smart Route Safety -> Live Fog Map route state
  const [activeRoute, setActiveRoute] = useState(null);

  // Shared Alerts, Saved Cities, and Preferences state (hydrated once at app root)
  const [monitoredCities, setMonitoredCities] = useState(() =>
    getDefaultMonitoredCities()
  );
  const [alertsByCityId, setAlertsByCityId] = useState(() =>
    buildLoadingMap(getDefaultMonitoredCities())
  );
  const [dataMode, setDataMode] = useState('live'); // 'live' | 'sample'
  const [preferences, setPreferences] = useState(DEFAULT_ALERT_PREFERENCES);
  const [activeFilter, setActiveFilter] = useState('all');
  const [isRefreshingAll, setIsRefreshingAll] = useState(false);
  const [lastBatchCheckedIso, setLastBatchCheckedIso] = useState(null);
  const [alertsNotice, setAlertsNotice] = useState('');
  const [backendStatus, setBackendStatus] = useState({
    configured: isBackendConfigured(),
    connected: false,
    storageBackend: null,
    notice: '',
  });

  const requestTokenByCityRef = useRef({});
  const homeRequestTokenRef = useRef({});
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadHomeCityWeather = useCallback(
    async (city, { forceRefresh = false } = {}) => {
      if (!city?.coordinates) return null;
      const token = (homeRequestTokenRef.current[city.id] || 0) + 1;
      homeRequestTokenRef.current[city.id] = token;

      setHomeWeatherById((prev) => ({
        ...prev,
        [city.id]: {
          weather: prev[city.id]?.weather || null,
          isLoading: true,
        },
      }));

      const weather = await fetchLocationWeather(city, { forceRefresh });
      if (!isMountedRef.current) return weather;
      if (homeRequestTokenRef.current[city.id] !== token) return weather;

      setHomeWeatherById((prev) => ({
        ...prev,
        [city.id]: {
          weather,
          isLoading: false,
        },
      }));

      return weather;
    },
    []
  );

  const previewHomeCitySample = useCallback((city) => {
    if (!city) return;
    const sampleWeather = getWeatherSnapshot(city);
    if (sampleWeather.status === 'sample') {
      setHomeWeatherById((prev) => ({
        ...prev,
        [city.id]: {
          weather: sampleWeather,
          isLoading: false,
        },
      }));
    }
  }, []);

  // Fetch live Open-Meteo readings for the 4 featured homepage cities once on boot
  useEffect(() => {
    let cancelled = false;

    async function fetchFeaturedHomeCities() {
      const results = await Promise.all(
        featuredHomeCities.map(async (city) => {
          const token = (homeRequestTokenRef.current[city.id] || 0) + 1;
          homeRequestTokenRef.current[city.id] = token;
          const weather = await fetchLocationWeather(city);
          return { cityId: city.id, token, weather };
        })
      );

      if (cancelled || !isMountedRef.current) return;

      setHomeWeatherById((prev) => {
        const next = { ...prev };
        for (const item of results) {
          if (homeRequestTokenRef.current[item.cityId] === item.token) {
            next[item.cityId] = {
              weather: item.weather,
              isLoading: false,
            };
          }
        }
        return next;
      });
    }

    fetchFeaturedHomeCities();

    return () => {
      cancelled = true;
    };
  }, [featuredHomeCities]);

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

  const loadBrowserBatch = useCallback(async (cities, isCancelled = () => false) => {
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

  // Hydrate saved cities, preferences, and alerts once at application root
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
          ...DEFAULT_ALERT_PREFERENCES,
          ...(prefsRes?.preferences || {}),
        };

        setMonitoredCities(loadedCities);
        setPreferences(loadedPrefs);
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
          setAlertsNotice(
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
          if (!cancelled && isMountedRef.current) {
            await loadBrowserBatch(loadedCities, isCancelled);
          }
        }
      } catch (error) {
        if (cancelled || !isMountedRef.current) return;

        setBackendStatus({
          configured: true,
          connected: false,
          storageBackend: null,
          notice: error?.isAuthError
            ? 'Your session has expired. Please sign in again to access saved cities and preferences.'
            : 'Backend not reachable — running in browser-only live mode. Changes will not persist after refresh.',
        });
        await loadBrowserBatch(defaultCities, isCancelled);
      }
    }

    hydrateFromBackendAndLoad();

    return () => {
      cancelled = true;
    };
  }, [loadBrowserBatch]);

  const refreshAllLive = useCallback(
    async (citiesToRefresh = monitoredCities) => {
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
          } catch (error) {
            if (!isMountedRef.current) return;
            setBackendStatus((prev) => ({
              ...prev,
              connected: false,
              notice: error?.isAuthError
                ? 'Your session has expired. Please sign in again to sync alerts with your account.'
                : 'Backend unavailable — refreshed live Open-Meteo readings directly in browser.',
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
    },
    [monitoredCities, loadLiveCity]
  );

  const toggleSamplePreview = useCallback(async () => {
    if (dataMode === 'live') {
      setDataMode('sample');
      setAlertsNotice(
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

    setAlertsNotice('');
    await refreshAllLive(monitoredCities);
  }, [dataMode, monitoredCities, refreshAllLive]);

  const addAndMonitorCity = useCallback(
    async (cityObj) => {
      setAlertsNotice('');
      const matched = findMatchingCity(monitoredCities, cityObj);
      const alreadyExists = Boolean(matched);
      const normalizedId = sanitizeCityId(cityObj.id || cityObj.cityId);
      let normalizedCity = {
        ...cityObj,
        id: normalizedId,
        cityId: normalizedId,
        state: cityObj.state || 'India',
      };
      const targetCity = matched || normalizedCity;

      let nextCities = monitoredCities;
      let persistedToBackend = false;

      if (!alreadyExists) {
        if (isBackendConfigured()) {
          try {
            const res = await saveAlertCity(normalizedCity);
            if (res?.city) {
              normalizedCity = {
                ...res.city,
                id: res.city.id || res.city.cityId,
              };
            }
            persistedToBackend = true;
            if (isMountedRef.current) {
              setBackendStatus((prev) => ({
                ...prev,
                connected: true,
                notice: '',
              }));
            }
          } catch (error) {
            persistedToBackend = false;
            if (isMountedRef.current) {
              setAlertsNotice(
                error?.isAuthError
                  ? `Added ${normalizedCity.city} for this session (session expired — sign in again to save it to your account).`
                  : `Added ${normalizedCity.city} for this session (backend unavailable — will not persist after refresh).`
              );
            }
          }
        }

        nextCities = [normalizedCity, ...monitoredCities];
        setMonitoredCities(nextCities);
      }

      if (dataMode === 'sample') {
        setDataMode('live');
        await refreshAllLive(nextCities);
      } else {
        await loadLiveCity(alreadyExists ? targetCity : normalizedCity, {
          forceRefresh: alreadyExists,
        });
      }

      return {
        ok: true,
        alreadySaved: alreadyExists,
        persistedToBackend,
      };
    },
    [monitoredCities, dataMode, refreshAllLive, loadLiveCity]
  );

  const removeMonitoredCity = useCallback(async (cityId) => {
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
          setAlertsNotice(
            error?.isAuthError
              ? 'Removed from view for this session (session expired — sign in again to sync deletion).'
              : 'Removed from view for this session (could not sync deletion with backend).'
          );
        }
      }
    }
  }, []);

  const previewSingleSample = useCallback((city) => {
    const sampleRes = getCitySampleAlertWeather(city);
    setAlertsByCityId((prev) => ({
      ...prev,
      [city.id]: {
        weather: sampleRes.weather,
        checkedAtIso: null,
        isLoading: false,
      },
    }));
  }, []);

  const savePreferences = useCallback(async (nextPrefsInput) => {
    const severe = Number(nextPrefsInput.severeBelowMeters);
    const warning = Number(nextPrefsInput.warningBelowMeters);

    if (!Number.isFinite(severe) || severe < 50 || severe > 5000) {
      return {
        ok: false,
        message: 'Severe threshold must be between 50 m and 5,000 m.',
      };
    }
    if (!Number.isFinite(warning) || warning < 100 || warning > 10000) {
      return {
        ok: false,
        message: 'Warning threshold must be between 100 m and 10,000 m.',
      };
    }
    if (warning <= severe) {
      return {
        ok: false,
        message: 'Fog Warning threshold must be greater than Severe Fog threshold.',
      };
    }

    const normalized = {
      severeBelowMeters: Math.round(severe),
      warningBelowMeters: Math.round(warning),
      defaultFilter: nextPrefsInput.defaultFilter || 'all',
      autoRefreshEnabled: Boolean(nextPrefsInput.autoRefreshEnabled),
    };

    setPreferences(normalized);
    setActiveFilter(normalized.defaultFilter);

    if (!isBackendConfigured()) {
      return {
        ok: true,
        preferences: normalized,
        message: 'Applied preferences for this session.',
      };
    }

    try {
      const res = await saveAlertPreferences(normalized);
      if (!isMountedRef.current) return { ok: true, preferences: normalized };
      const saved = { ...normalized, ...(res?.preferences || {}) };
      setPreferences(saved);
      setBackendStatus((prev) => ({ ...prev, connected: true, notice: '' }));
      return {
        ok: true,
        preferences: saved,
        message: 'Alert preferences saved and applied.',
      };
    } catch (error) {
      return {
        ok: true,
        preferences: normalized,
        message: error?.isAuthError
          ? 'Applied preferences for this session (session expired — sign in again to persist them).'
          : 'Applied preferences for this session (backend unavailable for persistence).',
      };
    }
  }, []);

  const value = {
    featuredHomeCities,
    heroSearchQuery,
    setHeroSearchQuery,
    activeHomeCity,
    setActiveHomeCity,
    heroSearchNotice,
    setHeroSearchNotice,
    homeWeatherById,
    loadHomeCityWeather,
    previewHomeCitySample,
    activeRoute,
    setActiveRoute,
    monitoredCities,
    alertsByCityId,
    dataMode,
    preferences,
    activeFilter,
    setActiveFilter,
    isRefreshingAll,
    lastBatchCheckedIso,
    alertsNotice,
    setAlertsNotice,
    backendStatus,
    loadLiveCity,
    refreshAllLive,
    toggleSamplePreview,
    addAndMonitorCity,
    removeMonitoredCity,
    previewSingleSample,
    savePreferences,
  };

  return (
    <FogGuardContext.Provider value={value}>
      {children}
    </FogGuardContext.Provider>
  );
}
