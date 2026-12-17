# FogGuard — Smart Winter Fog & Road Safety Monitor

FogGuard is a weather-tech web application built for **Winter Hacks 2026** to help winter commuters and highway travelers across India monitor fog density, evaluate roadway visibility risk, inspect route-level fog hazards, and track personalized city visibility alerts.

> **Current Deployment Status:** All frontend features, Open-Meteo/OSRM integrations, and the AWS SAM backend (Lambda handlers, DynamoDB data layer, and local Node.js API runner) are implemented and tested locally. Cloud deployment to AWS (`sam deploy`) is pending AWS account verification.

---

## Problem Statement

Every winter across North India and the Indo-Gangetic plain, sudden dense fog reduces highway visibility to under 50–200 meters, causing severe pile-ups, travel delays, and unsafe driving conditions. Most general weather apps show broad city temperatures without:

- Visibility-focused fog-risk severity indicators tailored to road travel.
- Route-level checks that evaluate fog pockets **between** an origin and destination.
- Customizable visibility alert thresholds synced across sessions.
- Clear distinction between live weather readings, unavailable sensor data, and static demonstration previews.

## Proposed Solution

FogGuard combines real-time atmospheric data from **Open-Meteo**, nationwide location lookup via **OpenStreetMap Nominatim**, driving-route geometry from **OSRM**, and a serverless **AWS SAM (API Gateway + Lambda + DynamoDB)** backend so drivers can:

1. Explore live fog risk on an **India-wide interactive map** with zoom-tier clustering.
2. Analyze **Smart Route Safety** across sampled highway checkpoints before starting a trip.
3. Monitor **Real-Time Weather Alerts** for saved Indian cities with customizable visibility thresholds persisted in the backend.

---

## Key Features

### Implemented & Tested Locally
- **India-Wide Live Fog Map:** Interactive React Leaflet map with 90+ indexed Indian cities/towns, spatial pixel clustering (`mapClustering.js`), nationwide OSM Nominatim search (`indiaGeoService.js`), and live Open-Meteo weather popups (`weatherService.js`).
- **One-Click Map-to-Alerts Sync:** **"Save to My Alert Cities"** button in the map's selected-location panel (`SelectedLocationPanel.jsx`) persists cities directly to the backend and syncs with Weather Alerts.
- **Smart Route Safety Analyzer:** Queries real driving polylines from OSRM (`routeSafetyService.js`), samples 3–5 geographic checkpoints by route distance, fetches live Open-Meteo visibility at each checkpoint, and highlights the highest-risk segment without fabricating missing data.
- **Real-Time Weather Alerts & Custom Preferences:** Evaluates visibility thresholds (`< 300 m` Severe, `< 1,000 m` Fog Warning by default) via shared logic (`backend/src/shared/fogLogic.js`), supports adding/removing cities, filtering by severity, previewing static sample snapshots, and saving custom threshold preferences (`GET/PUT /preferences`).
- **Data Integrity & Graceful Fallbacks:** Never fabricates weather or visibility values when APIs fail; automatically falls back to browser-only live Open-Meteo mode if the local/remote backend is unreachable.
- **Serverless Backend + Local Runner:** AWS SAM template (`backend/template.yaml`), Node.js Lambda handlers (`health`, `cities`, `preferences`, `alerts`), `DynamoDBDocumentClient` single-table store (`dynamoUserStore.mjs`), and a pure Node.js local API runner (`backend/local-server.mjs`) with a development-only JSON file fallback (`devJsonStore.mjs`).

### Prepared for AWS Cloud Deployment (Pending Account Verification)
- **AWS API Gateway HTTP API (`FogGuardHttpApi`)** with CORS configuration.
- **AWS Lambda (`nodejs22.x`)** functions with least-privilege DynamoDB IAM policies.
- **Amazon DynamoDB (`FogGuardUserData`)** single-table `PK`/`SK` on-demand table for saved cities and user alert preferences.

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite 8, Leaflet & React Leaflet, CSS3 |
| **Weather, Geo & Routing APIs** | Open-Meteo Forecast API, OpenStreetMap Nominatim, OSRM Driving Route API |
| **Backend & Cloud (IaC)** | Node.js (ESM), AWS SAM (`template.yaml`), AWS API Gateway (HTTP API v2), AWS Lambda, Amazon DynamoDB (`@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb`) |
| **Testing & Quality** | Node.js built-in test runner (`node --test`), ESLint 10, Vite production bundler |

---

## Architecture

```mermaid
flowchart LR
    User["Browser User (React + Vite)"] -->|"HTTPS + X-FogGuard-Client-Id"| APIGW["AWS API Gateway (HTTP API)"]
    User -->|"Direct Map / Route Queries"| Geo["OpenStreetMap Nominatim & OSRM"]
    User -->|"Direct Map / Route Weather"| OpenMeteo["Open-Meteo Forecast API"]

    APIGW -->|"GET /health"| HealthFn["Lambda: health.mjs"]
    APIGW -->|"GET, POST, DELETE /cities"| CitiesFn["Lambda: cities.mjs"]
    APIGW -->|"GET, PUT /preferences"| PrefsFn["Lambda: preferences.mjs"]
    APIGW -->|"GET /alerts"| AlertsFn["Lambda: alerts.mjs"]

    CitiesFn -->|"IAM Read/Write"| DDB["Amazon DynamoDB (FogGuardUserData)"]
    PrefsFn -->|"IAM Read/Write"| DDB
    AlertsFn -->|"IAM Read-Only"| DDB
    AlertsFn -->|"Live Visibility Fetch"| OpenMeteo

    CitiesFn -.->|"Reuses"| Shared["shared/fogLogic.js"]
    AlertsFn -.->|"Reuses"| Shared
    User -.->|"Reuses"| Shared
```

