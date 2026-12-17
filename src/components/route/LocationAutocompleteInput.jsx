import { useEffect, useRef, useState } from 'react';
import {
  searchAllIndianLocations,
  searchLocalIndiaLocations,
} from '../../services/indiaGeoService';
import { SearchIcon } from '../Icons';

/*
  Reusable Indian city/town search input with autocomplete suggestions
  powered by indiaGeoService (local index + OpenStreetMap Nominatim).
*/
export default function LocationAutocompleteInput({
  id,
  label,
  placeholder,
  value,
  hasSelectedLocation = false,
  onInputChange,
  onSelectLocation,
}) {
  const [suggestions, setSuggestions] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const skipNextFetchRef = useRef(false);
  const abortRef = useRef(null);

  const handleChange = (event) => {
    const nextText = event.target.value;
    onInputChange(nextText);

    const trimmed = nextText.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setIsSearching(false);
    } else {
      setSuggestions(searchLocalIndiaLocations(trimmed, 5));
    }
  };

  useEffect(() => {
    if (hasSelectedLocation || skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      return undefined;
    }

    const trimmed = value.trim();
    if (trimmed.length < 2) {
      return undefined;
    }

    const timer = setTimeout(async () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;
      setIsSearching(true);

      try {
        const { results } = await searchAllIndianLocations(trimmed, {
          signal: controller.signal,
        });
        setSuggestions(results);
      } catch (error) {
        if (error.name !== 'AbortError') {
          setSuggestions(searchLocalIndiaLocations(trimmed, 5));
        }
      } finally {
        setIsSearching(false);
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, [value, hasSelectedLocation]);

  const handlePick = (location) => {
    skipNextFetchRef.current = true;
    setSuggestions([]);
    setIsSearching(false);
    onSelectLocation(location);
  };

  return (
    <div className="route-field">
      <label htmlFor={id} className="route-field-label">
        {label}
      </label>
      <div className="route-input-wrap">
        <span className="route-input-icon">
          <SearchIcon size={16} />
        </span>
        <input
          id={id}
          type="text"
          className="route-input"
          placeholder={placeholder}
          value={value}
          onChange={handleChange}
          autoComplete="off"
        />
        {isSearching && <span className="route-searching-tag">Searching...</span>}
      </div>

      {suggestions.length > 0 && (
        <ul
          className="route-suggestions"
          role="listbox"
          aria-label={`${label} suggestions`}
        >
          {suggestions.map((loc) => (
            <li key={loc.id}>
              <button
                type="button"
                className="route-suggestion-btn"
                onClick={() => handlePick(loc)}
              >
                <span className="route-sug-city">{loc.city}</span>
                <span className="route-sug-state">{loc.state}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
