import { useEffect } from 'react';
import {
  BrowserRouter,
  Outlet,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import AuthProvider from './context/AuthProvider';
import FogGuardProvider from './context/FogGuardProvider';
import {
  ProtectedRoute,
  PublicOnlyRoute,
} from './components/auth/RouteGuards';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import HomePage from './pages/HomePage';
import MapPage from './pages/MapPage';
import RouteSafetyPage from './pages/RouteSafetyPage';
import AlertsPage from './pages/AlertsPage';
import AboutPage from './pages/AboutPage';
import AuthPage from './pages/AuthPage';
import NotFoundPage from './pages/NotFoundPage';
import './App.css';

function ScrollToTop() {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return null;
}

function ProtectedAppLayout() {
  return (
    <FogGuardProvider>
      <div className="app-shell">
        <Navbar />

        <main className="main-content">
          <Outlet />
        </main>

        <Footer />
      </div>
    </FogGuardProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ScrollToTop />
        <Routes>
          {/* Public-only authentication route: authenticated users redirect to / */}
          <Route element={<PublicOnlyRoute />}>
            <Route path="/auth" element={<AuthPage />} />
          </Route>

          {/* All application routes require an active Cognito session */}
          <Route element={<ProtectedRoute />}>
            <Route element={<ProtectedAppLayout />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/map" element={<MapPage />} />
              <Route path="/route-safety" element={<RouteSafetyPage />} />
              <Route path="/alerts" element={<AlertsPage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
