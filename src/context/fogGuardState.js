import { createContext, useContext } from 'react';
import { ALERT_THRESHOLDS } from '../services/weatherAlertService';

export const DEFAULT_ALERT_PREFERENCES = {
  severeBelowMeters: ALERT_THRESHOLDS.SEVERE_BELOW_METERS,
  warningBelowMeters: ALERT_THRESHOLDS.WARNING_BELOW_METERS,
  defaultFilter: 'all',
  autoRefreshEnabled: true,
};

export const FogGuardContext = createContext(null);

export function useFogGuard() {
  const ctx = useContext(FogGuardContext);
  if (!ctx) {
    throw new Error('useFogGuard must be used within a FogGuardProvider.');
  }
  return ctx;
}
