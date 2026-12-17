import { useState } from 'react';
import { CloudFogIcon, MenuIcon, CloseIcon } from './Icons';
import './Navbar.css';

const NAV_LINKS = [
  { label: 'Home', href: '#home' },
  { label: 'Live Fog Map', href: '#live-fog-map' },
  { label: 'Route Safety', href: '#route-safety' },
  { label: 'Alerts', href: '#weather-alerts' },
  { label: 'About', href: '#about' },
];

export default function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLinkClick = () => {
    setMenuOpen(false);
  };

  return (
    <header className="navbar-wrapper">
      <nav className="navbar container" aria-label="Primary navigation">
        <a href="#home" className="navbar-brand" onClick={handleLinkClick}>
          <span className="brand-icon-box">
            <CloudFogIcon size={24} />
          </span>
          <span className="brand-text">
            Fog<span className="brand-accent">Guard</span>
          </span>
        </a>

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
            <li key={link.label}>
              <a
                href={link.href}
                className="navbar-link"
                onClick={handleLinkClick}
              >
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
