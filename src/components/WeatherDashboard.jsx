import WeatherCard from './WeatherCard';
import {
  ThermometerIcon,
  EyeIcon,
  DropletIcon,
  WindIcon,
} from './Icons';
import './WeatherDashboard.css';

export default function WeatherDashboard({ location }) {
  const { name, region, updatedLabel, weather } = location;

  const cards = [
    {
      title: 'Temperature',
      value: weather.temperature,
      note: weather.temperatureNote,
      icon: <ThermometerIcon size={22} />,
    },
    {
      title: 'Visibility',
      value: weather.visibility,
      note: weather.visibilityNote,
      icon: <EyeIcon size={22} />,
    },
    {
      title: 'Humidity',
      value: weather.humidity,
      note: weather.humidityNote,
      icon: <DropletIcon size={22} />,
    },
    {
      title: 'Wind Speed',
      value: weather.windSpeed,
      note: weather.windNote,
      icon: <WindIcon size={22} />,
    },
  ];

  return (
    <section id="weather-dashboard" className="dashboard-section">
      <div className="container">
        <div className="section-header">
          <div>
            <span className="section-eyebrow">Weather Dashboard</span>
            <h2 className="section-title">{name}</h2>
            <p className="section-subtitle">
              {region} — Previewing key atmospheric conditions that affect winter
              road fog.
            </p>
          </div>
          <span className="sample-badge">
            <span className="sample-badge-dot" aria-hidden="true" />
            {updatedLabel}
          </span>
        </div>

        <div className="weather-grid">
          {cards.map((card) => (
            <WeatherCard
              key={card.title}
              title={card.title}
              value={card.value}
              note={card.note}
              icon={card.icon}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
