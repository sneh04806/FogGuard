/*
  OpenStreetMap-compatible geographic search service for India.
  1. Checks our fast local India city/town catalog first.
  2. Queries OpenStreetMap Nominatim (restricted to India: countrycodes=in)
     so users can search for ANY Indian city, town, or locality.
*/

import { INDIA_LOCATIONS } from '../data/indiaLocations.js';

const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search';

const ALLOWED_PLACE_TYPES = new Set([
  'city',
  'town',
  'village',
  'municipality',
  'suburb',
  'administrative',
  'county',
  'state_district',
]);

/**
 * Search the local catalog synchronously for instant autocomplete suggestions.
 */
export function searchLocalIndiaLocations(query, limit = 6) {
  const cleaned = query.trim().toLowerCase();
  if (!cleaned) return [];

  return INDIA_LOCATIONS.filter((item) => {
    const cityState = `${item.city}, ${item.state}`.toLowerCase();
    return (
      item.city.toLowerCase().includes(cleaned) ||
      item.state.toLowerCase().includes(cleaned) ||
      cityState.includes(cleaned)
    );
  }).slice(0, limit);
}

/**
 * Search any Indian city, town, or locality using OpenStreetMap Nominatim,
 * merged with local catalog matches.
 */
export async function searchAllIndianLocations(query, { signal } = {}) {
  const trimmed = query.trim();
  if (!trimmed) {
    return { results: [], source: 'empty' };
  }

  const localMatches = searchLocalIndiaLocations(trimmed, 8);

  try {
    const params = new URLSearchParams({
      q: trimmed,
      countrycodes: 'in',
      format: 'jsonv2',
      addressdetails: '1',
      limit: '8',
    });

    const response = await fetch(`${NOMINATIM_SEARCH_URL}?${params.toString()}`, {
      signal,
      headers: {
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      return { results: localMatches, source: 'local-fallback' };
    }

    const rawPlaces = await response.json();
    const osmLocations = rawPlaces
      .filter(
        (place) =>
          ALLOWED_PLACE_TYPES.has(place.type) ||
          place.class === 'place' ||
          place.class === 'boundary'
      )
      .map((place) => {
        const address = place.address || {};
        const name =
          address.city ||
          address.town ||
          address.village ||
          address.suburb ||
          address.state_district ||
          place.name ||
          trimmed;
        const state = address.state || address.region || 'India';

        return {
          id: `osm-${place.place_id}`,
          city: name,
          state,
          coordinates: [Number(place.lat), Number(place.lon)],
          tier: 'town',
          placeType: place.type || 'locality',
          osmPlaceId: place.place_id,
          displayName: place.display_name,
          isOsmSearchResult: true,
        };
      });

    // Deduplicate by lowercase city+state, preferring local catalog IDs so
    // any linked sample stations match cleanly.
    const merged = [...localMatches];
    const seenKeys = new Set(
      localMatches.map((loc) => `${loc.city.toLowerCase()}|${loc.state.toLowerCase()}`)
    );

    for (const osmLoc of osmLocations) {
      const key = `${osmLoc.city.toLowerCase()}|${osmLoc.state.toLowerCase()}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        merged.push(osmLoc);
      }
    }

    return {
      results: merged.slice(0, 8),
      source: 'osm-nominatim',
    };
  } catch (error) {
    if (error.name === 'AbortError') {
      throw error;
    }
    return { results: localMatches, source: 'local-fallback' };
  }
}
