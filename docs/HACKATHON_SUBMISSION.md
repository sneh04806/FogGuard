# FogGuard — Winter Hacks 2026 Project Write-Up

## 1. Project Description
**FogGuard** is a winter road-safety and fog-visibility intelligence platform focused on Indian cities and highway corridors. It brings together live meteorological visibility data, spatial map clustering, route-level fog hazard scanning, and personalized city alert monitoring into a clean, responsive web application backed by an AWS serverless architecture.

---

## 2. Problem Statement
During North Indian winter months, dense radiation fog frequently drops roadway visibility below 100 meters, leading to multi-vehicle collisions and unexpected highway closures. Travelers face three key gaps in standard weather apps:
1. **Temperature-first reporting:** Most apps bury visibility metrics and offer no driving-specific fog severity classification.
2. **No corridor-level awareness:** A city of origin may be clear while an expressway midpoint (such as the Yamuna Expressway or Agra–Lucknow corridor) is experiencing severe fog.
3. **Lack of custom alert persistence:** Commuters want to save specific towns and customize visibility alert thresholds without losing settings on every refresh—and without trusting fabricated fallback numbers when sensors or APIs are offline.

---

## 3. Proposed Solution
FogGuard addresses these gaps with a transparent, data-integrity-first architecture:
- **Live Open-Meteo integration** extracts current temperature, humidity, wind speed, WMO weather codes, and hourly visibility in meters.
- **Shared fog-risk & alert evaluation rules** (`backend/src/shared/fogLogic.js`) ensure identical classification across both the React client and AWS Lambda handlers, while explicitly flagging missing data or API errors instead of inventing numbers.
- **Serverless AWS persistence** stores each user's monitored cities and custom alert thresholds in Amazon DynamoDB behind Amazon API Gateway and AWS Lambda—with zero AWS credentials stored in the frontend.

---

## 4. Key Features

### Implemented & Verified Locally
1. **India-Wide Live Fog Map:**
   - 90+ built-in Indian metros, regional cities, and highway towns (`src/data/indiaLocations.js`) plus nationwide OpenStreetMap Nominatim search (`src/services/indiaGeoService.js`).
   - Zoom-tier filtering and pixel-space marker clustering (`src/utils/mapClustering.js`).
   - Interactive marker popups, detailed selected-location panel (`SelectedLocationPanel.jsx`), and a **"Save to My Alert Cities"** action synced with Weather Alerts.
2. **Smart Route Safety Analyzer:**
   - Real driving polylines from OSRM (`src/services/routeSafetyService.js`).
   - Samples 3 checkpoints on short routes (`< 40 km`) and 5 checkpoints on longer highway routes (`>= 40 km`), checks live Open-Meteo readings in parallel, identifies the worst visibility and highest-risk segment, and renders the route directly on the Live Fog Map.
   - Refuses to claim a route is `Low` risk if any checkpoint fails to load (`overallRisk: "Unavailable"`).
3. **Real-Time Weather Alerts & User Preferences:**
   - Evaluates live visibility against prototype thresholds (default: `< 300 m` Severe, `< 1,000 m` Fog Warning) and supports static sample snapshot previewing.
   - Lets users add/remove cities, filter by alert severity, and save custom thresholds (`severeBelowMeters`, `warningBelowMeters`, `defaultFilter`, `autoRefreshEnabled`) via the backend API.
4. **Local Serverless Simulation & Graceful Fallback:**
   - Pure Node.js local API runner (`backend/local-server.mjs`) dispatches HTTP requests directly to the Lambda handlers (`health.mjs`, `cities.mjs`, `preferences.mjs`, `alerts.mjs`) using a development-only JSON file store (`devJsonStore.mjs`).
   - If the backend is offline, the React frontend notifies the user and continues operating in browser-only live Open-Meteo mode.

### Prepared for AWS Cloud Deployment (Pending Account Verification)
- Complete AWS SAM Infrastructure-as-Code template (`backend/template.yaml`) defining API Gateway HTTP API, Lambda functions, least-privilege IAM policies, and Amazon DynamoDB table (`FogGuardUserData`).

---

