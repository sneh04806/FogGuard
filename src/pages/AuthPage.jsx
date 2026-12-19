import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  BellIcon,
  CheckCircleIcon,
  CloudFogIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  MailIcon,
  RouteIcon,
  ShieldIcon,
  UserIcon,
} from '../components/Icons';
import { useAuth } from '../context/authState';
import {
  evaluatePasswordRequirements,
  validateConfirmResetPasswordForm,
  validateConfirmSignUpForm,
  validateForgotPasswordForm,
  validateSignInForm,
  validateSignUpForm,
} from '../services/authService';
import './AuthPage.css';

const AUTH_MODES = {
  SIGN_IN: 'signin',
  SIGN_UP: 'signup',
};

const INITIAL_SIGN_IN = {
  email: '',
  password: '',
};

const INITIAL_SIGN_UP = {
  name: '',
  email: '',
  password: '',
  confirmPassword: '',
};

function AuthFieldError({ id, message }) {
  if (!message) {
    return null;
  }

  return (
    <p id={id} className="auth-field-error" role="alert">
      {message}
    </p>
  );
}

function PasswordToggleButton({ visible, onToggle, label }) {
  return (
    <button
      type="button"
      className="auth-password-toggle"
      onClick={onToggle}
      aria-label={visible ? `Hide ${label}` : `Show ${label}`}
      aria-pressed={visible}
    >
      {visible ? <EyeOffIcon size={17} /> : <EyeIcon size={17} />}
    </button>
  );
}

