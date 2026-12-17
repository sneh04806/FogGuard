/*
  DEVELOPMENT-ONLY Local JSON File Store
  - Used ONLY by backend/local-server.mjs when DynamoDB Local / AWS is not running.
  - This is a plain JSON file on disk (backend/local-data/dev-store.json), NOT DynamoDB.
  - Never used inside AWS Lambda.
*/

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_ALERT_PREFERENCES,
  DEFAULT_MONITORED_CITIES,
} from './defaultData.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_STORE_PATH = path.resolve(
  __dirname,
  '../../local-data/dev-store.json'
);

export function createDevJsonStore(filePath = DEFAULT_STORE_PATH) {
  let writeQueue = Promise.resolve();

  async function readDb() {
    try {
      const raw = await fs.readFile(filePath, 'utf8');
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && parsed.users
        ? parsed
        : { users: {} };
    } catch (error) {
      if (error.code === 'ENOENT') {
        return { users: {} };
      }
      throw error;
    }
  }

  async function writeDb(data) {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
  }

  function withWriteLock(fn) {
    const next = writeQueue.then(fn, fn);
    writeQueue = next.catch(() => {});
    return next;
  }

  function ensureUser(db, clientId) {
    if (!db.users[clientId]) {
      db.users[clientId] = {
        citiesInitialized: false,
        cities: [],
        preferences: { ...DEFAULT_ALERT_PREFERENCES, updatedAt: null },
      };
    }
    return db.users[clientId];
  }

  function seedDefaultsInMemory(user, excludeCityId = null) {
    user.cities = DEFAULT_MONITORED_CITIES.filter(
      (c) => c.cityId !== excludeCityId
    ).map((city, idx) => ({
      id: city.cityId,
      ...city,
      addedAt: new Date(Date.now() - idx).toISOString(),
    }));
    user.citiesInitialized = true;
  }

  return {
    storageBackend: 'dev-json-file',
    devStorePath: filePath,

    async listCities(clientId) {
      return withWriteLock(async () => {
        const db = await readDb();
        const user = ensureUser(db, clientId);
        if (!user.citiesInitialized && user.cities.length === 0) {
          seedDefaultsInMemory(user);
          await writeDb(db);
        }
        return [...user.cities];
      });
    },

    async readCitiesAndPreferences(clientId) {
      const db = await readDb();
      const user = db.users[clientId];
      if (!user || (!user.citiesInitialized && user.cities.length === 0)) {
        return {
          cities: DEFAULT_MONITORED_CITIES.map((city) => ({
            id: city.cityId,
            ...city,
            addedAt: null,
          })),
          preferences: { ...DEFAULT_ALERT_PREFERENCES, updatedAt: null },
          seededDefaultsReadOnly: true,
        };
      }
      return {
        cities: [...user.cities],
        preferences: {
          ...DEFAULT_ALERT_PREFERENCES,
          ...user.preferences,
        },
        seededDefaultsReadOnly: false,
      };
    },

    async saveCity(clientId, cityData) {
      return withWriteLock(async () => {
        const db = await readDb();
        const user = ensureUser(db, clientId);
        if (!user.citiesInitialized && user.cities.length === 0) {
          seedDefaultsInMemory(user);
        }

        const record = {
          id: cityData.cityId,
          cityId: cityData.cityId,
          city: cityData.city,
          state: cityData.state,
          coordinates: cityData.coordinates,
          tier: cityData.tier || 'city',
          placeType: cityData.placeType || 'city',
          addedAt: new Date().toISOString(),
        };

        const filtered = user.cities.filter(
          (c) => c.cityId !== record.cityId
        );
        user.cities = [record, ...filtered];
        await writeDb(db);
        return record;
      });
    },

    async deleteCity(clientId, cityId) {
      return withWriteLock(async () => {
        const db = await readDb();
        const user = ensureUser(db, clientId);
        if (!user.citiesInitialized && user.cities.length === 0) {
          const isDefault = DEFAULT_MONITORED_CITIES.some(
            (c) => c.cityId === cityId
          );
          if (!isDefault) return false;
          seedDefaultsInMemory(user, cityId);
          await writeDb(db);
          return true;
        }

        const beforeCount = user.cities.length;
        user.cities = user.cities.filter((c) => c.cityId !== cityId);
        if (user.cities.length === beforeCount) {
          return false;
        }
        await writeDb(db);
        return true;
      });
    },

    async getPreferences(clientId) {
      const db = await readDb();
      const user = db.users[clientId];
      return {
        ...DEFAULT_ALERT_PREFERENCES,
        ...(user?.preferences || {}),
      };
    },

    async savePreferences(clientId, preferences) {
      return withWriteLock(async () => {
        const db = await readDb();
        const user = ensureUser(db, clientId);
        const saved = {
          severeBelowMeters: preferences.severeBelowMeters,
          warningBelowMeters: preferences.warningBelowMeters,
          defaultFilter: preferences.defaultFilter,
          autoRefreshEnabled: preferences.autoRefreshEnabled,
          updatedAt: new Date().toISOString(),
        };
        user.preferences = saved;
        await writeDb(db);
        return saved;
      });
    },
  };
}
