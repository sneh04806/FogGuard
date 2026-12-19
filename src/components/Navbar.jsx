import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { CloudFogIcon, MenuIcon, CloseIcon, LogOutIcon } from './Icons';
import { useAuth } from '../context/authState';
import './Navbar.css';

const NAV_LINKS = [
  { label: 'Home', to: '/', end: true },
  { label: 'Live Fog Map', to: '/map' },
  { label: 'Route Safety', to: '/route-safety' },
  { label: 'Alerts', to: '/alerts' },
  { label: 'About', to: '/about' },
];

export default function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const navigate = useNavigate();
  const { signOut } = useAuth();

  const handleLinkClick = () => {
    setMenuOpen(false);
  };

  const handleLogout = async () => {
    if (isLoggingOut) {
      return;
    }
    setIsLoggingOut(true);
    setMenuOpen(false);
    try {
      await signOut();
      navigate('/auth', { replace: true });
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <header className="navbar-wrapper">
      <nav className="navbar container" aria-label="Primary navigation">
        <Link to="/" className="navbar-brand" onClick={handleLinkClick}>
          <span className="brand-icon-box">
            <CloudFogIcon size={24} />
          </span>
          <span className="brand-text">
            Fog<span className="brand-accent">Guard</span>
          </span>
        </Link>

        <button
          type="button"
          className="navbar-toggle"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
        >
          {menuOpen ? <CloseIcon size={22} /> : <MenuIcon size={22} />}
        </button>

        <ul className={`navbar-links ${menuOpen ? 'is-open' : ''}`}>
          {NAV_LINKS.map((link) => (
            <li key={link.to}>
              <NavLink
                to={link.to}
                end={Boolean(link.end)}
                className={({ isActive }) =>
                  `navbar-link ${isActive ? 'is-active' : ''}`
                }
                onClick={handleLinkClick}
              >
                {link.label}
              </NavLink>
            </li>
          ))}
          <li className="navbar-auth-item">
            <button
              type="button"
              className="navbar-auth-link navbar-logout-btn"
              onClick={handleLogout}
              disabled={isLoggingOut}
            >
              <LogOutIcon size={15} />
              <span>{isLoggingOut ? 'Logging out...' : 'Log Out'}</span>
            </button>
          </li>
        </ul>
      </nav>
    </header>
  );
}
