import { useCallback } from 'react';
import SmartRouteSafety from '../components/route/SmartRouteSafety';
import { useFogGuard } from '../context/fogGuardState';

export default function RouteSafetyPage() {
  const { activeRoute, setActiveRoute } = useFogGuard();

  const handleClearRoute = useCallback(() => {
    setActiveRoute(null);
  }, [setActiveRoute]);

  return (
    <SmartRouteSafety
      activeRoute={activeRoute}
      onRouteAnalyzed={setActiveRoute}
      onClearRoute={handleClearRoute}
    />
  );
}
