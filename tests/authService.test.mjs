import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AuthServiceError,
  configureCognito,
  confirmPasswordReset,
  confirmSignUpAndSignIn,
  confirmSignUpWithCognito,
  evaluatePasswordRequirements,
  getCurrentCognitoSession,
  isCognitoConfigured,
  mapCognitoError,
  requestPasswordReset,
  resendVerificationCode,
  signInWithCognito,
  signOutFromCognito,
  signUpWithCognito,
  validateConfirmResetPasswordForm,
  validateConfirmSignUpForm,
  validateForgotPasswordForm,
  validateSignInForm,
  validateSignUpForm,
  validateVerificationCode,
} from '../src/services/authService.js';

test('authService validates sign-in fields accurately', () => {
  assert.deepEqual(
    validateSignInForm({ email: '', password: '' }),
    {
      email: 'Email address is required.',
      password: 'Password is required.',
    }
  );

  assert.equal(
    validateSignInForm({ email: 'not-an-email', password: 'secret' }).email,
    'Enter a valid email address (for example, driver@example.com).'
  );

  assert.deepEqual(
    validateSignInForm({ email: 'driver@fogguard.in', password: 'Password@123' }),
    {}
  );
});

test('authService validates sign-up fields and password rules', () => {
  const weakChecks = evaluatePasswordRequirements('abc');
  assert.equal(weakChecks.filter((rule) => rule.met).length, 1);

  const strongChecks = evaluatePasswordRequirements('FogGuard@2026');
  assert.ok(strongChecks.every((rule) => rule.met));

  const errors = validateSignUpForm({
    name: 'A',
    email: 'invalid',
    password: 'weak',
    confirmPassword: 'different',
  });
  assert.ok(errors.name);
  assert.ok(errors.email);
  assert.ok(errors.password);
  assert.ok(errors.confirmPassword);

  const validErrors = validateSignUpForm({
    name: 'Aarav Sharma',
    email: 'aarav@fogguard.in',
    password: 'FogGuard@2026',
    confirmPassword: 'FogGuard@2026',
  });
  assert.deepEqual(validErrors, {});
});

test('authService validates forgot password email and verification codes', () => {
  assert.ok(validateForgotPasswordForm({ email: '' }).email);
  assert.deepEqual(
    validateForgotPasswordForm({ email: 'aarav@fogguard.in' }),
    {}
  );

  assert.ok(validateVerificationCode(''));
  assert.ok(validateVerificationCode('12ab'));
  assert.equal(validateVerificationCode('123456'), '');

  assert.ok(validateConfirmSignUpForm({ email: 'bad', code: '12' }).email);
  assert.ok(validateConfirmSignUpForm({ email: 'bad', code: '12' }).code);
  assert.deepEqual(
    validateConfirmSignUpForm({ email: 'aarav@fogguard.in', code: '654321' }),
    {}
  );

  const resetErrors = validateConfirmResetPasswordForm({
    email: 'bad',
    code: '123',
    newPassword: 'weak',
    confirmPassword: 'other',
  });
  assert.ok(resetErrors.email);
  assert.ok(resetErrors.code);
  assert.ok(resetErrors.newPassword);
  assert.ok(resetErrors.confirmPassword);

  assert.deepEqual(
    validateConfirmResetPasswordForm({
      email: 'aarav@fogguard.in',
      code: '654321',
      newPassword: 'FogGuard@2026',
      confirmPassword: 'FogGuard@2026',
    }),
    {}
  );
});