## 5. Technology Stack
- **Frontend:** React 19, Vite 8, Leaflet, React Leaflet, Custom SVG Icons, Responsive CSS
- **External APIs:** Open-Meteo Forecast API, OpenStreetMap Nominatim, OSRM Routing API
- **Backend / Serverless:** Node.js 22 ESM, AWS SAM, Amazon API Gateway (HTTP API v2), AWS Lambda, Amazon DynamoDB (`@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb`)
- **Testing & Tooling:** Node.js built-in test runner (`node --test`), ESLint, Vite Build

---

## 6. AWS Architecture Explanation
1. **Browser Client (`src/services/backendApiService.js`):** Communicates strictly over HTTPS to `VITE_API_BASE_URL` using `fetch()` and sends a prototype `X-FogGuard-Client-Id` UUID persisted in `localStorage`. No AWS IAM keys exist anywhere in the frontend.
2. **Amazon API Gateway (`FogGuardHttpApi`):** Routes `/health`, `/cities`, `/cities/{cityId}`, `/preferences`, and `/alerts` to dedicated Lambda handlers and enforces CORS.
3. **AWS Lambda (`backend/src/handlers/*.mjs`):**
   - `health.mjs`: Reports service health and active storage backend.
   - `cities.mjs`: Handles `GET`, `POST`, and `DELETE` for saved cities with strict payload validation.
   - `preferences.mjs`: Handles `GET` and `PUT` for visibility alert thresholds and filter preferences.
   - `alerts.mjs`: Reads saved cities + preferences from DynamoDB, queries Open-Meteo in parallel, and evaluates alerts using `shared/fogLogic.js`.
4. **Amazon DynamoDB (`FogGuardUserData`):** Single-table `PK`/`SK` schema (`PAY_PER_REQUEST`) storing both `CITY#<cityId>` items and `PREFS` items under `USER#<clientId>`. `storeProvider.mjs` guarantees DynamoDB is always selected when `AWS_LAMBDA_FUNCTION_NAME` is present.

---

## 7. How FogGuard Uses AWS Services
- **API Gateway** provides a managed, scalable HTTPS entry point without managing servers.
- **AWS Lambda** runs stateless Node.js backend logic on demand, keeping Open-Meteo aggregation and DynamoDB access off the client.
- **Amazon DynamoDB** persists user-specific city watchlists and alert threshold preferences with millisecond single-partition `Query` lookups.
- **AWS IAM (via SAM policies)** enforces least privilege: `AlertsFunction` receives `DynamoDBReadPolicy` only, while `CitiesFunction` and `PreferencesFunction` receive `DynamoDBCrudPolicy` scoped strictly to `FogGuardUserData`.

---

## 8. Setup and Installation Instructions
See [README.md](../README.md#local-setup--running-instructions) for full step-by-step local setup, testing (`npm test`, `npm run lint`, `npm run build`), and post-verification `sam build` / `sam deploy --guided` deployment instructions.

---

## 9. Future Improvements
- **User Authentication:** Replace the prototype `localStorage` `clientId` with Amazon Cognito JWT authorizers on API Gateway HTTP API so users can sync cities across mobile and desktop devices.
- **Proactive Push / SMS Notifications:** Trigger scheduled Amazon EventBridge rules + AWS Lambda checks against DynamoDB watchlists to send Amazon SNS email/SMS warnings before morning commutes.
- **Historical Fog Trend Analytics:** Log anonymized fog-risk snapshots to Amazon S3 / DynamoDB TTL tables for corridor-level winter fog heatmaps.
- **Automated CI/CD:** Add GitHub Actions workflows for running `npm test`, `npm run lint`, `npm run build`, and `sam validate`.

---

## 10. Winter Hacks 2026 Readiness Summary
- **Implemented & Tested Now:** All 4 core UI features (Live Fog Map, Open-Meteo integration, Smart Route Safety, Real-Time Weather Alerts), shared fog/alert rules, full React-to-backend integration, persistent local API testing, ESLint, production build, and 15 automated unit/API tests.
- **Pending AWS Account Verification:** Running `sam build` and `sam deploy --guided` to provision the live API Gateway, Lambda functions, and DynamoDB table in `ap-south-1`, then updating `VITE_API_BASE_URL` to the deployed `ApiEndpoint`.
