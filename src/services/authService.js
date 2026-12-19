/*
  FogGuard Authentication Service (Amazon Cognito via AWS Amplify Auth)
  - Configures AWS Amplify Auth using Vite environment variables:
      VITE_COGNITO_REGION
      VITE_COGNITO_USER_POOL_ID
      VITE_COGNITO_USER_POOL_CLIENT_ID
  - Implements real Cognito operations using `aws-amplify/auth`.
  - Never puts AWS access keys or secret keys in frontend code.
  - Never simulates, fakes, or hardcodes successful authentication responses.
*/

import { Amplify } from 'aws-amplify';
import {
  confirmResetPassword,
  confirmSignUp,
  fetchAuthSession,
  getCurrentUser,
  resendSignUpCode,
  resetPassword,
  signIn,
  signOut,
  signUp,
} from 'aws-amplify/auth';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const VERIFICATION_CODE_PATTERN = /^\d{6}$/;

let configuredKey = null;

export const PASSWORD_RULES = [
  {
    id: 'length',
    label: 'At least 8 characters',
    test: (value) => value.length >= 8,
  },
  {
    id: 'uppercase',
    label: 'One uppercase letter (A-Z)',
    test: (value) => /[A-Z]/.test(value),
  },
  {
    id: 'lowercase',
    label: 'One lowercase letter (a-z)',
    test: (value) => /[a-z]/.test(value),
  },
  {
    id: 'number',
    label: 'One number (0-9)',
    test: (value) => /\d/.test(value),
  },
  {
    id: 'symbol',
    label: 'One special character (!@#$...)',
    test: (value) => /[^A-Za-z0-9]/.test(value),
  },
];

export class AuthServiceError extends Error {
  constructor(message, code = 'AUTH_ERROR') {
    super(message);
    this.name = 'AuthServiceError';
    this.code = code;
  }
}

export function getCognitoConfig() {
  const env = import.meta.env ?? {};
  const override = globalThis.__FOGGUARD_COGNITO_CONFIG__ ?? {};

  const region = String(override.region ?? env.VITE_COGNITO_REGION ?? '').trim();
  const userPoolId = String(
    override.userPoolId ?? env.VITE_COGNITO_USER_POOL_ID ?? ''
  ).trim();
  const userPoolClientId = String(
    override.userPoolClientId ?? env.VITE_COGNITO_USER_POOL_CLIENT_ID ?? ''
  ).trim();

  return {
    region,
    userPoolId,
    userPoolClientId,
  };
}

export function isCognitoConfigured() {
  const { region, userPoolId, userPoolClientId } = getCognitoConfig();
  return Boolean(region && userPoolId && userPoolClientId);
}

export function evaluatePasswordRequirements(password = '') {
  const value = String(password);
  return PASSWORD_RULES.map((rule) => ({
    id: rule.id,
    label: rule.label,
    met: rule.test(value),
  }));
}

function validateEmailAddress(email) {
  const trimmed = String(email ?? '').trim();
  if (!trimmed) {
    return 'Email address is required.';
  }
  if (!EMAIL_PATTERN.test(trimmed)) {
    return 'Enter a valid email address (for example, driver@example.com).';
  }
  return '';
}

export function validateSignInForm({ email, password }) {
  const errors = {};

  const emailError = validateEmailAddress(email);
  if (emailError) {
    errors.email = emailError;
  }

  if (!String(password ?? '').trim()) {
    errors.password = 'Password is required.';
  }

  return errors;
}

export function validateSignUpForm({ name, email, password, confirmPassword }) {
  const errors = {};
  const trimmedName = String(name ?? '').trim();
  const rawPassword = String(password ?? '');
  const rawConfirm = String(confirmPassword ?? '');

  if (!trimmedName) {
    errors.name = 'Full name is required.';
  } else if (trimmedName.length < 2) {
    errors.name = 'Full name must be at least 2 characters.';
  } else if (trimmedName.length > 80) {
    errors.name = 'Full name must be 80 characters or fewer.';
  }

  const emailError = validateEmailAddress(email);
  if (emailError) {
    errors.email = emailError;
  }

  if (!rawPassword) {
    errors.password = 'Create a password to continue.';
  } else {
    const failedRules = evaluatePasswordRequirements(rawPassword).filter(
      (rule) => !rule.met
    );
    if (failedRules.length > 0) {
      errors.password =
        'Password must meet all Amazon Cognito security requirements below.';
    }
  }

  if (!rawConfirm) {
    errors.confirmPassword = 'Confirm your password.';
  } else if (rawPassword && rawConfirm !== rawPassword) {
    errors.confirmPassword = 'Passwords do not match.';
  }

  return errors;
}

