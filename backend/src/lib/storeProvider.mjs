/*
  Store Provider
  - Always returns the Amazon DynamoDB store in AWS Lambda or when DYNAMODB_ENDPOINT is configured.
  - Only returns the development-only JSON file store when running locally with
    FOGGUARD_DEV_STORAGE=json outside AWS Lambda.
*/

import { createDynamoUserStore } from './dynamoUserStore.mjs';
import { createDevJsonStore } from './devJsonStore.mjs';

let cachedDevStore = null;

export function getUserStore(overrideStore = null) {
  if (overrideStore) {
    return overrideStore;
  }

  const isRunningInLambda = Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);
  if (!isRunningInLambda && process.env.FOGGUARD_DEV_STORAGE === 'json') {
    if (!cachedDevStore) {
      cachedDevStore = createDevJsonStore(process.env.FOGGUARD_DEV_JSON_PATH);
    }
    return cachedDevStore;
  }

  return createDynamoUserStore();
}
