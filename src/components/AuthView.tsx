import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Building2,
  CheckCircle2,
  Flame,
  KeyRound,
  LogOut,
  MailCheck,
  Moon,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import type { PlantSettings, User } from '../types';
import {
  api,
  reloadCurrentUser,
  resendVerificationEmail,
  sendPasswordReset,
  signInWithEmailPassword,
  signInWithGooglePopup,
  signOutFirebase,
  signUpWithEmailPassword,
} from '../lib/api';
import { formatFirebaseUiError } from '../lib/firestoreErrors';
import { cn } from '../lib/utils';
import { Button } from './ui/Button';
import { Input } from './ui/Input';

interface AuthViewProps {
  mode: 'SIGN_IN' | 'VERIFY_EMAIL' | 'NEEDS_SETUP' | 'INACTIVE';
  pendingEmail?: string | null;
  suggestedName?: string | null;
  hasLegacyUserDoc?: boolean;
  bootError?: string | null;
  isDark: boolean;
  onToggleTheme: () => void;
  onSetupCompleted: (result: { user: User; settings: PlantSettings }) => void;
  onRecheckSession: () => Promise<void>;
}

export function AuthView({
  mode,
  pendingEmail,
  suggestedName,
  hasLegacyUserDoc = false,
  bootError,
  isDark,
  onToggleTheme,
  onSetupCompleted,
  onRecheckSession,
}: AuthViewProps) {
  const [authTab, setAuthTab] = useState<'LOGIN' | 'REGISTER'>('LOGIN');
  const [forgotMode, setForgotMode] = useState(false);

  // Email/password credentials
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Company commissioning form
  const [ownerFullName, setOwnerFullName] = useState(suggestedName || '');
  const [plantName, setPlantName] = useState('');
  const [plantAddress, setPlantAddress] = useState('');
  const [plantPhone, setPlantPhone] = useState('');
  const [currencySymbol, setCurrencySymbol] = useState('₦');
  const [defaultPricePerKg, setDefaultPricePerKg] = useState('1250');

  const [inviteStaffNow, setInviteStaffNow] = useState(false);
  const [cashierName, setCashierName] = useState('');
  const [cashierEmail, setCashierEmail] = useState('');
  const [attendantName, setAttendantName] = useState('');
  const [attendantEmail, setAttendantEmail] = useState('');

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const lastFocusCheckRef = useRef(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  // Automatically detect verification when user returns from their email tab
  useEffect(() => {
    if (mode !== 'VERIFY_EMAIL') return;
    const checkOnReturn = async () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastFocusCheckRef.current < 3000) return;
      lastFocusCheckRef.current = now;
      try {
        const refreshed = await reloadCurrentUser();
        if (refreshed?.emailVerified) {
          await onRecheckSession();
        }
      } catch {
        // Ignore passive background check errors
      }
    };
    window.addEventListener('focus', checkOnReturn);
    document.addEventListener('visibilitychange', checkOnReturn);
    return () => {
      window.removeEventListener('focus', checkOnReturn);
      document.removeEventListener('visibilitychange', checkOnReturn);
    };
  }, [mode, onRecheckSession]);

  async function handleGoogleLogin() {
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      await signInWithGooglePopup();
    } catch (err) {
      setError(formatFirebaseUiError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEmailAuth(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (forgotMode) {
      if (!email.trim()) {
        setError('Enter your email address to receive a password reset link.');
        return;
      }
      setSubmitting(true);
      try {
        await sendPasswordReset(email);
        setNotice(`Password reset email sent to ${email.trim().toLowerCase()}. Check your Inbox and Spam folder.`);
        setForgotMode(false);
      } catch (err) {
        setError(formatFirebaseUiError(err));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }

    setSubmitting(true);
    try {
      if (authTab === 'REGISTER') {
        if (password.length < 6) {
          setError('Password must be at least 6 characters.');
          setSubmitting(false);
          return;
        }
        const res = await signUpWithEmailPassword(fullName, email, password);
        if (res.verificationSent) {
          setNotice(
            `Verification link sent to ${res.user.email} at ${new Date().toLocaleTimeString()}. Check both your Inbox and Spam/Junk folder.`
          );
          setResendCooldown(45);
        } else if (res.verificationError) {
          setError(
            `Account created, but sending the verification email failed: ${formatFirebaseUiError(res.verificationError)}`
          );
        }
      } else {
        const res = await signInWithEmailPassword(email, password);
        if (res.verificationSent) {
          setNotice(
            `Fresh verification link sent to ${res.user.email}. Check your Inbox and Spam/Junk folder.`
          );
          setResendCooldown(45);
        } else if (res.verificationError) {
          setError(formatFirebaseUiError(res.verificationError));
        }
      }
    } catch (err) {
      setError(formatFirebaseUiError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyCheck() {
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const refreshed = await reloadCurrentUser();
      if (!refreshed?.emailVerified) {
        setError(
          'Your email is not verified yet. Open the verification email in your Inbox or Spam folder and click the link first.'
        );
      } else {
        await onRecheckSession();
      }
    } catch (err) {
      setError(formatFirebaseUiError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResendVerification() {
    if (resendCooldown > 0) return;
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      await resendVerificationEmail();
      setNotice(
        `Verification link re-sent to ${pendingEmail ?? 'your email'} at ${new Date().toLocaleTimeString()}. Check Inbox and Spam/Junk.`
      );
      setResendCooldown(45);
    } catch (err) {
      setError(formatFirebaseUiError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSwitchAccount() {
    setError(null);
    setNotice(null);
    setResendCooldown(0);
    await signOutFirebase();
  }

  async function handleSetup(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!plantName.trim()) {
      setError('Enter your gas pump company or station name.');
      return;
    }
    const price = Number(defaultPricePerKg);
    if (!Number.isFinite(price) || price <= 0) {
      setError('Enter a valid positive default price per kg.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await api.setupCompanyPlant({
        ownerFullName: ownerFullName.trim() || suggestedName || 'Administrator',
        plantName: plantName.trim(),
        plantAddress: plantAddress.trim() || 'Industrial Gas Corridor',
        plantPhone: plantPhone.trim() || '+234 800 000 0000',
        currencySymbol: currencySymbol.trim() || '₦',
        defaultPricePerKg: price,
        lowStockThresholdKg: 1500,
        hasLegacyUserDoc,
        cashierInvite:
          inviteStaffNow && cashierEmail.trim()
            ? { fullName: cashierName || 'Cashier Operator', email: cashierEmail }
            : null,
        attendantInvite:
          inviteStaffNow && attendantEmail.trim()
            ? { fullName: attendantName || 'Gas Attendant', email: attendantEmail }
            : null,
      });
      onSetupCompleted(result);
    } catch (err) {
      setError(formatFirebaseUiError(err));
    } finally {
      setSubmitting(false);
    }
  }

  const displayError = error || bootError;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#090E1A] text-slate-900 dark:text-slate-100">
      <header className="flex items-center justify-between gap-8 px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <div className="w-8 h-8 rounded-lg bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950 flex items-center justify-center">
            <Flame className="w-4 h-4" />
          </div>
          <span className="text-base font-bold tracking-tight font-display">
            CalorGrid LPG
          </span>
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2 text-xs font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0"
        >
          {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          <span>{isDark ? 'Light Mode' : 'Dark Mode'}</span>
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-xs">
          {displayError && (
            <div className="mb-5 p-3.5 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-900 dark:text-rose-200 leading-relaxed break-words">
              {displayError}
            </div>
          )}

          {notice && (
            <div className="mb-5 p-3.5 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed break-words flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          {mode === 'NEEDS_SETUP' && (
            <form onSubmit={handleSetup} className="space-y-5">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  <Building2 className="w-4 h-4" />
                  <span>New Gas Company Registration</span>
                </div>
                <h1 className="text-2xl font-bold tracking-tight mt-1.5 text-slate-900 dark:text-slate-50">
                  Set up your LPG gas plant workspace
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Signed in as <span className="font-mono font-medium">{pendingEmail}</span>. Your company data, tanks, receipts, and staff roster will be isolated to your station.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Your Full Name (Administrator)
                </label>
                <Input
                  value={ownerFullName}
                  onChange={(e) => setOwnerFullName(e.target.value)}
                  placeholder="e.g. Adebayo Ogunleye"
                  maxLength={100}
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Gas Company / Station Name
                  </label>
                  <Input
                    value={plantName}
                    onChange={(e) => setPlantName(e.target.value)}
                    placeholder="e.g. Apex Energy LPG — Ikeja"
                    maxLength={120}
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Currency
                  </label>
                  <Input
                    value={currencySymbol}
                    onChange={(e) => setCurrencySymbol(e.target.value)}
                    maxLength={6}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Station Address
                  </label>
                  <Input
                    value={plantAddress}
                    onChange={(e) => setPlantAddress(e.target.value)}
                    placeholder="Plot 14 Industrial Gas Corridor, Lagos"
                    maxLength={200}
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Station Phone
                  </label>
                  <Input
                    value={plantPhone}
                    onChange={(e) => setPlantPhone(e.target.value)}
                    placeholder="+234 800 225 6740"
                    maxLength={40}
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Default LPG Price (per kg)
                </label>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={defaultPricePerKg}
                  onChange={(e) => setDefaultPricePerKg(e.target.value)}
                  required
                />
              </div>

              <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
                <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={inviteStaffNow}
                    onChange={(e) => setInviteStaffNow(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 accent-emerald-600"
                  />
                  <span>Invite Cashier &amp; Gas Attendant emails now (optional)</span>
                </label>

                {inviteStaffNow && (
                  <div className="mt-4 space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800/80">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Input
                        value={cashierName}
                        onChange={(e) => setCashierName(e.target.value)}
                        placeholder="Cashier Full Name"
                      />
                      <Input
                        type="email"
                        value={cashierEmail}
                        onChange={(e) => setCashierEmail(e.target.value)}
                        placeholder="cashier@company.com"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Input
                        value={attendantName}
                        onChange={(e) => setAttendantName(e.target.value)}
                        placeholder="Attendant Full Name"
                      />
                      <Input
                        type="email"
                        value={attendantEmail}
                        onChange={(e) => setAttendantEmail(e.target.value)}
                        placeholder="attendant@company.com"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <Button
                  type="submit"
                  variant="emerald"
                  size="lg"
                  disabled={submitting}
                  className="flex-1"
                >
                  {submitting ? 'Creating Company Workspace...' : 'Launch Company Workspace'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={handleSwitchAccount}
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign Out</span>
                </Button>
              </div>
            </form>
          )}

          {mode === 'VERIFY_EMAIL' && (
            <div className="space-y-5">
              <div className="w-11 h-11 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
                <MailCheck className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                  Verify your email address
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                  We dispatched a verification email to{' '}
                  <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                    {pendingEmail}
                  </span>
                  . Look for a message from{' '}
                  <span className="font-mono text-xs text-slate-800 dark:text-slate-200">
                    noreply@named-topic-j8gvj.firebaseapp.com
                  </span>{' '}
                  in your <strong>Inbox</strong> or <strong>Spam / Junk</strong> folder and click the link to unlock your station.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <Button
                  type="button"
                  variant="emerald"
                  size="lg"
                  disabled={submitting}
                  onClick={handleVerifyCheck}
                  className="flex-1"
                >
                  <RefreshCw className={cn('w-4 h-4', submitting && 'animate-spin')} />
                  <span>{submitting ? 'Checking...' : "I've Verified — Continue"}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  disabled={submitting || resendCooldown > 0}
                  onClick={handleResendVerification}
                >
                  <span>
                    {resendCooldown > 0 ? `Resend (${resendCooldown}s)` : 'Resend Email'}
                  </span>
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  disabled={submitting}
                  onClick={handleGoogleLogin}
                >
                  <span>Continue with Google Instead</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  onClick={handleSwitchAccount}
                >
                  <LogOut className="w-4 h-4" />
                  <span>Use Different Email</span>
                </Button>
              </div>
            </div>
          )}

          {mode === 'INACTIVE' && (
            <div className="space-y-5">
              <div className="w-11 h-11 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                  Staff account deactivated
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                  Your operator account (<span className="font-mono">{pendingEmail}</span>) is currently disabled. Contact your Company Administrator to restore access.
                </p>
              </div>
              <Button
                type="button"
                variant="primary"
                size="lg"
                onClick={handleSwitchAccount}
                className="w-full"
              >
                <LogOut className="w-4 h-4" />
                <span>Switch Account</span>
              </Button>
            </div>
          )}

          {mode === 'SIGN_IN' && (
            <div className="space-y-5">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Multi-Company LPG Operations Platform</span>
                </div>
                <h1 className="text-2xl font-bold tracking-tight mt-1.5 text-slate-900 dark:text-slate-50">
                  {forgotMode
                    ? 'Reset your password'
                    : authTab === 'REGISTER'
                    ? 'Create your company or staff account'
                    : 'Sign in to CalorGrid LPG'}
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  {forgotMode
                    ? 'Enter your operator email address and we will send a password reset link.'
                    : authTab === 'REGISTER'
                    ? 'Register a new gas pump company workspace, or sign up with an email pre-authorized by your company admin.'
                    : 'Sign in with your company email and password or Google account.'}
                </p>
              </div>

              {!forgotMode && (
                <div className="grid grid-cols-2 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('LOGIN');
                      setError(null);
                      setNotice(null);
                    }}
                    className={cn(
                      'h-9 rounded-md transition-colors cursor-pointer',
                      authTab === 'LOGIN'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    )}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('REGISTER');
                      setError(null);
                      setNotice(null);
                    }}
                    className={cn(
                      'h-9 rounded-md transition-colors cursor-pointer',
                      authTab === 'REGISTER'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    )}
                  >
                    Create Account
                  </button>
                </div>
              )}

              <form onSubmit={handleEmailAuth} className="space-y-4">
                {!forgotMode && authTab === 'REGISTER' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Full Name
                    </label>
                    <Input
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Chinedu Okafor"
                      maxLength={100}
                      required
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Email Address
                  </label>
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="operator@company.com"
                    autoComplete="email"
                    required
                  />
                </div>

                {!forgotMode && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Password
                      </label>
                      {authTab === 'LOGIN' && (
                        <button
                          type="button"
                          onClick={() => {
                            setForgotMode(true);
                            setError(null);
                            setNotice(null);
                          }}
                          className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <Input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={authTab === 'REGISTER' ? 'At least 6 characters' : 'Enter password'}
                      autoComplete={authTab === 'REGISTER' ? 'new-password' : 'current-password'}
                      minLength={6}
                      required
                    />
                  </div>
                )}

                <Button
                  type="submit"
                  variant="emerald"
                  size="lg"
                  disabled={submitting}
                  className="w-full h-11 text-sm font-semibold"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>
                    {submitting
                      ? 'Please wait...'
                      : forgotMode
                      ? 'Send Password Reset Link'
                      : authTab === 'REGISTER'
                      ? 'Create Account with Email'
                      : 'Sign In with Email'}
                  </span>
                </Button>

                {forgotMode && (
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    onClick={() => {
                      setForgotMode(false);
                      setError(null);
                    }}
                    className="w-full"
                  >
                    Back to Sign In
                  </Button>
                )}
              </form>

              {!forgotMode && (
                <>
                  <div className="relative flex items-center py-1">
                    <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                    <span className="shrink mx-3 text-xs text-slate-400 dark:text-slate-500">
                      or continue with
                    </span>
                    <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    disabled={submitting}
                    onClick={handleGoogleLogin}
                    className="w-full h-11 text-sm font-semibold"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="currentColor"
                        d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                      />
                    </svg>
                    <span>{submitting ? 'Connecting...' : 'Continue with Google'}</span>
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
