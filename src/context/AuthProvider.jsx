import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Hub } from 'aws-amplify/utils';
import { AuthContext } from './authState';
import {
  confirmPasswordReset,
  confirmSignUpAndSignIn,
  getCurrentCognitoSession,
  isCognitoConfigured,
  requestPasswordReset,
  resendVerificationCode,
  signInWithCognito,
  signOutFromCognito,
  signUpWithCognito,
} from '../services/authService';

/**
 * Manages application authentication state backed strictly by Amazon Cognito
 * via AWS Amplify Auth (never a hardcoded boolean or fake localStorage flag).
 */
export default function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const isMountedRef = useRef(true);
  const cognitoConfigured = useMemo(() => isCognitoConfigured(), []);

  useEffect(() => {
    isMountedRef.current = true;
    let cancelled = false;

    async function restoreSession() {
      try {
        const activeSession = await getCurrentCognitoSession();
        if (!cancelled && isMountedRef.current) {
          setSession(activeSession || null);
        }
      } catch {
        if (!cancelled && isMountedRef.current) {
          setSession(null);
        }
      } finally {
        if (!cancelled && isMountedRef.current) {
          setIsInitializing(false);
        }
      }
    }

    restoreSession();

    const stopHubListener = Hub.listen('auth', ({ payload }) => {
      if (!isMountedRef.current) {
        return;
      }
      if (
        payload?.event === 'signedOut' ||
        payload?.event === 'tokenRefresh_failure'
      ) {
        setSession(null);
      }
    });

    return () => {
      cancelled = true;
      isMountedRef.current = false;
      stopHubListener();
    };
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const activeSession = await getCurrentCognitoSession();
      if (isMountedRef.current) {
        setSession(activeSession || null);
      }
      return activeSession || null;
    } catch {
      if (isMountedRef.current) {
        setSession(null);
      }
      return null;
    }
  }, []);

  const signIn = useCallback(async (credentials) => {
    const result = await signInWithCognito(credentials);
    if (result?.session && isMountedRef.current) {
      setSession(result.session);
    }
    return result;
  }, []);

  const signUp = useCallback(async (details) => {
    const result = await signUpWithCognito(details);
    if (result?.session && isMountedRef.current) {
      setSession(result.session);
    }
    return result;
  }, []);

  const confirmSignUp = useCallback(async ({ email, code, password }) => {
    const result = await confirmSignUpAndSignIn({ email, code, password });
    if (result?.session && isMountedRef.current) {
      setSession(result.session);
    }
    return result;
  }, []);

  const resendSignUpCode = useCallback(async ({ email }) => {
    return resendVerificationCode({ email });
  }, []);

  const resetPassword = useCallback(async ({ email }) => {
    return requestPasswordReset({ email });
  }, []);

  const confirmResetPassword = useCallback(
    async ({ email, code, newPassword }) => {
      return confirmPasswordReset({ email, code, newPassword });
    },
    []
  );

  const signOut = useCallback(async () => {
    try {
      await signOutFromCognito();
    } finally {
      if (isMountedRef.current) {
        setSession(null);
      }
    }
  }, []);

  const value = useMemo(
    () => ({
      session,
      user: session?.user ?? null,
      isAuthenticated: Boolean(session),
      isInitializing,
      isCognitoConfigured: cognitoConfigured,
      refreshSession,
      signIn,
      signUp,
      confirmSignUp,
      resendSignUpCode,
      resetPassword,
      confirmResetPassword,
      signOut,
    }),
    [
      session,
      isInitializing,
      cognitoConfigured,
      refreshSession,
      signIn,
      signUp,
      confirmSignUp,
      resendSignUpCode,
      resetPassword,
      confirmResetPassword,
      signOut,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