export function validateForgotPasswordForm({ email }) {
  const errors = {};
  const emailError = validateEmailAddress(email);
  if (emailError) {
    errors.email = emailError;
  }
  return errors;
}

export function validateVerificationCode(code) {
  const trimmed = String(code ?? '').trim();
  if (!trimmed) {
    return 'Verification code is required.';
  }
  if (!VERIFICATION_CODE_PATTERN.test(trimmed)) {
    return 'Enter the 6-digit verification code sent to your email.';
  }
  return '';
}

export function validateConfirmSignUpForm({ email, code }) {
  const errors = {};

  const emailError = validateEmailAddress(email);
  if (emailError) {
    errors.email = emailError;
  }

  const codeError = validateVerificationCode(code);
  if (codeError) {
    errors.code = codeError;
  }

  return errors;
}

export function validateConfirmResetPasswordForm({
  email,
  code,
  newPassword,
  confirmPassword,
}) {
  const errors = {};
  const rawPassword = String(newPassword ?? '');
  const rawConfirm = String(confirmPassword ?? '');

  const emailError = validateEmailAddress(email);
  if (emailError) {
    errors.email = emailError;
  }

  const codeError = validateVerificationCode(code);
  if (codeError) {
    errors.code = codeError;
  }

  if (!rawPassword) {
    errors.newPassword = 'Create a new password to continue.';
  } else {
    const failedRules = evaluatePasswordRequirements(rawPassword).filter(
      (rule) => !rule.met
    );
    if (failedRules.length > 0) {
      errors.newPassword =
        'Password must meet all Amazon Cognito security requirements below.';
    }
  }

  if (!rawConfirm) {
    errors.confirmPassword = 'Confirm your new password.';
  } else if (rawPassword && rawConfirm !== rawPassword) {
    errors.confirmPassword = 'Passwords do not match.';
  }

  return errors;
}

function createNotConfiguredError(actionLabel) {
  return new AuthServiceError(
    `Amazon Cognito is not configured yet, so ${actionLabel} cannot be completed. Set VITE_COGNITO_REGION, VITE_COGNITO_USER_POOL_ID, and VITE_COGNITO_USER_POOL_CLIENT_ID in your environment to connect your User Pool.`,
    'COGNITO_NOT_CONFIGURED'
  );
}

/**
 * Configures AWS Amplify Auth using the existing Amazon Cognito User Pool
 * and App Client environment variables. Never includes AWS secrets.
 */
export function configureCognito() {
  const { region, userPoolId, userPoolClientId } = getCognitoConfig();
  if (!region || !userPoolId || !userPoolClientId) {
    configuredKey = null;
    return false;
  }

  if (!userPoolId.startsWith(`${region}_`)) {
    throw new AuthServiceError(
      `Cognito configuration mismatch: VITE_COGNITO_USER_POOL_ID (${userPoolId}) does not match VITE_COGNITO_REGION (${region}).`,
      'COGNITO_CONFIG_MISMATCH'
    );
  }

  const nextKey = `${region}|${userPoolId}|${userPoolClientId}`;
  if (configuredKey === nextKey) {
    return true;
  }

  Amplify.configure({
    Auth: {
      Cognito: {
        userPoolId,
        userPoolClientId,
        signUpVerificationMethod: 'code',
        loginWith: {
          email: true,
        },
      },
    },
  });

  configuredKey = nextKey;
  return true;
}

function ensureCognitoReady(actionLabel) {
  if (!isCognitoConfigured()) {
    throw createNotConfiguredError(actionLabel);
  }
  configureCognito();
}

