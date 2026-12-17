/*
  Reusable card for displaying a single weather metric
  (Temperature, Visibility, Humidity, or Wind Speed).
*/

export default function WeatherCard({ title, value, note, icon }) {
  return (
    <article className="weather-card">
      <div className="weather-card-top">
        <span className="weather-card-title">{title}</span>
        <span className="weather-card-icon">{icon}</span>
      </div>
      <p className="weather-card-value">{value}</p>
      <p className="weather-card-note">{note}</p>
    </article>
  );
}
