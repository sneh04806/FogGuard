import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { useMap, useMapEvents } from 'react-leaflet';

/*
  Controls map camera transitions (single-city flyTo and route fitBounds)
  and reports zoom/bounds changes for clustering & zoom-tier discovery.
*/
export default function MapViewController({
  targetCenter,
  targetZoom,
  fitBoundsPositions,
  onViewportChange,
}) {
  const map = useMap();
  const hasMountedRef = useRef(false);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }

    map.flyTo(targetCenter, targetZoom, {
      duration: 0.85,
    });
  }, [map, targetCenter, targetZoom]);

  useEffect(() => {
    if (Array.isArray(fitBoundsPositions) && fitBoundsPositions.length >= 2) {
      const bounds = L.latLngBounds(fitBoundsPositions);
      map.fitBounds(bounds, { padding: [42, 42] });
    }
  }, [map, fitBoundsPositions]);

  useEffect(() => {
    onViewportChange({
      zoom: map.getZoom(),
      bounds: map.getBounds(),
    });
  }, [map, onViewportChange]);

  useMapEvents({
    zoomend: () => {
      onViewportChange({
        zoom: map.getZoom(),
        bounds: map.getBounds(),
      });
    },
    moveend: () => {
      onViewportChange({
        zoom: map.getZoom(),
        bounds: map.getBounds(),
      });
    },
  });

  return null;
}