function normalizeEmail(email) {
  return String(email ?? '').trim().toLowerCase();
}

/**
 * Translates AWS Amplify / Cognito exceptions into user-friendly AuthServiceError
 * instances without leaking internal details.
 */
export function mapCognitoError(
  error,
  fallbackMessage = 'Authentication failed. Please try again.',
  { context = 'auth' } = {}
) {
  if (error instanceof AuthServiceError) {
    return error;
  }

  const name = String(error?.name ?? '').trim();
  const message = String(error?.message ?? '').trim();

  if (
    name === 'NetworkError' ||
    name === 'TypeError' ||
    /network error|failed to fetch|load failed|err_internet|offline|timeout/i.test(
      message
    )
  ) {
    return new AuthServiceError(
      'Unable to reach Amazon Cognito. Check your internet connection and try again.',
      'NETWORK_ERROR'
    );
  }

  switch (name) {
    case 'NotAuthorizedException':
      if (/secret[_\s-]*hash|configured with secret/i.test(message)) {
        return new AuthServiceError(
          'This Amazon Cognito App Client has a client secret enabled, which cannot be used in browser apps. Use a public Cognito App Client (without a client secret) and update VITE_COGNITO_USER_POOL_CLIENT_ID.',
          'CLIENT_SECRET_NOT_SUPPORTED'
        );
      }
      if (/disabled/i.test(message)) {
        return new AuthServiceError(
          'This account has been disabled. Please contact support.',
          'USER_DISABLED'
        );
      }
      if (/signup is not permitted|not permitted/i.test(message)) {
        return new AuthServiceError(
          'New account registration is currently disabled for this Amazon Cognito User Pool.',
          'SIGNUP_NOT_ALLOWED'
        );
      }
      if (/password attempts exceeded|attempts exceeded/i.test(message)) {
        return new AuthServiceError(
          'Too many failed attempts. Please wait a moment and try again.',
          'RATE_LIMITED'
        );
      }
      if (context === 'signin') {
        return new AuthServiceError(
          'Incorrect email or password. Please check your credentials and try again.',
          'INVALID_CREDENTIALS'
        );
      }
      return new AuthServiceError(
        message || fallbackMessage,
        'NOT_AUTHORIZED'
      );

    case 'UserNotFoundException':
      if (context === 'signin') {
        return new AuthServiceError(
          'Incorrect email or password. Please check your credentials and try again.',
          'USER_NOT_FOUND'
        );
      }
      if (
        context === 'reset' ||
        context === 'confirmReset' ||
        context === 'confirmSignUp' ||
        context === 'resendCode'
      ) {
        return new AuthServiceError(
          'No account was found for that email address.',
          'USER_NOT_FOUND'
        );
      }
      return new AuthServiceError(
        message || fallbackMessage,
        'USER_NOT_FOUND'
      );

    case 'UserNotConfirmedException':
      return new AuthServiceError(
        'Your email address is not verified yet. Enter the verification code sent to your email to continue.',
        'EMAIL_NOT_VERIFIED'
      );

    case 'UsernameExistsException':
      return new AuthServiceError(
        'An account with this email address already exists. Sign in instead or reset your password.',
        'USER_ALREADY_EXISTS'
      );

    case 'ExpiredCodeException':
      return new AuthServiceError(
        'This verification code has expired. Request a new code and try again.',
        'EXPIRED_CODE'
      );

    case 'CodeMismatchException':
      return new AuthServiceError(
        'The verification code you entered is incorrect. Please check your email and try again.',
        'INVALID_CODE'
      );

    case 'InvalidPasswordException':
      return new AuthServiceError(
        'Password does not meet the Amazon Cognito security requirements.',
        'INVALID_PASSWORD'
      );

    case 'InvalidParameterException':
      return new AuthServiceError(
        message || 'One or more submitted fields are invalid. Please check and try again.',
        'INVALID_PARAMETER'
      );

    case 'LimitExceededException':
    case 'TooManyRequestsException':
    case 'TooManyFailedAttemptsException':
      return new AuthServiceError(
        'Too many attempts. Please wait a moment before trying again.',
        'RATE_LIMITED'
      );

    case 'PasswordResetRequiredException':
      return new AuthServiceError(
        'A password reset is required for this account before signing in.',
        'PASSWORD_RESET_REQUIRED'
      );

    case 'UserAlreadyAuthenticatedException':
      return new AuthServiceError(
        'A session is already active. Refresh the page or sign out first.',
        'ALREADY_AUTHENTICATED'
      );

    default:
      return new AuthServiceError(message || fallbackMessage, name || 'AUTH_ERROR');
  }
}

