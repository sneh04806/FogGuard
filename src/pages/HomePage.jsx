import { useState } from 'react';
import Hero from '../components/Hero';
import WeatherDashboard from '../components/WeatherDashboard';
import FogRiskSection from '../components/FogRiskSection';
import FeaturesSection from '../components/FeaturesSection';
import { searchAllIndianLocations } from '../services/indiaGeoService';
import { useFogGuard } from '../context/fogGuardState';

export default function HomePage() {
  const {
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
  } = useFogGuard();

  const [isSearchingCity, setIsSearchingCity] = useState(false);

  const selectAndLoadCity = async (city, { forceRefresh = false } = {}) => {
    setActiveHomeCity(city);
    const existing = homeWeatherById[city.id];
    if (!forceRefresh && existing?.weather?.status === 'live') {
      setHeroSearchNotice(
        `Showing live Open-Meteo weather for ${city.city}, ${city.state}.`
      );
      return;
    }

    setHeroSearchNotice(
      `Fetching live Open-Meteo weather for ${city.city}, ${city.state}...`
    );
    const result = await loadHomeCityWeather(city, { forceRefresh });
    if (result?.status === 'live') {
      setHeroSearchNotice(
        `Showing live Open-Meteo weather for ${city.city}, ${city.state}.`
      );
    } else {
      setHeroSearchNotice(
        `Could not retrieve live weather for ${city.city} right now.`
      );
    }
  };

  const handleSearchSubmit = async (event) => {
    event.preventDefault();
    const trimmed = heroSearchQuery.trim();

    if (!trimmed) {
      setHeroSearchNotice(
        'Enter an Indian city or town (e.g. Delhi, Agra, Jaipur, Lucknow, Shimla) or choose a featured city below.'
      );
      return;
    }

    setIsSearchingCity(true);
    try {
      const { results } = await searchAllIndianLocations(trimmed);
      if (results.length === 0) {
        setHeroSearchNotice(
          `No Indian city or town matched "${trimmed}". Try Delhi, Agra, Jaipur, Lucknow, Chandigarh, or another Indian city.`
        );
        return;
      }

      const matchedCity = results[0];
      setHeroSearchQuery(`${matchedCity.city}, ${matchedCity.state}`);
      await selectAndLoadCity(matchedCity);
    } catch {
      setHeroSearchNotice(
        `Unable to search for "${trimmed}" right now. Try selecting one of the featured cities below.`
      );
    } finally {
      setIsSearchingCity(false);
    }
  };

  const handleSelectCity = async (city) => {
    setHeroSearchQuery(`${city.city}, ${city.state}`);
    await selectAndLoadCity(city);
  };

  const activeEntry = homeWeatherById[activeHomeCity.id] || {
    weather: null,
    isLoading: false,
  };

  return (
    <>
      <Hero
        searchQuery={heroSearchQuery}
        onSearchChange={setHeroSearchQuery}
        onSearchSubmit={handleSearchSubmit}
        featuredCities={featuredHomeCities}
        activeLocationId={activeHomeCity.id}
        onSelectLocation={handleSelectCity}
        searchNotice={heroSearchNotice}
        isSearching={isSearchingCity}
      />

      <WeatherDashboard
        featuredCities={featuredHomeCities}
        weatherByCityId={homeWeatherById}
        activeLocation={activeHomeCity}
        activeWeather={activeEntry.weather}
        isLoadingActive={activeEntry.isLoading}
        onSelectCity={handleSelectCity}
        onRetryCity={(city) => selectAndLoadCity(city, { forceRefresh: true })}
        onPreviewSampleCity={previewHomeCitySample}
      />
      <FogRiskSection
        location={activeHomeCity}
        weather={activeEntry.weather}
        isLoading={activeEntry.isLoading}
      />
      <FeaturesSection />
    </>
  );
}
