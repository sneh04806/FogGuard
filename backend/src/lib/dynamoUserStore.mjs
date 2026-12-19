/*
  Amazon DynamoDB User Data Store
  Uses DynamoDBDocumentClient and dynamoClient.mjs for persistent storage
  in table FogGuardUserData (single-table PK/SK design).
*/

import {
  BatchWriteCommand,
  DeleteCommand,
  GetCommand,
  PutCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
import { getDynamoDocClient, getTableName } from './dynamoClient.mjs';
import {
  DEFAULT_ALERT_PREFERENCES,
  DEFAULT_MONITORED_CITIES,
} from './defaultData.mjs';

function userPk(userId) {
  return `USER#${userId}`;
}

function citySk(cityId) {
  return `CITY#${cityId}`;
}

const PREFS_SK = 'PREFS';

function stripCityRecord(item) {
  return {
    id: item.cityId,
    cityId: item.cityId,
    city: item.city,
    state: item.state,
    coordinates: item.coordinates,
    tier: item.tier || 'city',
    placeType: item.placeType || 'city',
    addedAt: item.addedAt,
  };
}

function stripPrefsRecord(item) {
  return {
    severeBelowMeters:
      item?.severeBelowMeters ?? DEFAULT_ALERT_PREFERENCES.severeBelowMeters,
    warningBelowMeters:
      item?.warningBelowMeters ?? DEFAULT_ALERT_PREFERENCES.warningBelowMeters,
    defaultFilter:
      item?.defaultFilter ?? DEFAULT_ALERT_PREFERENCES.defaultFilter,
    autoRefreshEnabled:
      typeof item?.autoRefreshEnabled === 'boolean'
        ? item.autoRefreshEnabled
        : DEFAULT_ALERT_PREFERENCES.autoRefreshEnabled,
    updatedAt: item?.updatedAt || null,
  };
}

export function createDynamoUserStore({
  docClient = getDynamoDocClient(),
  tableName = getTableName(),
} = {}) {
  async function queryUserPartition(clientId) {
    const response = await docClient.send(
      new QueryCommand({
        TableName: tableName,
        KeyConditionExpression: 'PK = :pk',
        ExpressionAttributeValues: {
          ':pk': userPk(clientId),
        },
      })
    );

    const items = (response.Items || []).filter(
      (item) => !item.ownerSub || item.ownerSub === clientId
    );
    const prefsItem = items.find((item) => item.SK === PREFS_SK) || null;
    const cityItems = items
      .filter((item) => typeof item.SK === 'string' && item.SK.startsWith('CITY#'))
      .sort((a, b) => (b.addedAt || '').localeCompare(a.addedAt || ''));

    return { prefsItem, cityItems };
  }

  async function seedDefaultCities(clientId, existingPrefsItem = null, excludeCityId = null) {
    const now = new Date().toISOString();
    const citiesToSeed = DEFAULT_MONITORED_CITIES.filter(
      (c) => c.cityId !== excludeCityId
    );

    const putRequests = citiesToSeed.map((city, idx) => ({
      PutRequest: {
        Item: {
          PK: userPk(clientId),
          SK: citySk(city.cityId),
          entityType: 'CITY',
          ownerSub: clientId,
          ...city,
          // Offset timestamps by 1ms so default order is preserved on sort
          addedAt: new Date(Date.now() - idx).toISOString(),
        },
      },
    }));

    putRequests.push({
      PutRequest: {
        Item: {
          PK: userPk(clientId),
          SK: PREFS_SK,
          entityType: 'PREFERENCES',
          ownerSub: clientId,
          ...stripPrefsRecord(existingPrefsItem),
          citiesInitialized: true,
          updatedAt: existingPrefsItem?.updatedAt || now,
        },
      },
    });

    await docClient.send(
      new BatchWriteCommand({
        RequestItems: {
          [tableName]: putRequests,
        },
      })
    );

    return citiesToSeed.map((city, idx) => ({
      id: city.cityId,
      ...city,
      addedAt: new Date(Date.now() - idx).toISOString(),
    }));
  }

  return {
    storageBackend: 'dynamodb',

    async listCities(clientId) {
      const { prefsItem, cityItems } = await queryUserPartition(clientId);

      if (!prefsItem?.citiesInitialized && cityItems.length === 0) {
        return seedDefaultCities(clientId, prefsItem);
      }

      return cityItems.map(stripCityRecord);
    },

    async readCitiesAndPreferences(clientId) {
      const { prefsItem, cityItems } = await queryUserPartition(clientId);
      const preferences = stripPrefsRecord(prefsItem);

      if (!prefsItem?.citiesInitialized && cityItems.length === 0) {
        return {
          cities: DEFAULT_MONITORED_CITIES.map((city) => ({
            id: city.cityId,
            ...city,
            addedAt: null,
          })),
          preferences,
          seededDefaultsReadOnly: true,
        };
      }

      return {
        cities: cityItems.map(stripCityRecord),
        preferences,
        seededDefaultsReadOnly: false,
      };
    },

    async saveCity(clientId, cityData) {
      const { prefsItem, cityItems } = await queryUserPartition(clientId);
      if (!prefsItem?.citiesInitialized && cityItems.length === 0) {
        await seedDefaultCities(clientId, prefsItem);
      }

      const now = new Date().toISOString();
      const item = {
        PK: userPk(clientId),
        SK: citySk(cityData.cityId),
        entityType: 'CITY',
        ownerSub: clientId,
        cityId: cityData.cityId,
        city: cityData.city,
        state: cityData.state,
        coordinates: cityData.coordinates,
        tier: cityData.tier || 'city',
        placeType: cityData.placeType || 'city',
        addedAt: now,
      };

      await docClient.send(
        new PutCommand({
          TableName: tableName,
          Item: item,
        })
      );

      return stripCityRecord(item);
    },

    async deleteCity(clientId, cityId) {
      const { prefsItem, cityItems } = await queryUserPartition(clientId);

      if (!prefsItem?.citiesInitialized && cityItems.length === 0) {
        const isDefault = DEFAULT_MONITORED_CITIES.some(
          (c) => c.cityId === cityId
        );
        if (!isDefault) {
          return false;
        }
        await seedDefaultCities(clientId, prefsItem, cityId);
        return true;
      }

      const existing = cityItems.find((item) => item.cityId === cityId);
      if (!existing) {
        return false;
      }

      try {
        await docClient.send(
          new DeleteCommand({
            TableName: tableName,
            Key: {
              PK: userPk(clientId),
              SK: citySk(cityId),
            },
            ConditionExpression:
              'attribute_exists(PK) AND attribute_exists(SK) AND (attribute_not_exists(ownerSub) OR ownerSub = :ownerSub)',
            ExpressionAttributeValues: {
              ':ownerSub': clientId,
            },
          })
        );
      } catch (error) {
        if (error?.name === 'ConditionalCheckFailedException') {
          return false;
        }
        throw error;
      }

      return true;
    },

    async getPreferences(clientId) {
      const response = await docClient.send(
        new GetCommand({
          TableName: tableName,
          Key: {
            PK: userPk(clientId),
            SK: PREFS_SK,
          },
        })
      );

      return stripPrefsRecord(response.Item);
    },

    async savePreferences(clientId, preferences) {
      const existing = await docClient.send(
        new GetCommand({
          TableName: tableName,
          Key: {
            PK: userPk(clientId),
            SK: PREFS_SK,
          },
        })
      );

      const now = new Date().toISOString();
      const item = {
        PK: userPk(clientId),
        SK: PREFS_SK,
        entityType: 'PREFERENCES',
        ownerSub: clientId,
        severeBelowMeters: preferences.severeBelowMeters,
        warningBelowMeters: preferences.warningBelowMeters,
        defaultFilter: preferences.defaultFilter,
        autoRefreshEnabled: preferences.autoRefreshEnabled,
        citiesInitialized: Boolean(existing.Item?.citiesInitialized),
        updatedAt: now,
      };

      await docClient.send(
        new PutCommand({
          TableName: tableName,
          Item: item,
        })
      );

      return stripPrefsRecord(item);
    },
  };
}
