/*
  SAMPLE DATA ONLY — No live weather APIs or AWS services are connected yet.
  Each entry demonstrates how FogGuard displays winter weather metrics
  and fog risk levels for different road corridors.
*/

export const SAMPLE_LOCATIONS = [
  {
    id: 'yamuna-expressway',
    name: 'Yamuna Expressway (Noida - Agra)',
    region: 'Sample Corridor A',
    updatedLabel: 'Sample Data • Static Preview',
    weather: {
      temperature: '7°C',
      temperatureNote: 'Chilly winter morning',
      visibility: '140 m',
      visibilityNote: 'Dense fog patches',
      humidity: '94%',
      humidityNote: 'High moisture saturation',
      windSpeed: '6 km/h',
      windNote: 'Calm air traps fog',
    },
    fogRisk: {
      level: 'High',
      summary: 'Visibility has dropped below 200 meters along open highway stretches.',
      recommendation:
        'Slow down to 40 km/h, switch on low-beam fog lights, and maintain at least a 5-second following distance.',
    },
  },
  {
    id: 'chandigarh-highway',
    name: 'Chandigarh - Ambala Highway',
    region: 'Sample Corridor B',
    updatedLabel: 'Sample Data • Static Preview',
    weather: {
      temperature: '11°C',
      temperatureNote: 'Cool winter breeze',
      visibility: '850 m',
      visibilityNote: 'Light morning mist',
      humidity: '78%',
      humidityNote: 'Moderate humidity',
      windSpeed: '14 km/h',
      windNote: 'Gentle crosswind dispersing mist',
    },
    fogRisk: {
      level: 'Moderate',
      summary: 'Patchy mist is forming near low-lying bridges and agricultural fields.',
      recommendation:
        'Drive cautiously near river crossings, avoid sudden lane changes, and keep headlights on.',
    },
  },
  {
    id: 'lucknow-kanpur',
    name: 'Lucknow - Kanpur Expressway',
    region: 'Sample Corridor C',
    updatedLabel: 'Sample Data • Static Preview',
    weather: {
      temperature: '4°C',
      temperatureNote: 'Near-freezing mist',
      visibility: '45 m',
      visibilityNote: 'Zero-margin dense fog',
      humidity: '98%',
      humidityNote: 'Saturated cold air',
      windSpeed: '3 km/h',
      windNote: 'Still conditions',
    },
    fogRisk: {
      level: 'Severe',
      summary: 'Extremely low visibility under 50 meters; roadside reflectors are barely visible.',
      recommendation:
        'Delay non-essential travel until fog clears. If already driving, pull safely off the roadway at a designated rest area.',
    },
  },
  {
    id: 'jaipur-ajmer',
    name: 'Jaipur - Ajmer Highway',
    region: 'Sample Corridor D',
    updatedLabel: 'Sample Data • Static Preview',
    weather: {
      temperature: '15°C',
      temperatureNote: 'Mild winter afternoon',
      visibility: '4.5 km',
      visibilityNote: 'Clear roadway view',
      humidity: '52%',
      humidityNote: 'Dry air',
      windSpeed: '18 km/h',
      windNote: 'Steady breeze',
    },
    fogRisk: {
      level: 'Low',
      summary: 'Clear visibility across the corridor with minimal fog formation expected.',
      recommendation:
        'Normal winter driving conditions. Stay attentive near shaded curves and check updates before dusk.',
    },
  },
];

export const RISK_LEVELS = [
  {
    level: 'Low',
    range: '> 1,000 m visibility',
    colorClass: 'risk-low',
  },
  {
    level: 'Moderate',
    range: '300 m - 1,000 m',
    colorClass: 'risk-moderate',
  },
  {
    level: 'High',
    range: '80 m - 300 m',
    colorClass: 'risk-high',
  },
  {
    level: 'Severe',
    range: '< 80 m visibility',
    colorClass: 'risk-severe',
  },
];

export const FEATURES_DATA = [
  {
    id: 'live-fog-map',
    icon: 'map',
    title: 'Live Fog Map',
    tag: 'Spatial Visibility',
    description:
      'View color-coded fog density zones across highways and city outskirts so you can spot low-visibility pockets before starting your trip.',
  },
  {
    id: 'smart-route-safety',
    icon: 'route',
    title: 'Smart Route Safety',
    tag: 'Safer Corridors',
    description:
      'Compare winter travel corridors with clear safety scores, speed guidance, and rest-stop suggestions tailored to current fog severity.',
  },
  {
    id: 'real-time-alerts',
    icon: 'bell',
    title: 'Real-time Weather Alerts',
    tag: 'Early Warnings',
    description:
      'Receive timely notifications when temperature drops, humidity spikes, or sudden dense fog forms along your saved daily commute.',
  },
];
