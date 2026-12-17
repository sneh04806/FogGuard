/*
  Smart Route Safety Service
  - Fetches real driving routes across India using OSRM (Open Source Routing Machine).
  - Samples 3–5 geographically distributed checkpoints along the route polyline.
  - Fetches real Open-Meteo readings for each checkpoint via `fetchLocationWeather`.
  - Never fabricates weather data or claims a route is safe when data is missing.
*/

import { fetchLocationWeather, formatVisibility } from './weatherService.js';

const OSRM_ROUTE_URL = 'https://router.project-osrm.org/route/v1/driving';

const RISK_PRIORITY = {
  Severe: 4,
  High: 3,
  Moderate: 2,
  Low: 1,
};

/**
 * Haversine distance in kilometers between two [lat, lon] points.
 */
function haversineKm([lat1, lon1], [lat2, lon2]) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Fetches an OSRM driving route between origin and destination.
 * Converts OSRM's [lon, lat] GeoJSON coordinates into Leaflet [lat, lon] pairs.
 */
export async function fetchDrivingRoute(origin, destination) {
  if (!origin?.coordinates || !destination?.coordinates) {
    throw new Error('Please select both a starting location and a destination.');
  }

  const [origLat, origLon] = origin.coordinates;
  const [destLat, destLon] = destination.coordinates;

  if (haversineKm([origLat, origLon], [destLat, destLon]) < 1) {
    throw new Error(
      'Starting location and destination are too close. Please choose two different Indian cities or towns.'
    );
  }

  const url = `${OSRM_ROUTE_URL}/${origLon},${origLat};${destLon},${destLat}?overview=full&geometries=geojson`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`Routing service returned HTTP ${response.status}.`);
    }

    const data = await response.json();
    if (data.code !== 'Ok' || !Array.isArray(data.routes) || data.routes.length === 0) {
      throw new Error(
        'No driving route was found between these two locations.'
      );
    }

    const route = data.routes[0];
    const rawCoords = route.geometry?.coordinates;
    if (!Array.isArray(rawCoords) || rawCoords.length < 2) {
      throw new Error('Route geometry returned by OSRM was incomplete.');
    }

    // Convert [lon, lat] -> [lat, lon] for Leaflet
    const polylinePositions = rawCoords.map(([lon, lat]) => [lat, lon]);

    return {
      polylinePositions,
      distanceKm: route.distance / 1000,
      durationMinutes: Math.round(route.duration / 60),
    };
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error(
        'The routing request timed out. Please check your connection and try again.',
        { cause: error }
      );
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Picks 3–5 geographically distributed checkpoints along the driving route
 * based on cumulative route distance.
 */
export function sampleRouteCheckpoints(
  polylinePositions,
  origin,
  destination,
  totalDistanceKm
) {
  const sampleCount = totalDistanceKm < 40 ? 3 : 5;
  const cumulativeKm = [0];

  for (let i = 1; i < polylinePositions.length; i += 1) {
    const segKm = haversineKm(polylinePositions[i - 1], polylinePositions[i]);
    cumulativeKm.push(cumulativeKm[i - 1] + segKm);
  }

  const totalPolylineKm = cumulativeKm[cumulativeKm.length - 1] || totalDistanceKm;
  const checkpoints = [];

  for (let idx = 0; idx < sampleCount; idx += 1) {
    const fraction = idx / (sampleCount - 1);
    const targetKm = totalPolylineKm * fraction;

    let pointIndex = 0;
    while (
      pointIndex < cumulativeKm.length - 1 &&
      cumulativeKm[pointIndex] < targetKm
    ) {
      pointIndex += 1;
    }

    const coords =
      idx === 0
        ? origin.coordinates
        : idx === sampleCount - 1
        ? destination.coordinates
        : polylinePositions[pointIndex];

    const label =
      idx === 0
        ? `Start: ${origin.city}`
        : idx === sampleCount - 1
        ? `End: ${destination.city}`
        : `Checkpoint ${idx} (~${Math.round(targetKm)} km)`;

    checkpoints.push({
      id: `route-cp-${idx}-${coords[0].toFixed(3)}-${coords[1].toFixed(3)}`,
      city: label,
      state:
        idx === 0
          ? origin.state
          : idx === sampleCount - 1
          ? destination.state
          : `${Math.round(fraction * 100)}% along route`,
      coordinates: coords,
      kmFromStart: Math.round(targetKm),
      fraction,
      placeType:
        idx === 0 || idx === sampleCount - 1 ? 'city' : 'route checkpoint',
    });
  }

  return checkpoints;
}

function buildRouteRecommendation(overallRisk, hasIncompleteData) {
  if (overallRisk === 'Unavailable') {
    return 'Weather readings could not be retrieved for one or more route checkpoints. FogGuard cannot confirm that this route is safe—verify local visibility before traveling.';
  }

  const prefix = hasIncompleteData
    ? 'Partial checkpoint data available (some checkpoints failed to load). Based on available readings: '
    : '';

  if (overallRisk === 'Severe') {
    return `${prefix}Severe fog detected along this corridor. Delay non-essential road travel, or pull safely off the highway at designated rest areas until visibility improves.`;
  }
  if (overallRisk === 'High') {
    return `${prefix}High fog risk along parts of this route. Reduce speed, switch on low-beam fog lights, avoid overtaking, and maintain extra braking distance.`;
  }
  if (overallRisk === 'Moderate') {
    return `${prefix}Moderate mist or haze expected along sections of the route. Stay cautious near river bridges, toll plazas, and open agricultural stretches.`;
  }
  return `${prefix}All sampled checkpoints currently show low fog risk (> 1 km visibility). Continue standard winter road precautions and watch for shaded turns.`;
}

