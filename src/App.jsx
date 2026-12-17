import { useState } from 'react';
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
import './App.css';

export default function App() {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeLocation, setActiveLocation] = useState(SAMPLE_LOCATIONS[0]);
  const [searchNotice, setSearchNotice] = useState('');
  const [activeRoute, setActiveRoute] = useState(null);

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
        />
        <WeatherAlerts />
        <FeaturesSection />
      </main>

      <Footer />
    </div>
  );
}