test('authService maps Cognito and network errors gracefully', () => {
  const wrongPassword = mapCognitoError(
    { name: 'NotAuthorizedException', message: 'Incorrect username or password.' },
    undefined,
    { context: 'signin' }
  );
  assert.equal(wrongPassword.code, 'INVALID_CREDENTIALS');
  assert.match(wrongPassword.message, /incorrect email or password/i);

  const clientSecretError = mapCognitoError(
    {
      name: 'NotAuthorizedException',
      message:
        'Client 57cc1gen3a1r8gpihcr0h708nr is configured with secret but SECRET_HASH was not received',
    },
    'Unable to create your account right now. Please try again.',
    { context: 'signup' }
  );
  assert.equal(clientSecretError.code, 'CLIENT_SECRET_NOT_SUPPORTED');
  assert.match(clientSecretError.message, /client secret/i);
  assert.doesNotMatch(clientSecretError.message, /incorrect email or password/i);

  const signUpDisabled = mapCognitoError(
    {
      name: 'NotAuthorizedException',
      message: 'SignUp is not permitted for this user pool',
    },
    'Unable to create your account right now. Please try again.',
    { context: 'signup' }
  );
  assert.equal(signUpDisabled.code, 'SIGNUP_NOT_ALLOWED');
  assert.doesNotMatch(signUpDisabled.message, /incorrect email or password/i);

  const signUpGenericNotAuth = mapCognitoError(
    {
      name: 'NotAuthorizedException',
      message: 'Custom authorization failure during registration',
    },
    'Unable to create your account right now. Please try again.',
    { context: 'signup' }
  );
  assert.equal(signUpGenericNotAuth.code, 'NOT_AUTHORIZED');
  assert.equal(
    signUpGenericNotAuth.message,
    'Custom authorization failure during registration'
  );

  const disabledAccount = mapCognitoError(
    { name: 'NotAuthorizedException', message: 'User is disabled.' },
    undefined,
    { context: 'signin' }
  );
  assert.equal(disabledAccount.code, 'USER_DISABLED');

  const unverified = mapCognitoError({ name: 'UserNotConfirmedException' });
  assert.equal(unverified.code, 'EMAIL_NOT_VERIFIED');
  assert.match(unverified.message, /not verified/i);

  const duplicate = mapCognitoError({ name: 'UsernameExistsException' });
  assert.equal(duplicate.code, 'USER_ALREADY_EXISTS');
  assert.match(duplicate.message, /already exists/i);

  const expired = mapCognitoError({ name: 'ExpiredCodeException' });
  assert.equal(expired.code, 'EXPIRED_CODE');
  assert.match(expired.message, /expired/i);

  const badCode = mapCognitoError({ name: 'CodeMismatchException' });
  assert.equal(badCode.code, 'INVALID_CODE');
  assert.match(badCode.message, /incorrect/i);

  const network = mapCognitoError(new TypeError('Failed to fetch'));
  assert.equal(network.code, 'NETWORK_ERROR');
  assert.match(network.message, /unable to reach amazon cognito/i);

  const rateLimited = mapCognitoError({ name: 'TooManyRequestsException' });
  assert.equal(rateLimited.code, 'RATE_LIMITED');

  const userNotFoundSignIn = mapCognitoError(
    { name: 'UserNotFoundException' },
    undefined,
    { context: 'signin' }
  );
  assert.equal(userNotFoundSignIn.code, 'USER_NOT_FOUND');
  assert.match(userNotFoundSignIn.message, /incorrect email or password/i);

  const userNotFoundSignUp = mapCognitoError(
    { name: 'UserNotFoundException', message: 'Unexpected signup error' },
    'Unable to create your account right now. Please try again.',
    { context: 'signup' }
  );
  assert.equal(userNotFoundSignUp.code, 'USER_NOT_FOUND');
  assert.doesNotMatch(userNotFoundSignUp.message, /incorrect email or password/i);

  const userNotFoundReset = mapCognitoError(
    { name: 'UserNotFoundException' },
    undefined,
    { context: 'reset' }
  );
  assert.equal(userNotFoundReset.code, 'USER_NOT_FOUND');
  assert.match(userNotFoundReset.message, /no account was found/i);
});

