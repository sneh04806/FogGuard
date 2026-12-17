import { useCallback } from 'react';
import LiveFogMap from '../components/map/LiveFogMap';
import { useFogGuard } from '../context/fogGuardState';

export default function MapPage() {
  const { activeRoute, setActiveRoute, monitoredCities, addAndMonitorCity } =
    useFogGuard();

  const handleClearRoute = useCallback(() => {
    setActiveRoute(null);
  }, [setActiveRoute]);

  const handleSaveCityFromMap = useCallback(
    async (location) => {
      if (!location?.coordinates) {
        throw new Error('Selected location has no coordinates.');
      }
      return addAndMonitorCity(location);
    },
    [addAndMonitorCity]
  );

  return (
    <LiveFogMap
      activeRoute={activeRoute}
      onClearRoute={handleClearRoute}
      savedAlertCities={monitoredCities}
      onSaveCityToAlerts={handleSaveCityFromMap}
    />
  );
}
