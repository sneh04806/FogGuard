/*
  Amazon DynamoDB DocumentClient Factory
  - In AWS Lambda: uses the Lambda IAM Execution Role automatically (zero hardcoded keys).
  - Locally with DynamoDB Local: set DYNAMODB_ENDPOINT (e.g. http://127.0.0.1:8000).
*/

import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

let cachedDocClient = null;

export function getTableName() {
  return process.env.TABLE_NAME || 'FogGuardUserData';
}

export function getDynamoDocClient() {
  if (cachedDocClient) {
    return cachedDocClient;
  }

  const region = process.env.AWS_REGION || 'ap-south-1';
  const localEndpoint = (process.env.DYNAMODB_ENDPOINT || '').trim();

  const clientConfig = { region };

  if (localEndpoint) {
    // DynamoDB Local requires non-empty dummy strings for SDK signing;
    // these are strictly for a local Docker/Java DynamoDB instance, never AWS.
    clientConfig.endpoint = localEndpoint;
    clientConfig.credentials = {
      accessKeyId: 'local',
      secretAccessKey: 'local',
    };
  }

  const baseClient = new DynamoDBClient(clientConfig);
  cachedDocClient = DynamoDBDocumentClient.from(baseClient, {
    marshallOptions: {
      removeUndefinedValues: true,
    },
  });

  return cachedDocClient;
}