test('authService never performs fake authentication without Cognito config', async () => {
  const prevConfig = globalThis.__FOGGUARD_COGNITO_CONFIG__;
  try {
    globalThis.__FOGGUARD_COGNITO_CONFIG__ = {};
    assert.equal(isCognitoConfigured(), false);
    assert.equal(configureCognito(), false);

    await assert.rejects(
      () =>
        signInWithCognito({
          email: 'aarav@fogguard.in',
          password: 'FogGuard@2026',
        }),
      (err) =>
        err instanceof AuthServiceError &&
        err.code === 'COGNITO_NOT_CONFIGURED'
    );

    await assert.rejects(
      () =>
        signUpWithCognito({
          name: 'Aarav Sharma',
          email: 'aarav@fogguard.in',
          password: 'FogGuard@2026',
        }),
      (err) =>
        err instanceof AuthServiceError &&
        err.code === 'COGNITO_NOT_CONFIGURED'
    );

    await assert.rejects(
      () =>
        confirmSignUpWithCognito({
          email: 'aarav@fogguard.in',
          code: '123456',
        }),
      (err) =>
        err instanceof AuthServiceError &&
        err.code === 'COGNITO_NOT_CONFIGURED'
    );

    await assert.rejects(
      () => resendVerificationCode({ email: 'aarav@fogguard.in' }),
      (err) =>
        err instanceof AuthServiceError &&
        err.code === 'COGNITO_NOT_CONFIGURED'
    );

    await assert.rejects(
      () => requestPasswordReset({ email: 'aarav@fogguard.in' }),
      (err) =>
        err instanceof AuthServiceError &&
        err.code === 'COGNITO_NOT_CONFIGURED'
    );

    await assert.rejects(
      () =>
        confirmPasswordReset({
          email: 'aarav@fogguard.in',
          code: '123456',
          newPassword: 'FogGuard@2026',
        }),
      (err) =>
        err instanceof AuthServiceError &&
        err.code === 'COGNITO_NOT_CONFIGURED'
    );
  } finally {
    globalThis.__FOGGUARD_COGNITO_CONFIG__ = prevConfig;
  }
});

test('authService rejects mismatched region and user pool ID', () => {
  const prevConfig = globalThis.__FOGGUARD_COGNITO_CONFIG__;
  try {
    globalThis.__FOGGUARD_COGNITO_CONFIG__ = {
      region: 'us-east-1',
      userPoolId: 'ap-south-1_example',
      userPoolClientId: '1234567890abcdef',
    };
    assert.throws(
      () => configureCognito(),
      (err) =>
        err instanceof AuthServiceError &&
        err.code === 'COGNITO_CONFIG_MISMATCH'
    );
  } finally {
    globalThis.__FOGGUARD_COGNITO_CONFIG__ = prevConfig;
  }
});

test('authService session restoration returns null and signOut resolves cleanly without fake state', async () => {
  const prevConfig = globalThis.__FOGGUARD_COGNITO_CONFIG__;
  try {
    globalThis.__FOGGUARD_COGNITO_CONFIG__ = {};
    assert.equal(await getCurrentCognitoSession(), null);
    await assert.doesNotReject(() => signOutFromCognito());

    globalThis.__FOGGUARD_COGNITO_CONFIG__ = {
      region: 'ap-south-1',
      userPoolId: 'ap-south-1_example',
      userPoolClientId: '1234567890abcdef',
    };
    assert.equal(isCognitoConfigured(), true);
    assert.equal(configureCognito(), true);
    assert.equal(await getCurrentCognitoSession(), null);
    await assert.doesNotReject(() => signOutFromCognito());
  } finally {
    globalThis.__FOGGUARD_COGNITO_CONFIG__ = prevConfig;
  }
});

test('confirmSignUpAndSignIn automatically signs in after successful verification', async () => {
  const calls = [];
  const fakeSession = {
    user: { userId: 'sub-123', email: 'aarav@fogguard.in' },
    tokens: { idToken: 'id-token', accessToken: 'access-token' },
    userSub: 'sub-123',
  };

  const result = await confirmSignUpAndSignIn(
    {
      email: '  Aarav@FogGuard.in ',
      code: '123456',
      password: 'FogGuard@2026',
    },
    {
      confirmFn: async (input) => {
        calls.push(['confirm', input]);
        return { isSignUpComplete: true, nextStep: { signUpStep: 'DONE' } };
      },
      signInFn: async (input) => {
        calls.push(['signIn', input]);
        return { isSignedIn: true, nextStep: { signInStep: 'DONE' }, session: fakeSession };
      },
    }
  );

  assert.equal(result.verified, true);
  assert.equal(result.autoSignedIn, true);
  assert.equal(result.requiresManualSignIn, false);
  assert.deepEqual(result.session, fakeSession);
  assert.equal(result.signInError, null);
  assert.deepEqual(calls, [
    ['confirm', { email: 'aarav@fogguard.in', code: '123456' }],
    ['signIn', { email: 'aarav@fogguard.in', password: 'FogGuard@2026' }],
  ]);
});