async function buildSessionFromCognito() {
  const [currentUser, authSession] = await Promise.all([
    getCurrentUser(),
    fetchAuthSession(),
  ]);

  const accessToken = authSession?.tokens?.accessToken;
  const idToken = authSession?.tokens?.idToken;
  if (!accessToken) {
    return null;
  }

  const idPayload = idToken?.payload ?? {};
  const accessPayload = accessToken?.payload ?? {};

  const user = {
    userId: currentUser?.userId || idPayload.sub || accessPayload.sub || '',
    username: currentUser?.username || '',
    email: idPayload.email || currentUser?.signInDetails?.loginId || '',
    name: idPayload.name || '',
    emailVerified: Boolean(idPayload.email_verified),
  };

  return {
    user,
    tokens: {
      idToken: idToken ? idToken.toString() : '',
      accessToken: accessToken.toString(),
    },
    userSub: authSession.userSub || user.userId,
  };
}

/**
 * Restores the active Amazon Cognito session on app load / browser refresh
 * using `getCurrentUser()` and `fetchAuthSession()` from `aws-amplify/auth`.
 *
 * Returns `null` when no valid Cognito session exists — never returns a
 * hardcoded or fake authenticated session.
 */
export async function getCurrentCognitoSession() {
  if (!isCognitoConfigured()) {
    return null;
  }

  try {
    configureCognito();
    return await buildSessionFromCognito();
  } catch {
    return null;
  }
}

/**
 * Signs out the current user from Amazon Cognito using `signOut()` from
 * `aws-amplify/auth`. Always clears local Amplify auth tokens.
 */
export async function signOutFromCognito() {
  if (!isCognitoConfigured()) {
    return;
  }

  try {
    configureCognito();
    await signOut();
  } catch (error) {
    if (error instanceof AuthServiceError && error.code === 'COGNITO_CONFIG_MISMATCH') {
      return;
    }
    throw mapCognitoError(error, 'Unable to sign out cleanly.');
  }
}

/**
 * Authenticates an existing user against Amazon Cognito using `signIn()`.
 * Establishes and returns a genuine Cognito session only when `isSignedIn`
 * is true and valid tokens are fetched.
 */
export async function signInWithCognito({ email, password }) {
  const validationErrors = validateSignInForm({ email, password });
  if (Object.keys(validationErrors).length > 0) {
    throw new AuthServiceError(
      'Please fix the highlighted sign-in fields and try again.',
      'VALIDATION_ERROR'
    );
  }

  ensureCognitoReady('sign in');
  const username = normalizeEmail(email);

  try {
    const result = await signIn({ username, password });

    if (result?.nextStep?.signInStep === 'CONFIRM_SIGN_UP') {
      throw new AuthServiceError(
        'Your email address is not verified yet. Enter the verification code sent to your email to continue.',
        'EMAIL_NOT_VERIFIED'
      );
    }

    if (result?.nextStep?.signInStep === 'RESET_PASSWORD') {
      throw new AuthServiceError(
        'A password reset is required for this account before signing in.',
        'PASSWORD_RESET_REQUIRED'
      );
    }

    if (!result?.isSignedIn) {
      throw new AuthServiceError(
        'Additional verification is required to complete sign in.',
        'ADDITIONAL_STEP_REQUIRED'
      );
    }

    const session = await buildSessionFromCognito();
    if (!session) {
      throw new AuthServiceError(
        'Sign in succeeded, but a valid Cognito session could not be established. Please try again.',
        'SESSION_ERROR'
      );
    }

    return {
      isSignedIn: true,
      nextStep: result.nextStep,
      session,
    };
  } catch (error) {
    throw mapCognitoError(
      error,
      'Unable to sign in right now. Please try again.',
      { context: 'signin' }
    );
  }
}

