import { useCallback, useState } from 'react';
import Navbar from './components/Navbar';
import Hero from './components/Hero';
import WeatherDashboard from './components/WeatherDashboard';
import FogRiskSection from './components/FogRiskSection';
import SmartRouteSafety from './components/route/SmartRouteSafety';
import LiveFogMap from './components/map/LiveFogMap';
import WeatherAlerts from './components/alerts/WeatherAlerts';
import FeaturesSection from './components/FeaturesSection';
import Footer from './components/Footer';
import { SAMPLE_LOCATIONS } from './data/sampleWeatherData';
import {
  isBackendConfigured,
  sanitizeCityId,
  saveAlertCity,
} from './services/backendApiService';
import './App.css';

export default function App() {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeLocation, setActiveLocation] = useState(SAMPLE_LOCATIONS[0]);
  const [searchNotice, setSearchNotice] = useState('');
  const [activeRoute, setActiveRoute] = useState(null);
  const [savedAlertCities, setSavedAlertCities] = useState([]);
  const [incomingMapCity, setIncomingMapCity] = useState(null);

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    const cleaned = searchQuery.trim().toLowerCase();

    if (!cleaned) {
      setSearchNotice(
        'Enter a route name or choose one of the sample routes below.'
      );
      return;
    }

    const matchedLocation = SAMPLE_LOCATIONS.find((loc) =>
      loc.name.toLowerCase().includes(cleaned)
    );

    if (matchedLocation) {
      setActiveLocation(matchedLocation);
      setSearchNotice(
        `Showing sample preview data for ${matchedLocation.name}.`
      );
    } else {
      setSearchNotice(
        `No sample corridor matched "${searchQuery.trim()}". Try Yamuna, Chandigarh, Lucknow, or Jaipur.`
      );
    }
  };

  const handleSelectLocation = (location) => {
    setActiveLocation(location);
    setSearchQuery(location.name);
    setSearchNotice(`Showing sample preview data for ${location.name}.`);
  };

  const handleSaveCityFromMap = useCallback(
    async (location) => {
      if (!location?.coordinates) {
        throw new Error('Selected location has no coordinates.');
      }

      const targetId = sanitizeCityId(location.cityId || location.id);
      const targetCity = (location.city || '').toLowerCase();
      const targetState = (location.state || '').toLowerCase();

      const alreadySaved = savedAlertCities.some((item) => {
        const itemId = item.cityId || item.id;
        return (
          itemId === targetId ||
          ((item.city || '').toLowerCase() === targetCity &&
            (item.state || '').toLowerCase() === targetState)
        );
      });

      if (alreadySaved) {
        return { ok: true, alreadySaved: true };
      }

      let normalizedCity = {
        id: targetId,
        cityId: targetId,
        city: location.city,
        state: location.state || 'India',
        coordinates: location.coordinates,
        tier: location.tier || 'city',
        placeType: location.placeType || 'city',
      };

      let persistedToBackend = false;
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
        } catch {
          persistedToBackend = false;
        }
      }

      setSavedAlertCities((prev) => [normalizedCity, ...prev]);
      setIncomingMapCity({ city: normalizedCity, token: Date.now() });

      return { ok: true, alreadySaved: false, persistedToBackend };
    },
    [savedAlertCities]
  );

  return (
    <div className="app-shell">
      <Navbar />

      <main className="main-content">
        <Hero
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onSearchSubmit={handleSearchSubmit}
          sampleLocations={SAMPLE_LOCATIONS}
          activeLocationId={activeLocation.id}
          onSelectLocation={handleSelectLocation}
          searchNotice={searchNotice}
        />

        <WeatherDashboard location={activeLocation} />
        <FogRiskSection location={activeLocation} />
        <SmartRouteSafety
          activeRoute={activeRoute}
          onRouteAnalyzed={setActiveRoute}
          onClearRoute={() => setActiveRoute(null)}
        />
        <LiveFogMap
          activeRoute={activeRoute}
          onClearRoute={() => setActiveRoute(null)}
          savedAlertCities={savedAlertCities}
          onSaveCityToAlerts={handleSaveCityFromMap}
        />
        <WeatherAlerts
          onSavedCitiesChange={setSavedAlertCities}
          incomingMapCity={incomingMapCity}
        />
        <FeaturesSection />
      </main>

      <Footer />
    </div>
  );
}