export default function AuthPage() {
  const navigate = useNavigate();
  const {
    isCognitoConfigured: cognitoConfigured,
    signIn,
    signUp,
    confirmSignUp,
    resendSignUpCode,
    resetPassword,
    confirmResetPassword,
  } = useAuth();

  const [mode, setMode] = useState(AUTH_MODES.SIGN_IN);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [showVerification, setShowVerification] = useState(false);

  const [signInData, setSignInData] = useState(INITIAL_SIGN_IN);
  const [signUpData, setSignUpData] = useState(INITIAL_SIGN_UP);
  const [verificationEmail, setVerificationEmail] = useState('');
  const [verificationDestination, setVerificationDestination] = useState('');
  const [verificationCode, setVerificationCode] = useState('');

  const [resetEmail, setResetEmail] = useState('');
  const [resetCodeSent, setResetCodeSent] = useState(false);
  const [resetDestination, setResetDestination] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');

  const [showSignInPassword, setShowSignInPassword] = useState(false);
  const [showSignUpPassword, setShowSignUpPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [showResetConfirmPassword, setShowResetConfirmPassword] = useState(false);

  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [unverifiedEmail, setUnverifiedEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResendingCode, setIsResendingCode] = useState(false);

  // Kept strictly in memory (never localStorage/sessionStorage) for automatic
  // sign-in right after Cognito email verification completes.
  const pendingSignUpCredentialsRef = useRef(null);
  const isVerifyingRef = useRef(false);

  const clearPendingCredentials = () => {
    pendingSignUpCredentialsRef.current = null;
  };

  useEffect(() => {
    return () => {
      pendingSignUpCredentialsRef.current = null;
      isVerifyingRef.current = false;
    };
  }, []);

  const passwordChecks = evaluatePasswordRequirements(signUpData.password);
  const resetPasswordChecks = evaluatePasswordRequirements(resetNewPassword);

  const clearFeedback = () => {
    setFieldErrors({});
    setFormError('');
    setFormSuccess('');
    setUnverifiedEmail('');
  };

  const switchMode = (nextMode) => {
    if (isSubmitting || isResendingCode) {
      return;
    }
    setMode(nextMode);
    setShowForgotPassword(false);
    setShowVerification(false);
    setResetCodeSent(false);
    clearPendingCredentials();
    clearFeedback();
  };

  const openVerificationForEmail = (
    email,
    destination = '',
    { password = '' } = {}
  ) => {
    const normalizedEmail = String(email ?? '').trim().toLowerCase();
    if (normalizedEmail && String(password ?? '').trim()) {
      pendingSignUpCredentialsRef.current = {
        email: normalizedEmail,
        password,
      };
    } else {
      clearPendingCredentials();
    }

    setMode(AUTH_MODES.SIGN_UP);
    setShowForgotPassword(false);
    setShowVerification(true);
    setVerificationEmail(normalizedEmail);
    setVerificationDestination(destination);
    setVerificationCode('');
    setFieldErrors({});
    setFormError('');
    setUnverifiedEmail('');
  };

  const closeVerification = () => {
    if (isSubmitting || isResendingCode) {
      return;
    }
    setShowVerification(false);
    setVerificationCode('');
    clearPendingCredentials();
    clearFeedback();
  };

  const openForgotPassword = () => {
    if (isSubmitting || isResendingCode) {
      return;
    }
    setResetEmail(signInData.email);
    setResetCodeSent(false);
    setResetDestination('');
    setResetCode('');
    setResetNewPassword('');
    setResetConfirmPassword('');
    setShowForgotPassword(true);
    setShowVerification(false);
    clearPendingCredentials();
    clearFeedback();
  };

  const closeForgotPassword = () => {
    if (isSubmitting || isResendingCode) {
      return;
    }
    setShowForgotPassword(false);
    setResetCodeSent(false);
    setResetCode('');
    setResetNewPassword('');
    setResetConfirmPassword('');
    clearFeedback();
  };

  const handleSignInChange = (field, value) => {
    const nextData = { ...signInData, [field]: value };
    setSignInData(nextData);
    setFormError('');
    setFormSuccess('');
    setUnverifiedEmail('');

    if (fieldErrors[field]) {
      const nextErrors = validateSignInForm(nextData);
      setFieldErrors((prev) => ({ ...prev, [field]: nextErrors[field] || '' }));
    }
  };

  const handleSignUpChange = (field, value) => {
    const nextData = { ...signUpData, [field]: value };
    setSignUpData(nextData);
    setFormError('');
    setFormSuccess('');

    if (
      fieldErrors[field] ||
      (field === 'password' && fieldErrors.confirmPassword)
    ) {
      const nextErrors = validateSignUpForm(nextData);
      setFieldErrors((prev) => ({
        ...prev,
        [field]: nextErrors[field] || '',
        ...(field === 'password'
          ? { confirmPassword: nextErrors.confirmPassword || '' }
          : {}),
      }));
    }
  };

  const handleVerificationCodeChange = (value) => {
    const digitsOnly = value.replace(/\D/g, '').slice(0, 6);
    setVerificationCode(digitsOnly);
    setFormError('');
    if (fieldErrors.code) {
      const nextErrors = validateConfirmSignUpForm({
        email: verificationEmail,
        code: digitsOnly,
      });
      setFieldErrors((prev) => ({ ...prev, code: nextErrors.code || '' }));
    }
  };

  const handleResetEmailChange = (value) => {
    setResetEmail(value);
    setFormError('');
    setFormSuccess('');
    if (fieldErrors.email) {
      const nextErrors = validateForgotPasswordForm({ email: value });
      setFieldErrors({ email: nextErrors.email || '' });
    }
  };

  const handleResetConfirmChange = (field, value) => {
    const nextCode = field === 'code' ? value.replace(/\D/g, '').slice(0, 6) : resetCode;
    const nextPassword = field === 'newPassword' ? value : resetNewPassword;
    const nextConfirm = field === 'confirmPassword' ? value : resetConfirmPassword;

    if (field === 'code') {
      setResetCode(nextCode);
    } else if (field === 'newPassword') {
      setResetNewPassword(nextPassword);
    } else if (field === 'confirmPassword') {
      setResetConfirmPassword(nextConfirm);
    }

    setFormError('');
    if (
      fieldErrors[field] ||
      (field === 'newPassword' && fieldErrors.confirmPassword)
    ) {
      const nextErrors = validateConfirmResetPasswordForm({
        email: resetEmail,
        code: nextCode,
        newPassword: nextPassword,
        confirmPassword: nextConfirm,
      });
      setFieldErrors((prev) => ({
        ...prev,
        [field]: nextErrors[field] || '',
        ...(field === 'newPassword'
          ? { confirmPassword: nextErrors.confirmPassword || '' }
          : {}),
      }));
    }
  };

  const handleSignInSubmit = async (event) => {
    event.preventDefault();
    setFormError('');
    setFormSuccess('');
    setUnverifiedEmail('');

    const errors = validateSignInForm(signInData);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await signIn(signInData);
      if (result?.session) {
        navigate('/', { replace: true });
      }
    } catch (error) {
      if (error?.code === 'EMAIL_NOT_VERIFIED') {
        setUnverifiedEmail(signInData.email.trim().toLowerCase());
      }
      setFormError(
        error?.message || 'Unable to sign in right now. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignUpSubmit = async (event) => {
    event.preventDefault();
    setFormError('');
    setFormSuccess('');

    const errors = validateSignUpForm(signUpData);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await signUp({
        name: signUpData.name,
        email: signUpData.email,
        password: signUpData.password,
      });
      if (result?.session) {
        navigate('/', { replace: true });
        return;
      }

      if (result?.requiresConfirmation) {
        const targetEmail = result.email || signUpData.email.trim().toLowerCase();
        const destination = result.codeDeliveryDetails?.destination || targetEmail;
        const passwordForAutoSignIn = signUpData.password;
        setSignUpData((prev) => ({
          ...prev,
          email: targetEmail,
          password: '',
          confirmPassword: '',
        }));
        openVerificationForEmail(targetEmail, destination, {
          password: passwordForAutoSignIn,
        });
        setFormSuccess(
          `Account created. We sent a 6-digit verification code to ${destination}.`
        );
        return;
      }

      clearPendingCredentials();
      setMode(AUTH_MODES.SIGN_IN);
      setSignInData({ email: signUpData.email.trim().toLowerCase(), password: '' });
      setSignUpData(INITIAL_SIGN_UP);
      setFormSuccess('Account created successfully. You can now sign in.');
    } catch (error) {
      setFormError(
        error?.message ||
          'Unable to create your account right now. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifySignUpSubmit = async (event) => {
    event.preventDefault();
    if (isVerifyingRef.current || isSubmitting || isResendingCode) {
      return;
    }

    setFormError('');
    setFormSuccess('');

    const errors = validateConfirmSignUpForm({
      email: verificationEmail,
      code: verificationCode,
    });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    const normalizedEmail = verificationEmail.trim().toLowerCase();
    const pendingCredentials = pendingSignUpCredentialsRef.current;
    const passwordForAutoSignIn =
      pendingCredentials && pendingCredentials.email === normalizedEmail
        ? pendingCredentials.password
        : '';

    isVerifyingRef.current = true;
    setIsSubmitting(true);
    try {
      const result = await confirmSignUp({
        email: normalizedEmail,
        code: verificationCode,
        password: passwordForAutoSignIn,
      });

      if (!result?.verified) {
        setFormError(
          'Additional confirmation steps are required to verify your email. Please try again.'
        );
        return;
      }

      // Clear in-memory credentials once verification completes.
      clearPendingCredentials();
      setVerificationCode('');
      setSignUpData(INITIAL_SIGN_UP);
      setFieldErrors({});

      if (result.autoSignedIn && result.session) {
        setShowVerification(false);
        navigate('/', { replace: true });
        return;
      }

      setShowVerification(false);
      setMode(AUTH_MODES.SIGN_IN);
      setSignInData({ email: normalizedEmail, password: '' });

      if (result.reason === 'MISSING_PASSWORD') {
        setFormSuccess(
          'Email verified successfully. Sign in with your password to continue.'
        );
      } else if (result.reason === 'ADDITIONAL_STEP_REQUIRED') {
        setFormSuccess(
          'Email verified successfully. Additional verification is required — please sign in to continue.'
        );
      } else if (result.reason === 'PASSWORD_RESET_REQUIRED') {
        setFormSuccess(
          'Email verified successfully. Please reset your password before signing in.'
        );
      } else {
        setFormSuccess(
          'Email verified successfully, but automatic sign-in could not be completed. Please sign in to continue.'
        );
        if (result.signInError?.message) {
          setFormError(result.signInError.message);
        }
      }
    } catch (error) {
      setFormError(
        error?.message ||
          'Unable to verify your email right now. Please try again.'
      );
    } finally {
      isVerifyingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleResendVerificationCode = async () => {
    if (isSubmitting || isResendingCode || !verificationEmail) {
      return;
    }
    setFormError('');
    setFormSuccess('');
    setIsResendingCode(true);
    try {
      const result = await resendSignUpCode({ email: verificationEmail });
      const destination = result?.destination || verificationEmail;
      setVerificationDestination(destination);
      setFormSuccess(
        `A new 6-digit verification code has been sent to ${destination}.`
      );
    } catch (error) {
      setFormError(
        error?.message ||
          'Unable to resend the verification code right now. Please try again.'
      );
    } finally {
      setIsResendingCode(false);
    }
  };

  const handleForgotPasswordSubmit = async (event) => {
    event.preventDefault();
    setFormError('');
    setFormSuccess('');

    const errors = validateForgotPasswordForm({ email: resetEmail });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await resetPassword({ email: resetEmail });
      const destination =
        result?.codeDeliveryDetails?.destination || resetEmail.trim().toLowerCase();
      setResetDestination(destination);
      setResetCodeSent(true);
      setResetCode('');
      setFieldErrors({});
      setFormSuccess(
        `Password reset code sent to ${destination}. Enter the code and choose a new password.`
      );
    } catch (error) {
      setFormError(
        error?.message ||
          'Unable to start password recovery right now. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmResetPasswordSubmit = async (event) => {
    event.preventDefault();
    setFormError('');
    setFormSuccess('');

    const errors = validateConfirmResetPasswordForm({
      email: resetEmail,
      code: resetCode,
      newPassword: resetNewPassword,
      confirmPassword: resetConfirmPassword,
    });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setIsSubmitting(true);
    try {
      await confirmResetPassword({
        email: resetEmail,
        code: resetCode,
        newPassword: resetNewPassword,
      });
      const emailForSignIn = resetEmail.trim().toLowerCase();
      setShowForgotPassword(false);
      setResetCodeSent(false);
      setResetCode('');
      setResetNewPassword('');
      setResetConfirmPassword('');
      setMode(AUTH_MODES.SIGN_IN);
      setSignInData({ email: emailForSignIn, password: '' });
      setFieldErrors({});
      setFormSuccess(
        'Your password has been reset. Sign in with your new password.'
      );
    } catch (error) {
      setFormError(
        error?.message ||
          'Unable to reset your password right now. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendResetCode = async () => {
    if (isSubmitting || isResendingCode) {
      return;
    }
    setFormError('');
    setFormSuccess('');
    setIsResendingCode(true);
    try {
      const result = await resetPassword({ email: resetEmail });
      const destination =
        result?.codeDeliveryDetails?.destination || resetEmail.trim().toLowerCase();
      setResetDestination(destination);
      setFormSuccess(
        `A new password reset code has been sent to ${destination}.`
      );
    } catch (error) {
      setFormError(
        error?.message ||
          'Unable to resend the reset code right now. Please try again.'
      );
    } finally {
      setIsResendingCode(false);
    }
  };

  return (
    <section className="auth-page-section" aria-labelledby="auth-page-heading">
      <div className="container">
        <div className="auth-shell">
          {/* Atmospheric FogGuard brand panel */}
          <aside className="auth-brand-panel">
            <div className="auth-fog-glow" aria-hidden="true" />

            <div className="auth-brand-content">
              <div className="auth-brand-lockup">
                <span className="brand-icon-box">
                  <CloudFogIcon size={24} />
                </span>
                <span className="auth-brand-wordmark">
                  Fog<span className="brand-accent">Guard</span>
                </span>
              </div>

              <div className="auth-brand-pill">
                <ShieldIcon size={15} />
                <span>Amazon Cognito Protected</span>
              </div>

              <h1 id="auth-page-heading" className="auth-brand-title">
                Your Winter Visibility Companion
              </h1>

              <p className="auth-brand-subtitle">
                Access your FogGuard account to sync monitored Indian cities,
                customize low-visibility thresholds, and plan safer winter
                drives across highways.
              </p>

              <ul className="auth-highlight-list">
                <li className="auth-highlight-item">
                  <span className="auth-highlight-icon">
                    <BellIcon size={19} />
                  </span>
                  <div>
                    <strong className="auth-highlight-title">
                      Personalized Fog Alerts
                    </strong>
                    <p className="auth-highlight-text">
                      Keep severe and warning visibility thresholds in sync
                      across sessions.
                    </p>
                  </div>
                </li>
                <li className="auth-highlight-item">
                  <span className="auth-highlight-icon">
                    <RouteIcon size={19} />
                  </span>
                  <div>
                    <strong className="auth-highlight-title">
                      Highway Route Readiness
                    </strong>
                    <p className="auth-highlight-text">
                      Revisit key winter corridors and checkpoint risk summaries
                      faster.
                    </p>
                  </div>
                </li>
                <li className="auth-highlight-item">
                  <span className="auth-highlight-icon">
                    <ShieldIcon size={19} />
                  </span>
                  <div>
                    <strong className="auth-highlight-title">
                      Secure Cognito Architecture
                    </strong>
                    <p className="auth-highlight-text">
                      Designed for Amazon Cognito User Pools with no hardcoded
                      credentials.
                    </p>
                  </div>
                </li>
              </ul>

              <div className="auth-status-chip">
                <span
                  className={`auth-status-dot ${
                    cognitoConfigured ? 'is-configured' : 'is-pending'
                  }`}
                />
                <span>
                  {cognitoConfigured
                    ? 'Connected to Amazon Cognito User Pool'
                    : 'Awaiting Amazon Cognito User Pool configuration'}
                </span>
              </div>
            </div>
          </aside>

          {/* Form card panel */}
          <div className="auth-form-panel">
            {/* Combined Sign In / Sign Up segmented toggle */}
            <div
              className="auth-tablist"
              role="tablist"
              aria-label="Authentication mode"
            >
              <button
                id="auth-tab-signin"
                type="button"
                role="tab"
                aria-selected={mode === AUTH_MODES.SIGN_IN}
                aria-controls="auth-panel-signin"
                className={`auth-tab-btn ${
                  mode === AUTH_MODES.SIGN_IN ? 'is-active' : ''
                }`}
                onClick={() => switchMode(AUTH_MODES.SIGN_IN)}
                disabled={isSubmitting}
              >
                Sign In
              </button>
              <button
                id="auth-tab-signup"
                type="button"
                role="tab"
                aria-selected={mode === AUTH_MODES.SIGN_UP}
                aria-controls="auth-panel-signup"
                className={`auth-tab-btn ${
                  mode === AUTH_MODES.SIGN_UP ? 'is-active' : ''
                }`}
                onClick={() => switchMode(AUTH_MODES.SIGN_UP)}
                disabled={isSubmitting}
              >
                Sign Up
              </button>
            </div>

            {!cognitoConfigured && (
              <div className="auth-config-notice" role="status">
                <ShieldIcon size={17} />
                <p>
                  <strong>Cognito setup pending:</strong> UI validation is live,
                  and authentication will activate once{' '}
                  <code>VITE_COGNITO_*</code> variables are configured for your
                  User Pool.
                </p>
              </div>
            )}

            {formSuccess && (
              <div className="auth-success-banner" role="status">
                <CheckCircleIcon size={18} />
                <p>{formSuccess}</p>
              </div>
            )}

            {formError && (
              <div className="auth-error-banner" role="alert">
                <AlertTriangleIcon size={18} />
                <div className="auth-error-banner-body">
                  <p>{formError}</p>
                  {unverifiedEmail && (
                    <button
                      type="button"
                      className="auth-banner-action"
                      onClick={() =>
                        openVerificationForEmail(unverifiedEmail, '', {
                          password:
                            signInData.email.trim().toLowerCase() ===
                            unverifiedEmail
                              ? signInData.password
                              : '',
                        })
                      }
                      disabled={isSubmitting || isResendingCode}
                    >
                      Enter verification code
                    </button>
                  )}
                </div>
              </div>
            )}

            {showForgotPassword ? (
              <div
                key="forgot"
                id="auth-panel-forgot"
                className="auth-form-container"
                aria-live="polite"
              >
                <button
                  type="button"
                  className="auth-back-link"
                  onClick={closeForgotPassword}
                  disabled={isSubmitting || isResendingCode}
                >
                  <ArrowLeftIcon size={15} />
                  <span>Back to Sign In</span>
                </button>

                <div className="auth-form-header">
                  <h2 className="auth-form-title">
                    {resetCodeSent ? 'Set a new password' : 'Reset your password'}
                  </h2>
                  <p className="auth-form-subtitle">
                    {resetCodeSent
                      ? `Enter the 6-digit code sent to ${
                          resetDestination || resetEmail
                        } along with your new password.`
                      : 'Enter your registered email address to request a Cognito verification code.'}
                  </p>
                </div>

                {!resetCodeSent ? (
                  <form
                    className="auth-form"
                    onSubmit={handleForgotPasswordSubmit}
                    noValidate
                  >
                    <div className="auth-field">
                      <label htmlFor="reset-email" className="auth-label">
                        Email Address
                      </label>
                      <div
                        className={`auth-input-wrap ${
                          fieldErrors.email ? 'is-invalid' : ''
                        }`}
                      >
                        <span className="auth-input-icon">
                          <MailIcon size={17} />
                        </span>
                        <input
                          id="reset-email"
                          name="email"
                          type="email"
                          autoComplete="email"
                          className="auth-input"
                          placeholder="driver@example.com"
                          value={resetEmail}
                          onChange={(e) => handleResetEmailChange(e.target.value)}
                          aria-invalid={Boolean(fieldErrors.email)}
                          aria-describedby={
                            fieldErrors.email ? 'reset-email-error' : undefined
                          }
                          disabled={isSubmitting}
                        />
                      </div>
                      <AuthFieldError
                        id="reset-email-error"
                        message={fieldErrors.email}
                      />
                    </div>

                    <button
                      type="submit"
                      className="auth-submit-btn"
                      disabled={isSubmitting}
                    >
                      {isSubmitting && (
                        <span className="auth-spinner" aria-hidden="true" />
                      )}
                      <span>
                        {isSubmitting
                          ? 'Requesting reset code...'
                          : 'Send Reset Code'}
                      </span>
                    </button>
                  </form>
                ) : (
                  <form
                    className="auth-form"
                    onSubmit={handleConfirmResetPasswordSubmit}
                    noValidate
                  >
                    <div className="auth-field">
                      <label htmlFor="reset-code" className="auth-label">
                        Verification Code
                      </label>
                      <div
                        className={`auth-input-wrap ${
                          fieldErrors.code ? 'is-invalid' : ''
                        }`}
                      >
                        <span className="auth-input-icon">
                          <ShieldIcon size={17} />
                        </span>
                        <input
                          id="reset-code"
                          name="code"
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={6}
                          className="auth-input auth-code-input"
                          placeholder="123456"
                          value={resetCode}
                          onChange={(e) =>
                            handleResetConfirmChange('code', e.target.value)
                          }
                          aria-invalid={Boolean(fieldErrors.code)}
                          aria-describedby={
                            fieldErrors.code ? 'reset-code-error' : undefined
                          }
                          disabled={isSubmitting || isResendingCode}
                        />
                      </div>
                      <AuthFieldError
                        id="reset-code-error"
                        message={fieldErrors.code}
                      />
                    </div>

                    <div className="auth-field">
                      <label htmlFor="reset-new-password" className="auth-label">
                        New Password
                      </label>
                      <div
                        className={`auth-input-wrap ${
                          fieldErrors.newPassword ? 'is-invalid' : ''
                        }`}
                      >
                        <span className="auth-input-icon">
                          <LockIcon size={17} />
                        </span>
                        <input
                          id="reset-new-password"
                          name="newPassword"
                          type={showResetPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          className="auth-input"
                          placeholder="Create a strong password"
                          value={resetNewPassword}
                          onChange={(e) =>
                            handleResetConfirmChange(
                              'newPassword',
                              e.target.value
                            )
                          }
                          aria-invalid={Boolean(fieldErrors.newPassword)}
                          aria-describedby="reset-password-rules reset-new-password-error"
                          disabled={isSubmitting || isResendingCode}
                        />
                        <PasswordToggleButton
                          visible={showResetPassword}
                          onToggle={() => setShowResetPassword((prev) => !prev)}
                          label="new password"
                        />
                      </div>
                      <AuthFieldError
                        id="reset-new-password-error"
                        message={fieldErrors.newPassword}
                      />

                      <ul
                        id="reset-password-rules"
                        className="auth-password-rules"
                        aria-label="Password requirements"
                      >
                        {resetPasswordChecks.map((rule) => (
                          <li
                            key={rule.id}
                            className={`auth-password-rule ${
                              rule.met ? 'is-met' : ''
                            }`}
                          >
                            <CheckCircleIcon size={13} />
                            <span>{rule.label}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="auth-field">
                      <label
                        htmlFor="reset-confirm-password"
                        className="auth-label"
                      >
                        Confirm New Password
                      </label>
                      <div
                        className={`auth-input-wrap ${
                          fieldErrors.confirmPassword ? 'is-invalid' : ''
                        }`}
                      >
                        <span className="auth-input-icon">
                          <LockIcon size={17} />
                        </span>
                        <input
                          id="reset-confirm-password"
                          name="confirmPassword"
                          type={showResetConfirmPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          className="auth-input"
                          placeholder="Re-enter your new password"
                          value={resetConfirmPassword}
                          onChange={(e) =>
                            handleResetConfirmChange(
                              'confirmPassword',
                              e.target.value
                            )
                          }
                          aria-invalid={Boolean(fieldErrors.confirmPassword)}
                          aria-describedby={
                            fieldErrors.confirmPassword
                              ? 'reset-confirm-password-error'
                              : undefined
                          }
                          disabled={isSubmitting || isResendingCode}
                        />
                        <PasswordToggleButton
                          visible={showResetConfirmPassword}
                          onToggle={() =>
                            setShowResetConfirmPassword((prev) => !prev)
                          }
                          label="confirm new password"
                        />
                      </div>
                      <AuthFieldError
                        id="reset-confirm-password-error"
                        message={fieldErrors.confirmPassword}
                      />
                    </div>

                    <div className="auth-verification-meta">
                      <span>Didn&apos;t receive a code?</span>
                      <button
                        type="button"
                        className="auth-inline-link"
                        onClick={handleResendResetCode}
                        disabled={isSubmitting || isResendingCode}
                      >
                        {isResendingCode ? 'Sending...' : 'Resend code'}
                      </button>
                    </div>

                    <button
                      type="submit"
                      className="auth-submit-btn"
                      disabled={isSubmitting || isResendingCode}
                    >
                      {isSubmitting && (
                        <span className="auth-spinner" aria-hidden="true" />
                      )}
                      <span>
                        {isSubmitting ? 'Resetting password...' : 'Reset Password'}
                      </span>
                    </button>
                  </form>
                )}
              </div>
            ) : showVerification ? (
              <div
                key="verify"
                id="auth-panel-verify"
                className="auth-form-container"
                aria-live="polite"
              >
                <button
                  type="button"
                  className="auth-back-link"
                  onClick={closeVerification}
                  disabled={isSubmitting || isResendingCode}
                >
                  <ArrowLeftIcon size={15} />
                  <span>Back to Sign Up</span>
                </button>

                <div className="auth-form-header">
                  <h2 className="auth-form-title">Verify your email</h2>
                  <p className="auth-form-subtitle">
                    Enter the 6-digit verification code sent to{' '}
                    <strong>{verificationDestination || verificationEmail}</strong>.
                  </p>
                </div>

                <form
                  className="auth-form"
                  onSubmit={handleVerifySignUpSubmit}
                  noValidate
                >
                  <div className="auth-field">
                    <label htmlFor="verify-email" className="auth-label">
                      Email Address
                    </label>
                    <div
                      className={`auth-input-wrap ${
                        fieldErrors.email ? 'is-invalid' : ''
                      }`}
                    >
                      <span className="auth-input-icon">
                        <MailIcon size={17} />
                      </span>
                      <input
                        id="verify-email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        className="auth-input"
                        value={verificationEmail}
                        onChange={(e) => {
                          setVerificationEmail(e.target.value);
                          setFormError('');
                          if (fieldErrors.email) {
                            const nextErrors = validateConfirmSignUpForm({
                              email: e.target.value,
                              code: verificationCode,
                            });
                            setFieldErrors((prev) => ({
                              ...prev,
                              email: nextErrors.email || '',
                            }));
                          }
                        }}
                        aria-invalid={Boolean(fieldErrors.email)}
                        aria-describedby={
                          fieldErrors.email ? 'verify-email-error' : undefined
                        }
                        disabled={isSubmitting || isResendingCode}
                      />
                    </div>
                    <AuthFieldError
                      id="verify-email-error"
                      message={fieldErrors.email}
                    />
                  </div>

                  <div className="auth-field">
                    <label htmlFor="verify-code" className="auth-label">
                      Verification Code
                    </label>
                    <div
                      className={`auth-input-wrap ${
                        fieldErrors.code ? 'is-invalid' : ''
                      }`}
                    >
                      <span className="auth-input-icon">
                        <ShieldIcon size={17} />
                      </span>
                      <input
                        id="verify-code"
                        name="code"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        className="auth-input auth-code-input"
                        placeholder="123456"
                        value={verificationCode}
                        onChange={(e) =>
                          handleVerificationCodeChange(e.target.value)
                        }
                        aria-invalid={Boolean(fieldErrors.code)}
                        aria-describedby={
                          fieldErrors.code ? 'verify-code-error' : undefined
                        }
                        disabled={isSubmitting || isResendingCode}
                      />
                    </div>
                    <AuthFieldError
                      id="verify-code-error"
                      message={fieldErrors.code}
                    />
                  </div>

                  <div className="auth-verification-meta">
                    <span>Code expired or didn&apos;t arrive?</span>
                    <button
                      type="button"
                      className="auth-inline-link"
                      onClick={handleResendVerificationCode}
                      disabled={isSubmitting || isResendingCode}
                    >
                      {isResendingCode ? 'Sending...' : 'Resend code'}
                    </button>
                  </div>

                  <button
                    type="submit"
                    className="auth-submit-btn"
                    disabled={isSubmitting || isResendingCode}
                  >
                    {isSubmitting && (
                      <span className="auth-spinner" aria-hidden="true" />
                    )}
                    <span>
                      {isSubmitting
                        ? 'Verifying & signing in...'
                        : 'Verify Email'}
                    </span>
                  </button>
                </form>

                <p className="auth-switch-prompt">
                  Already verified?{' '}
                  <button
                    type="button"
                    className="auth-inline-link"
                    onClick={() => switchMode(AUTH_MODES.SIGN_IN)}
                    disabled={isSubmitting || isResendingCode}
                  >
                    Sign in
                  </button>
                </p>
              </div>
            ) : mode === AUTH_MODES.SIGN_IN ? (
              <div
                key="signin"
                id="auth-panel-signin"
                role="tabpanel"
                aria-labelledby="auth-tab-signin"
                className="auth-form-container"
              >
                <div className="auth-form-header">
                  <h2 className="auth-form-title">Welcome back</h2>
                  <p className="auth-form-subtitle">
                    Sign in with your FogGuard email and password to continue.
                  </p>
                </div>

                <form
                  className="auth-form"
                  onSubmit={handleSignInSubmit}
                  noValidate
                >
                  <div className="auth-field">
                    <label htmlFor="signin-email" className="auth-label">
                      Email Address
                    </label>
                    <div
                      className={`auth-input-wrap ${
                        fieldErrors.email ? 'is-invalid' : ''
                      }`}
                    >
                      <span className="auth-input-icon">
                        <MailIcon size={17} />
                      </span>
                      <input
                        id="signin-email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        className="auth-input"
                        placeholder="driver@example.com"
                        value={signInData.email}
                        onChange={(e) =>
                          handleSignInChange('email', e.target.value)
                        }
                        aria-invalid={Boolean(fieldErrors.email)}
                        aria-describedby={
                          fieldErrors.email ? 'signin-email-error' : undefined
                        }
                        disabled={isSubmitting}
                      />
                    </div>
                    <AuthFieldError
                      id="signin-email-error"
                      message={fieldErrors.email}
                    />
                  </div>

                  <div className="auth-field">
                    <div className="auth-label-row">
                      <label htmlFor="signin-password" className="auth-label">
                        Password
                      </label>
                      <button
                        type="button"
                        className="auth-inline-link"
                        onClick={openForgotPassword}
                        disabled={isSubmitting}
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div
                      className={`auth-input-wrap ${
                        fieldErrors.password ? 'is-invalid' : ''
                      }`}
                    >
                      <span className="auth-input-icon">
                        <LockIcon size={17} />
                      </span>
                      <input
                        id="signin-password"
                        name="password"
                        type={showSignInPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        className="auth-input"
                        placeholder="Enter your password"
                        value={signInData.password}
                        onChange={(e) =>
                          handleSignInChange('password', e.target.value)
                        }
                        aria-invalid={Boolean(fieldErrors.password)}
                        aria-describedby={
                          fieldErrors.password
                            ? 'signin-password-error'
                            : undefined
                        }
                        disabled={isSubmitting}
                      />
                      <PasswordToggleButton
                        visible={showSignInPassword}
                        onToggle={() => setShowSignInPassword((prev) => !prev)}
                        label="password"
                      />
                    </div>
                    <AuthFieldError
                      id="signin-password-error"
                      message={fieldErrors.password}
                    />
                  </div>

                  <button
                    type="submit"
                    className="auth-submit-btn"
                    disabled={isSubmitting}
                  >
                    {isSubmitting && (
                      <span className="auth-spinner" aria-hidden="true" />
                    )}
                    <span>{isSubmitting ? 'Signing in...' : 'Sign In'}</span>
                  </button>
                </form>

                <p className="auth-switch-prompt">
                  New to FogGuard?{' '}
                  <button
                    type="button"
                    className="auth-inline-link"
                    onClick={() => switchMode(AUTH_MODES.SIGN_UP)}
                    disabled={isSubmitting}
                  >
                    Create an account
                  </button>
                </p>
              </div>
            ) : (
              <div
                key="signup"
                id="auth-panel-signup"
                role="tabpanel"
                aria-labelledby="auth-tab-signup"
                className="auth-form-container"
              >
                <div className="auth-form-header">
                  <h2 className="auth-form-title">Create your account</h2>
                  <p className="auth-form-subtitle">
                    Register with your email to verify your account with Amazon
                    Cognito.
                  </p>
                </div>

                <form
                  className="auth-form"
                  onSubmit={handleSignUpSubmit}
                  noValidate
                >
                  <div className="auth-field">
                    <label htmlFor="signup-name" className="auth-label">
                      Full Name
                    </label>
                    <div
                      className={`auth-input-wrap ${
                        fieldErrors.name ? 'is-invalid' : ''
                      }`}
                    >
                      <span className="auth-input-icon">
                        <UserIcon size={17} />
                      </span>
                      <input
                        id="signup-name"
                        name="name"
                        type="text"
                        autoComplete="name"
                        className="auth-input"
                        placeholder="Aarav Sharma"
                        value={signUpData.name}
                        onChange={(e) =>
                          handleSignUpChange('name', e.target.value)
                        }
                        aria-invalid={Boolean(fieldErrors.name)}
                        aria-describedby={
                          fieldErrors.name ? 'signup-name-error' : undefined
                        }
                        disabled={isSubmitting}
                      />
                    </div>
                    <AuthFieldError
                      id="signup-name-error"
                      message={fieldErrors.name}
                    />
                  </div>

                  <div className="auth-field">
                    <label htmlFor="signup-email" className="auth-label">
                      Email Address
                    </label>
                    <div
                      className={`auth-input-wrap ${
                        fieldErrors.email ? 'is-invalid' : ''
                      }`}
                    >
                      <span className="auth-input-icon">
                        <MailIcon size={17} />
                      </span>
                      <input
                        id="signup-email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        className="auth-input"
                        placeholder="driver@example.com"
                        value={signUpData.email}
                        onChange={(e) =>
                          handleSignUpChange('email', e.target.value)
                        }
                        aria-invalid={Boolean(fieldErrors.email)}
                        aria-describedby={
                          fieldErrors.email ? 'signup-email-error' : undefined
                        }
                        disabled={isSubmitting}
                      />
                    </div>
                    <AuthFieldError
                      id="signup-email-error"
                      message={fieldErrors.email}
                    />
                  </div>

                  <div className="auth-field">
                    <label htmlFor="signup-password" className="auth-label">
                      Password
                    </label>
                    <div
                      className={`auth-input-wrap ${
                        fieldErrors.password ? 'is-invalid' : ''
                      }`}
                    >
                      <span className="auth-input-icon">
                        <LockIcon size={17} />
                      </span>
                      <input
                        id="signup-password"
                        name="password"
                        type={showSignUpPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        className="auth-input"
                        placeholder="Create a strong password"
                        value={signUpData.password}
                        onChange={(e) =>
                          handleSignUpChange('password', e.target.value)
                        }
                        aria-invalid={Boolean(fieldErrors.password)}
                        aria-describedby="signup-password-rules signup-password-error"
                        disabled={isSubmitting}
                      />
                      <PasswordToggleButton
                        visible={showSignUpPassword}
                        onToggle={() => setShowSignUpPassword((prev) => !prev)}
                        label="password"
                      />
                    </div>
                    <AuthFieldError
                      id="signup-password-error"
                      message={fieldErrors.password}
                    />

                    <ul
                      id="signup-password-rules"
                      className="auth-password-rules"
                      aria-label="Password requirements"
                    >
                      {passwordChecks.map((rule) => (
                        <li
                          key={rule.id}
                          className={`auth-password-rule ${
                            rule.met ? 'is-met' : ''
                          }`}
                        >
                          <CheckCircleIcon size={13} />
                          <span>{rule.label}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="auth-field">
                    <label
                      htmlFor="signup-confirm-password"
                      className="auth-label"
                    >
                      Confirm Password
                    </label>
                    <div
                      className={`auth-input-wrap ${
                        fieldErrors.confirmPassword ? 'is-invalid' : ''
                      }`}
                    >
                      <span className="auth-input-icon">
                        <LockIcon size={17} />
                      </span>
                      <input
                        id="signup-confirm-password"
                        name="confirmPassword"
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        className="auth-input"
                        placeholder="Re-enter your password"
                        value={signUpData.confirmPassword}
                        onChange={(e) =>
                          handleSignUpChange('confirmPassword', e.target.value)
                        }
                        aria-invalid={Boolean(fieldErrors.confirmPassword)}
                        aria-describedby={
                          fieldErrors.confirmPassword
                            ? 'signup-confirm-error'
                            : undefined
                        }
                        disabled={isSubmitting}
                      />
                      <PasswordToggleButton
                        visible={showConfirmPassword}
                        onToggle={() =>
                          setShowConfirmPassword((prev) => !prev)
                        }
                        label="confirm password"
                      />
                    </div>
                    <AuthFieldError
                      id="signup-confirm-error"
                      message={fieldErrors.confirmPassword}
                    />
                  </div>

                  <button
                    type="submit"
                    className="auth-submit-btn"
                    disabled={isSubmitting}
                  >
                    {isSubmitting && (
                      <span className="auth-spinner" aria-hidden="true" />
                    )}
                    <span>
                      {isSubmitting ? 'Creating account...' : 'Create Account'}
                    </span>
                  </button>
                </form>

                <p className="auth-switch-prompt">
                  Already have an account?{' '}
                  <button
                    type="button"
                    className="auth-inline-link"
                    onClick={() => switchMode(AUTH_MODES.SIGN_IN)}
                    disabled={isSubmitting}
                  >
                    Sign in
                  </button>
                  {' · '}
                  <button
                    type="button"
                    className="auth-inline-link"
                    onClick={() => openVerificationForEmail(signUpData.email)}
                    disabled={isSubmitting}
                  >
                    Have a code?
                  </button>
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
