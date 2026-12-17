import L from 'leaflet';
import { Marker } from 'react-leaflet';
import { FOG_RISK_COLORS } from '../../data/sampleFogMapData';

/*
  Reusable cluster marker that groups overlapping cities/towns
  and zooms in smoothly when clicked.
*/
export default function FogClusterMarker({ cluster, onClusterClick }) {
  const ringColor = cluster.dominantRisk
    ? FOG_RISK_COLORS[cluster.dominantRisk]?.fill
    : '#38bdf8';

  const icon = L.divIcon({
    className: 'fog-cluster-wrapper',
    html: `<div class="fog-cluster-badge" style="border-color: ${ringColor};">
             <span>${cluster.count}</span>
           </div>`,
    iconSize: [40, 40],
    iconAnchor: [20, 20],
  });

  return (
    <Marker
      position={cluster.coordinates}
      icon={icon}
      eventHandlers={{
        click: () => onClusterClick(cluster),
      }}
    />
  );
}