/**
 * Registers a new user in Amazon Cognito using `signUp()`.
 * Returns `requiresConfirmation: true` when Cognito sends an email
 * verification code and does not fabricate an authenticated session.
 */
export async function signUpWithCognito({ name, email, password }) {
  const validationErrors = validateSignUpForm({
    name,
    email,
    password,
    confirmPassword: password,
  });
  if (Object.keys(validationErrors).length > 0) {
    throw new AuthServiceError(
      'Please fix the highlighted registration fields and try again.',
      'VALIDATION_ERROR'
    );
  }

  ensureCognitoReady('account creation');
  const normalizedEmail = normalizeEmail(email);
  const trimmedName = String(name ?? '').trim();

  try {
    const result = await signUp({
      username: normalizedEmail,
      password,
      options: {
        userAttributes: {
          email: normalizedEmail,
          name: trimmedName,
        },
      },
    });

    const requiresConfirmation =
      !result?.isSignUpComplete ||
      result?.nextStep?.signUpStep === 'CONFIRM_SIGN_UP';

    return {
      isSignUpComplete: Boolean(result?.isSignUpComplete),
      requiresConfirmation,
      userId: result?.userId || null,
      email: normalizedEmail,
      nextStep: result?.nextStep ?? null,
      codeDeliveryDetails: result?.nextStep?.codeDeliveryDetails ?? null,
      session: null,
    };
  } catch (error) {
    throw mapCognitoError(
      error,
      'Unable to create your account right now. Please try again.',
      { context: 'signup' }
    );
  }
}

/**
 * Confirms a newly registered user's email address with the verification code
 * sent by Amazon Cognito using `confirmSignUp()`.
 */
export async function confirmSignUpWithCognito({ email, code }) {
  const validationErrors = validateConfirmSignUpForm({ email, code });
  if (Object.keys(validationErrors).length > 0) {
    throw new AuthServiceError(
      'Enter a valid email address and 6-digit verification code.',
      'VALIDATION_ERROR'
    );
  }

  ensureCognitoReady('email verification');

  try {
    const result = await confirmSignUp({
      username: normalizeEmail(email),
      confirmationCode: String(code).trim(),
    });

    return {
      isSignUpComplete: Boolean(result?.isSignUpComplete),
      nextStep: result?.nextStep ?? null,
    };
  } catch (error) {
    throw mapCognitoError(
      error,
      'Unable to verify your email right now. Please try again.',
      { context: 'confirmSignUp' }
    );
  }
}

/**
 * Confirms a user's email verification code and, when an in-memory password is
 * available, automatically attempts to sign the user in against Cognito.
 * Never persists the password and never fabricates an authenticated session.
 *
 * If verification fails, throws the mapped verification error so the caller
 * can remain on the verification form. If verification succeeds but automatic
 * sign-in fails or requires another step, returns `{ verified: true,
 * autoSignedIn: false, requiresManualSignIn: true, reason, signInError }`.
 */