/**
 * Orchestrates full route safety analysis:
 * 1. Fetch driving route from OSRM
 * 2. Sample 3–5 geographic checkpoints
 * 3. Fetch live Open-Meteo readings for every checkpoint
 * 4. Compute overall route fog-risk, worst visibility, highest-risk segment, & advisories
 */
export async function analyzeRouteFogSafety(origin, destination) {
  const route = await fetchDrivingRoute(origin, destination);
  const checkpoints = sampleRouteCheckpoints(
    route.polylinePositions,
    origin,
    destination,
    route.distanceKm
  );

  // Fetch real Open-Meteo data for every sampled point in parallel
  const weatherResults = await Promise.all(
    checkpoints.map((cp) => fetchLocationWeather(cp))
  );

  const sampledPoints = checkpoints.map((cp, idx) => ({
    ...cp,
    weather: weatherResults[idx],
  }));

  const validPoints = sampledPoints.filter(
    (pt) => pt.weather?.status === 'live' && pt.weather.fogRisk
  );
  const unavailableCount = sampledPoints.length - validPoints.length;
  const hasIncompleteData = unavailableCount > 0;

  // Determine highest observed risk across valid checkpoints
  let highestRisk = null;
  let highestScore = 0;

  for (const pt of validPoints) {
    const score = RISK_PRIORITY[pt.weather.fogRisk] || 0;
    if (score > highestScore) {
      highestScore = score;
      highestRisk = pt.weather.fogRisk;
    }
  }

  // Never claim a route is safe ('Low' or 'Moderate') when checkpoint data is unavailable
  let overallRisk = 'Unavailable';
  if (!hasIncompleteData && highestRisk) {
    overallRisk = highestRisk;
  } else if (highestRisk === 'Severe' || highestRisk === 'High') {
    // High/Severe hazards observed even with partial data must still warn the user
    overallRisk = highestRisk;
  }

  // Worst visibility along the route
  const visibilityPoints = validPoints.filter(
    (pt) =>
      pt.weather.visibilityMeters !== null &&
      pt.weather.visibilityMeters !== undefined &&
      !Number.isNaN(pt.weather.visibilityMeters)
  );

  let worstVisibilityLabel = 'Unavailable';
  let worstVisibilityPoint = null;
  if (visibilityPoints.length > 0) {
    worstVisibilityPoint = visibilityPoints.reduce((minPt, pt) =>
      pt.weather.visibilityMeters < minPt.weather.visibilityMeters ? pt : minPt
    );
    worstVisibilityLabel = formatVisibility(
      worstVisibilityPoint.weather.visibilityMeters
    );
    if (hasIncompleteData) {
      worstVisibilityLabel += ` (partial: ${visibilityPoints.length}/${sampledPoints.length} points)`;
    }
  }

  // Highest-risk segment between consecutive checkpoints
  let highestRiskSegment = 'Unavailable (missing checkpoint weather data)';
  if (sampledPoints.length >= 2 && validPoints.length > 0) {
    let bestSeg = null;
    let bestSegScore = -1;
    let bestSegMinVis = Infinity;

    for (let i = 0; i < sampledPoints.length - 1; i += 1) {
      const a = sampledPoints[i];
      const b = sampledPoints[i + 1];
      const scoreA = a.weather?.isLive ? RISK_PRIORITY[a.weather.fogRisk] || 0 : 0;
      const scoreB = b.weather?.isLive ? RISK_PRIORITY[b.weather.fogRisk] || 0 : 0;
      const segScore = Math.max(scoreA, scoreB);
      const visA = a.weather?.visibilityMeters ?? Infinity;
      const visB = b.weather?.visibilityMeters ?? Infinity;
      const segMinVis = Math.min(visA, visB);

      if (
        segScore > bestSegScore ||
        (segScore === bestSegScore && segMinVis < bestSegMinVis)
      ) {
        bestSegScore = segScore;
        bestSegMinVis = segMinVis;
        bestSeg = { a, b, segScore };
      }
    }

    if (bestSeg && bestSeg.segScore > 0) {
      const riskName = Object.keys(RISK_PRIORITY).find(
        (key) => RISK_PRIORITY[key] === bestSeg.segScore
      );
      highestRiskSegment = `${bestSeg.a.city} → ${bestSeg.b.city} (${riskName} risk)`;
    }
  }

  return {
    origin,
    destination,
    polylinePositions: route.polylinePositions,
    distanceKm: Math.round(route.distanceKm),
    durationMinutes: route.durationMinutes,
    sampledPoints,
    overallRisk,
    hasIncompleteData,
    unavailableCount,
    worstVisibility: worstVisibilityLabel,
    worstVisibilityLocation: worstVisibilityPoint?.city || null,
    highestRiskSegment,
    recommendation: buildRouteRecommendation(overallRisk, hasIncompleteData),
  };
}
