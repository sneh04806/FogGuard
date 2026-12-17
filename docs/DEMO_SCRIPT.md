# FogGuard — YouTube Demo Script (Target: ~2:45 / Max 3:00)

> **Recording Note:** Sections **0:00–2:15** demonstrate features already implemented and working locally. Section **2:15–2:45** is marked **`[RECORD AFTER AWS DEPLOYMENT]`**—complete that final segment once your AWS account is verified and `sam deploy` is live so every claim in the video matches what is actually deployed.

---

## 0:00 – 0:25 | Introduction & Problem Statement
- **On Screen:** FogGuard Hero section (`http://localhost:5173`), scrolling smoothly past the foggy highway visual.
- **Narration:**
  > "Hi everyone, this is **FogGuard**, built for Winter Hacks 2026. Every winter across North India, sudden dense fog drops highway visibility below 100 meters, leading to dangerous delays and pile-ups. Standard weather apps focus on temperature, not roadway visibility or conditions along an entire route. FogGuard solves this by combining live Open-Meteo visibility data, OpenStreetMap search, OSRM highway routing, and an AWS serverless backend."

---

## 0:25 – 1:00 | Live Fog Map & Open-Meteo Integration
- **On Screen:** Scroll to **Live Fog Map — All India**. Click a marker (e.g., Delhi or Lucknow), then search for a city/town like **Shimla** or **Bareilly**. Show the `SelectedLocationPanel` updating with `Live Weather • Open-Meteo API`, temperature, humidity, wind, visibility, and fog-risk badge. Click **Save to My Alert Cities**.
- **Narration:**
  > "Here is our India-wide Live Fog Map powered by React Leaflet and spatial clustering. As I zoom in, regional cities and towns appear automatically. Clicking any marker or searching any Indian locality fetches live readings from Open-Meteo—never fabricated data—and calculates fog risk from real visibility and humidity thresholds. Right from the map panel, I can click **Save to My Alert Cities** to add this location to my personal alert watchlist."

---

## 1:00 – 1:35 | Smart Route Safety
- **On Screen:** Scroll up to **Smart Route Safety**. Click the **Delhi → Agra** preset (or enter two cities) and click **Analyze Route Safety**. Show the overall route risk pill, worst visibility, highest-risk segment, checkpoint cards, and click **View Route on Map ↓** to show the blue route polyline and checkpoint markers.
- **Narration:**
  > "Before heading out on a highway, drivers can use **Smart Route Safety**. Selecting Delhi to Agra fetches the real driving route from OSRM, samples distributed checkpoints along the highway, and checks live Open-Meteo visibility at every point in parallel. FogGuard highlights the worst visibility along the corridor, the highest-risk segment, and plots the entire route with color-coded checkpoints directly on the map."

---

## 1:35 – 2:15 | Real-Time Weather Alerts, Custom Preferences & Persistence
- **On Screen:** Scroll to **Real-Time Weather Alerts**. Point out the newly saved city from the map, add/remove a quick-add city chip, open **Alert Preferences**, change Severe threshold (e.g. `300` -> `250`) and Warning threshold (`1000` -> `900`), click **Save Preferences**, and press `F5` to refresh the page—showing the saved cities and custom thresholds remain loaded.
- **Narration:**
  > "In **Real-Time Weather Alerts**, users monitor their saved cities with clear prototype rules—Severe Fog Warning, Fog Warning, Mist Watch, or Clear. Opening **Alert Preferences** lets commuters customize their own visibility thresholds in meters and default filter. Notice when I refresh the page, both my saved cities and my custom thresholds persist from our backend API."

---

## 2:15 – 2:45 | Serverless AWS Architecture `[RECORD AFTER AWS DEPLOYMENT]`
- **On Screen (Pre-Deployment / Local Diagram):** Show the Mermaid architecture diagram in `README.md` or `backend/template.yaml`.
- **On Screen (`[RECORD AFTER AWS DEPLOYMENT]`):** Show:
  1. Deployed `ApiEndpoint` URL in `.env.local` / Network tab (`GET /alerts`, `POST /cities`, `PUT /preferences`).
  2. AWS Console → **API Gateway** routes & **Lambda** functions (`CitiesFunction`, `PreferencesFunction`, `AlertsFunction`).
  3. AWS Console → **DynamoDB → `FogGuardUserData` → Explore items** showing `USER#<clientId>` with `CITY#<cityId>` and `PREFS` records.
- **Narration (Update after deployment):**
  > "Under the hood, FogGuard runs on a serverless AWS SAM backend: Amazon API Gateway routes requests to Node.js AWS Lambda functions, which share the exact same fog and alert evaluation logic as our React app and persist saved cities and alert preferences in Amazon DynamoDB—with zero AWS credentials in the frontend. Thank you for watching!"