export async function confirmSignUpAndSignIn(
  { email, code, password },
  {
    confirmFn = confirmSignUpWithCognito,
    signInFn = signInWithCognito,
  } = {}
) {
  const normalizedEmail = normalizeEmail(email);
  const confirmation = await confirmFn({ email: normalizedEmail, code });

  if (!confirmation?.isSignUpComplete) {
    return {
      verified: false,
      autoSignedIn: false,
      requiresManualSignIn: false,
      reason: 'CONFIRMATION_INCOMPLETE',
      session: null,
      nextStep: confirmation?.nextStep ?? null,
      signInError: null,
    };
  }

  if (!String(password ?? '').trim()) {
    return {
      verified: true,
      autoSignedIn: false,
      requiresManualSignIn: true,
      reason: 'MISSING_PASSWORD',
      session: null,
      nextStep: confirmation?.nextStep ?? null,
      signInError: null,
    };
  }

  try {
    const signInResult = await signInFn({
      email: normalizedEmail,
      password,
    });

    if (signInResult?.session) {
      return {
        verified: true,
        autoSignedIn: true,
        requiresManualSignIn: false,
        reason: null,
        session: signInResult.session,
        nextStep: signInResult.nextStep ?? null,
        signInError: null,
      };
    }

    return {
      verified: true,
      autoSignedIn: false,
      requiresManualSignIn: true,
      reason: 'ADDITIONAL_STEP_REQUIRED',
      session: null,
      nextStep: signInResult?.nextStep ?? null,
      signInError: new AuthServiceError(
        'Your email is verified, but additional verification is required to finish signing in. Please sign in to continue.',
        'ADDITIONAL_STEP_REQUIRED'
      ),
    };
  } catch (error) {
    const mapped = mapCognitoError(
      error,
      'Your email is verified, but we could not sign you in automatically. Please sign in to continue.',
      { context: 'signin' }
    );

    const reason =
      mapped.code === 'ADDITIONAL_STEP_REQUIRED' ||
      mapped.code === 'PASSWORD_RESET_REQUIRED'
        ? mapped.code
        : 'AUTO_SIGN_IN_FAILED';

    return {
      verified: true,
      autoSignedIn: false,
      requiresManualSignIn: true,
      reason,
      session: null,
      nextStep: confirmation?.nextStep ?? null,
      signInError: mapped,
    };
  }
}

/**
 * Resends the email verification code for an unconfirmed Amazon Cognito user.
 */
export async function resendVerificationCode({ email }) {
  const validationErrors = validateForgotPasswordForm({ email });
  if (Object.keys(validationErrors).length > 0) {
    throw new AuthServiceError(
      'Enter a valid email address to resend the verification code.',
      'VALIDATION_ERROR'
    );
  }

  ensureCognitoReady('resending verification code');

  try {
    const result = await resendSignUpCode({
      username: normalizeEmail(email),
    });

    return {
      destination: result?.destination || '',
      deliveryMedium: result?.deliveryMedium || '',
      attributeName: result?.attributeName || '',
    };
  } catch (error) {
    throw mapCognitoError(
      error,
      'Unable to resend the verification code right now. Please try again.',
      { context: 'resendCode' }
    );
  }
}

/**
 * Starts the Amazon Cognito forgot-password flow using `resetPassword()`.
 */
export async function requestPasswordReset({ email }) {
  const validationErrors = validateForgotPasswordForm({ email });
  if (Object.keys(validationErrors).length > 0) {
    throw new AuthServiceError(
      'Enter a valid email address to request a password reset.',
      'VALIDATION_ERROR'
    );
  }

  ensureCognitoReady('password reset');

  try {
    const result = await resetPassword({
      username: normalizeEmail(email),
    });

    return {
      nextStep: result?.nextStep ?? null,
      codeDeliveryDetails: result?.nextStep?.codeDeliveryDetails ?? null,
    };
  } catch (error) {
    throw mapCognitoError(
      error,
      'Unable to start password recovery right now. Please try again.',
      { context: 'reset' }
    );
  }
}

/**
 * Completes the Amazon Cognito forgot-password flow using `confirmResetPassword()`.
 */
export async function confirmPasswordReset({ email, code, newPassword }) {
  const validationErrors = validateConfirmResetPasswordForm({
    email,
    code,
    newPassword,
    confirmPassword: newPassword,
  });
  if (Object.keys(validationErrors).length > 0) {
    throw new AuthServiceError(
      'Please check the verification code and new password requirements.',
      'VALIDATION_ERROR'
    );
  }

  ensureCognitoReady('password reset');

  try {
    await confirmResetPassword({
      username: normalizeEmail(email),
      confirmationCode: String(code).trim(),
      newPassword,
    });

    return {
      success: true,
    };
  } catch (error) {
    throw mapCognitoError(
      error,
      'Unable to reset your password right now. Please try again.',
      { context: 'confirmReset' }
    );
  }
}
