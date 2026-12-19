import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { CloudFogIcon } from '../Icons';
import { useAuth } from '../../context/authState';
import './AuthRouteGuard.css';

function AuthSessionLoader() {
  return (
    <div className="auth-guard-loader" role="status" aria-live="polite">
      <div className="auth-guard-card">
        <span className="brand-icon-box auth-guard-icon">
          <CloudFogIcon size={24} />
        </span>
        <p className="auth-guard-brand">
          Fog<span className="brand-accent">Guard</span>
        </p>
        <div className="auth-guard-spinner" aria-hidden="true" />
        <p className="auth-guard-text">Checking your session...</p>
      </div>
    </div>
  );
}

/**
 * Restricts all wrapped application routes to authenticated users only.
 * Unauthenticated visitors are redirected to `/auth`.
 */
export function ProtectedRoute() {
  const { isAuthenticated, isInitializing } = useAuth();
  const location = useLocation();

  if (isInitializing) {
    return <AuthSessionLoader />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/auth" replace state={{ from: location }} />;
  }

  return <Outlet />;
}

/**
 * Restricts `/auth` to unauthenticated visitors.
 * Authenticated users are redirected straight to the homepage `/`.
 */
export function PublicOnlyRoute() {
  const { isAuthenticated, isInitializing } = useAuth();

  if (isInitializing) {
    return <AuthSessionLoader />;
  }

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}