### How FogGuard Uses AWS Services
- **Amazon API Gateway (HTTP API):** Exposes RESTful endpoints (`/health`, `/cities`, `/cities/{cityId}`, `/preferences`, `/alerts`) with CORS rules allowing the React frontend origin and `X-FogGuard-Client-Id` header.
- **AWS Lambda (`nodejs22.x`):** Executes serverless handlers (`backend/src/handlers/*.mjs`) using IAM execution roles—zero AWS access keys or secrets are ever placed in frontend code.
- **Amazon DynamoDB (`FogGuardUserData`):** Uses a `PAY_PER_REQUEST` single-table design (`PK = USER#<clientId>`, `SK = CITY#<cityId>` or `PREFS`) to store each browser profile's saved cities and custom alert thresholds. Inside AWS Lambda (`AWS_LAMBDA_FUNCTION_NAME` set), `storeProvider.mjs` strictly enforces DynamoDB and never falls back to local JSON storage.

> **Prototype Identifier Note:** `X-FogGuard-Client-Id` is a randomly generated UUID stored in browser `localStorage` to scope saved cities and preferences per browser profile during this hackathon prototype. It is not user authentication.

---

## Local Setup & Running Instructions

### Prerequisites
- **Node.js** v20+ (verified with Node `v26.15.0` and npm `11.21.3`)

### 1. Install Dependencies
From the repository root:

```powershell
npm install
npm --prefix backend install
```

### 2. Configure Frontend Environment
Create `.env.local` in the project root (already ignored by `.gitignore`):

```powershell
Copy-Item .env.example .env.local
```

`.env.local` contains:

```env
VITE_API_BASE_URL=http://127.0.0.1:3001
```

### 3. Start the Local Backend & Frontend
Open **Terminal 1** (Local Node.js API runner using development-only JSON file storage at `backend/local-data/dev-store.json`):

```powershell
npm --prefix backend run start:local
```

Open **Terminal 2** (React + Vite dev server):

```powershell
npm run dev
```

Open `http://localhost:5173` in your browser.

> **Note:** When running `start:local` without `DYNAMODB_ENDPOINT`, data is persisted in a local JSON file (`backend/local-data/dev-store.json`) strictly for local development without Docker. To test against DynamoDB Local on port `8000`, set `$env:DYNAMODB_ENDPOINT="http://127.0.0.1:8000"` before starting the backend.

### 4. Run Tests, Linter & Production Build

```powershell
npm test
npm run lint
npm run build
```

---

## Backend API Documentation

All endpoints except `GET /health` expect header `X-FogGuard-Client-Id: <8-64 chars matching [a-zA-Z0-9_-]>`.

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Returns backend status and active storage backend (`dynamodb` or `dev-json-file`). |
| `GET` | `/cities` | Lists saved alert cities for the client (seeds 4 default Indian cities on first visit). |
| `POST` | `/cities` | Saves a city (`city`, `state`, `coordinates: [lat, lon]`, optional `cityId`, `tier`, `placeType`). |
| `DELETE` | `/cities/{cityId}` | Removes a saved city for the client (`404` if not found). |
| `GET` | `/preferences` | Returns user alert thresholds (`severeBelowMeters`, `warningBelowMeters`, `defaultFilter`, `autoRefreshEnabled`). |
| `PUT` | `/preferences` | Validates and updates user alert preferences (`warningBelowMeters` must exceed `severeBelowMeters`). |
| `GET` | `/alerts` | Loads saved cities + preferences, fetches live Open-Meteo readings, and evaluates fog alerts (`?refresh=true` bypasses warm cache). |

---

## Deploying to AWS (After AWS Account Verification)

> **Prerequisites:** AWS CLI, AWS SAM CLI, and an IAM user/role configured via `aws configure` (kept locally on your machine, never inside `src/`).

1. **Build the SAM application:**
   ```powershell
   cd backend
   sam build
   ```
2. **Deploy to AWS (recommended region `ap-south-1` for India):**
   ```powershell
   sam deploy --guided
   ```
   - Stack Name: `fogguard-backend`
   - AWS Region: `ap-south-1`
   - Parameter `AllowedOrigin`: your deployed frontend URL (or `http://localhost:5173` while testing locally)
   - Allow SAM CLI IAM role creation: `Y`
3. **Connect the Frontend:**
   - Copy the `ApiEndpoint` output printed by `sam deploy` (for example, `https://<api-id>.execute-api.ap-south-1.amazonaws.com`).
   - Set `VITE_API_BASE_URL` to that URL in `.env.local` (or your static hosting environment variables) and run `npm run build`.

---

## Documentation

- [Hackathon Submission Write-Up (Winter Hacks 2026)](docs/HACKATHON_SUBMISSION.md)
- [YouTube Demo Script (Under 3 Minutes)](docs/DEMO_SCRIPT.md)
