import L from 'leaflet';

/*
  Performance-focused spatial clustering and zoom-tier filtering
  for India-wide map markers.
*/

const TIER_MIN_ZOOM = {
  major: 0,
  city: 6,
  town: 8,
};

const RISK_PRIORITY = {
  Severe: 4,
  High: 3,
  Moderate: 2,
  Low: 1,
};

/**
 * Filter locations by current map zoom tier and visible viewport bounds.
 * Always keeps the actively selected/searched location visible.
 */
export function filterLocationsByZoomAndBounds(
  locations,
  zoom,
  bounds,
  selectedLocation
) {
  const paddedBounds = bounds ? bounds.pad(0.25) : null;

  const filtered = locations.filter((loc) => {
    const minZoom = TIER_MIN_ZOOM[loc.tier] ?? 8;
    const isSelected = selectedLocation && selectedLocation.id === loc.id;

    if (isSelected) return true;
    if (zoom < minZoom) return false;

    if (paddedBounds) {
      return paddedBounds.contains(loc.coordinates);
    }
    return true;
  });

  if (
    selectedLocation &&
    !filtered.some((loc) => loc.id === selectedLocation.id)
  ) {
    filtered.push(selectedLocation);
  }

  return filtered;
}

/**
 * Cluster nearby locations in projected pixel space at the current zoom level.
 * Prevents marker overlap while preserving fast rendering across India.
 */
export function clusterMapLocations(
  enrichedLocations,
  zoom,
  selectedLocationId = null,
  cellSizePx = 54
) {
  // At high zoom levels, show individual markers without clustering
  if (zoom >= 10) {
    return enrichedLocations.map((item) => ({
      id: item.location.id,
      isCluster: false,
      ...item,
    }));
  }

  const buckets = new Map();
  const output = [];

  for (const item of enrichedLocations) {
    const { location } = item;

    // Keep the currently selected/searched location unclustered so its popup
    // and marker remain directly visible.
    if (selectedLocationId && location.id === selectedLocationId) {
      output.push({
        id: location.id,
        isCluster: false,
        ...item,
      });
      continue;
    }

    const projected = L.CRS.EPSG3857.latLngToPoint(
      L.latLng(location.coordinates[0], location.coordinates[1]),
      zoom
    );
    const cellX = Math.floor(projected.x / cellSizePx);
    const cellY = Math.floor(projected.y / cellSizePx);
    const bucketKey = `${cellX}:${cellY}`;

    if (!buckets.has(bucketKey)) {
      buckets.set(bucketKey, []);
    }
    buckets.get(bucketKey).push(item);
  }

  for (const [bucketKey, items] of buckets.entries()) {
    if (items.length === 1) {
      output.push({
        id: items[0].location.id,
        isCluster: false,
        ...items[0],
      });
      continue;
    }

    let latSum = 0;
    let lngSum = 0;
    let highestRisk = null;
    let highestScore = 0;

    for (const entry of items) {
      latSum += entry.location.coordinates[0];
      lngSum += entry.location.coordinates[1];

      const risk = entry.weather?.fogRisk;
      const score = RISK_PRIORITY[risk] || 0;
      if (score > highestScore) {
        highestScore = score;
        highestRisk = risk;
      }
    }

    output.push({
      id: `cluster-${zoom}-${bucketKey}`,
      isCluster: true,
      coordinates: [latSum / items.length, lngSum / items.length],
      count: items.length,
      dominantRisk: highestRisk,
      items,
    });
  }

  return output;
}