test('confirmSignUpAndSignIn falls back to manual sign-in without an in-memory password', async () => {
  let signInCalled = false;

  const result = await confirmSignUpAndSignIn(
    { email: 'aarav@fogguard.in', code: '123456', password: '' },
    {
      confirmFn: async () => ({ isSignUpComplete: true, nextStep: { signUpStep: 'DONE' } }),
      signInFn: async () => {
        signInCalled = true;
        return null;
      },
    }
  );

  assert.equal(result.verified, true);
  assert.equal(result.autoSignedIn, false);
  assert.equal(result.requiresManualSignIn, true);
  assert.equal(result.reason, 'MISSING_PASSWORD');
  assert.equal(result.session, null);
  assert.equal(signInCalled, false);
});

test('confirmSignUpAndSignIn reports verification success when automatic sign-in fails or requires another step', async () => {
  const networkFailure = await confirmSignUpAndSignIn(
    { email: 'aarav@fogguard.in', code: '123456', password: 'FogGuard@2026' },
    {
      confirmFn: async () => ({ isSignUpComplete: true, nextStep: { signUpStep: 'DONE' } }),
      signInFn: async () => {
        throw new TypeError('Failed to fetch');
      },
    }
  );

  assert.equal(networkFailure.verified, true);
  assert.equal(networkFailure.autoSignedIn, false);
  assert.equal(networkFailure.requiresManualSignIn, true);
  assert.equal(networkFailure.reason, 'AUTO_SIGN_IN_FAILED');
  assert.equal(networkFailure.signInError.code, 'NETWORK_ERROR');
  assert.equal(networkFailure.session, null);

  const extraStep = await confirmSignUpAndSignIn(
    { email: 'aarav@fogguard.in', code: '123456', password: 'FogGuard@2026' },
    {
      confirmFn: async () => ({ isSignUpComplete: true, nextStep: { signUpStep: 'DONE' } }),
      signInFn: async () => {
        throw new AuthServiceError(
          'Additional verification is required to complete sign in.',
          'ADDITIONAL_STEP_REQUIRED'
        );
      },
    }
  );

  assert.equal(extraStep.verified, true);
  assert.equal(extraStep.autoSignedIn, false);
  assert.equal(extraStep.requiresManualSignIn, true);
  assert.equal(extraStep.reason, 'ADDITIONAL_STEP_REQUIRED');
  assert.equal(extraStep.signInError.code, 'ADDITIONAL_STEP_REQUIRED');

  const noSessionResult = await confirmSignUpAndSignIn(
    { email: 'aarav@fogguard.in', code: '123456', password: 'FogGuard@2026' },
    {
      confirmFn: async () => ({ isSignUpComplete: true, nextStep: { signUpStep: 'DONE' } }),
      signInFn: async () => ({ isSignedIn: false, nextStep: { signInStep: 'CONFIRM_SIGN_IN_WITH_SMS_CODE' }, session: null }),
    }
  );

  assert.equal(noSessionResult.verified, true);
  assert.equal(noSessionResult.autoSignedIn, false);
  assert.equal(noSessionResult.requiresManualSignIn, true);
  assert.equal(noSessionResult.reason, 'ADDITIONAL_STEP_REQUIRED');
});

test('confirmSignUpAndSignIn does not attempt sign-in when verification fails or is incomplete', async () => {
  let signInCalled = false;

  await assert.rejects(
    () =>
      confirmSignUpAndSignIn(
        { email: 'aarav@fogguard.in', code: '000000', password: 'FogGuard@2026' },
        {
          confirmFn: async () => {
            throw new AuthServiceError(
              'This verification code has expired. Request a new code and try again.',
              'EXPIRED_CODE'
            );
          },
          signInFn: async () => {
            signInCalled = true;
            return null;
          },
        }
      ),
    (err) => err instanceof AuthServiceError && err.code === 'EXPIRED_CODE'
  );
  assert.equal(signInCalled, false);

  const incomplete = await confirmSignUpAndSignIn(
    { email: 'aarav@fogguard.in', code: '123456', password: 'FogGuard@2026' },
    {
      confirmFn: async () => ({ isSignUpComplete: false, nextStep: { signUpStep: 'CONFIRM_SIGN_UP' } }),
      signInFn: async () => {
        signInCalled = true;
        return null;
      },
    }
  );

  assert.equal(incomplete.verified, false);
  assert.equal(incomplete.autoSignedIn, false);
  assert.equal(incomplete.reason, 'CONFIRMATION_INCOMPLETE');
  assert.equal(signInCalled, false);
});
