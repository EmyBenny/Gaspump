import { useState, type FormEvent } from 'react';
import { Flame, Lock, Moon, ShieldCheck, Sun } from 'lucide-react';
import type { PlantSettings, User } from '../types';
import { api } from '../lib/api';
import { Button } from './ui/Button';
import { Input } from './ui/Input';

interface AuthViewProps {
  needsInitialSetup: boolean;
  initialPlantName: string;
  bootError?: string | null;
  onRetryConnection?: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
  onAuthenticated: (payload: { token: string; user: User; settings: PlantSettings }) => void;
}

export function AuthView({
  needsInitialSetup,
  initialPlantName,
  bootError,
  onRetryConnection,
  isDark,
  onToggleTheme,
  onAuthenticated,
}: AuthViewProps) {
  // Login state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Setup state
  const [plantName, setPlantName] = useState(initialPlantName || 'CalorGrid LPG Plant');
  const [currencySymbol, setCurrencySymbol] = useState('₦');
  const [defaultPricePerKg, setDefaultPricePerKg] = useState('1250');
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');

  const [createStaffNow, setCreateStaffNow] = useState(false);
  const [cashierName, setCashierName] = useState('');
  const [cashierEmail, setCashierEmail] = useState('');
  const [cashierPassword, setCashierPassword] = useState('');
  const [attendantName, setAttendantName] = useState('');
  const [attendantEmail, setAttendantEmail] = useState('');
  const [attendantPassword, setAttendantPassword] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.login(email, password);
      onAuthenticated(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSetup(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const price = Number(defaultPricePerKg);
    if (!Number.isFinite(price) || price <= 0) {
      setError('Enter a valid positive default price per kg.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.setupInitialPlant({
        adminName,
        adminEmail,
        adminPassword,
        plantName,
        currencySymbol,
        defaultPricePerKg: price,
        cashierAccount:
          createStaffNow && cashierEmail.trim()
            ? { fullName: cashierName, email: cashierEmail, password: cashierPassword }
            : null,
        attendantAccount:
          createStaffNow && attendantEmail.trim()
            ? { fullName: attendantName, email: attendantEmail, password: attendantPassword }
            : null,
      });
      onAuthenticated(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Setup failed');
    } finally {
      setSubmitting(false);
    }
  }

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
          {bootError && (
            <div className="mb-5 p-3.5 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-3">
              <span>{bootError}</span>
              {onRetryConnection && (
                <button
                  type="button"
                  onClick={onRetryConnection}
                  className="px-2.5 py-1 rounded border border-amber-300 dark:border-amber-700 font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/50 cursor-pointer shrink-0"
                >
                  Retry
                </button>
              )}
            </div>
          )}
          {needsInitialSetup ? (
            <form onSubmit={handleSetup} className="space-y-6">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="w-4 h-4" />
                  <span>First-Time Plant Commissioning</span>
                </div>
                <h1 className="text-2xl font-bold tracking-tight mt-1.5 text-slate-900 dark:text-slate-50">
                  Initialize your LPG plant workspace
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Create the plant administrator account and configure your dispensing rate.
                </p>
              </div>

              {error && (
                <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 text-xs text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Plant / Station Name
                  </label>
                  <Input
                    value={plantName}
                    onChange={(e) => setPlantName(e.target.value)}
                    placeholder="CalorGrid LPG — North Depot"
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
                    placeholder="$"
                    maxLength={4}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Administrator Full Name
                  </label>
                  <Input
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="e.g. Samuel Adeyemi"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Administrator Email
                  </label>
                  <Input
                    type="email"
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="admin@plant.com"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Administrator Password
                  </label>
                  <Input
                    type="password"
                    minLength={6}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Min 6 characters"
                    required
                  />
                </div>
              </div>

              <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
                <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createStaffNow}
                    onChange={(e) => setCreateStaffNow(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 accent-emerald-600"
                  />
                  <span>Also create Cashier &amp; Gas Attendant accounts during setup</span>
                </label>

                {createStaffNow && (
                  <div className="mt-4 space-y-4 pt-3 border-t border-slate-100 dark:border-slate-800/80">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Cashier Station Account
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <Input
                        value={cashierName}
                        onChange={(e) => setCashierName(e.target.value)}
                        placeholder="Cashier Name"
                        required={createStaffNow}
                      />
                      <Input
                        type="email"
                        value={cashierEmail}
                        onChange={(e) => setCashierEmail(e.target.value)}
                        placeholder="cashier@plant.com"
                        required={createStaffNow}
                      />
                      <Input
                        type="password"
                        minLength={6}
                        value={cashierPassword}
                        onChange={(e) => setCashierPassword(e.target.value)}
                        placeholder="Password (6+)"
                        required={createStaffNow}
                      />
                    </div>

                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Gas Attendant Tablet Account
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <Input
                        value={attendantName}
                        onChange={(e) => setAttendantName(e.target.value)}
                        placeholder="Attendant Name"
                        required={createStaffNow}
                      />
                      <Input
                        type="email"
                        value={attendantEmail}
                        onChange={(e) => setAttendantEmail(e.target.value)}
                        placeholder="attendant@plant.com"
                        required={createStaffNow}
                      />
                      <Input
                        type="password"
                        minLength={6}
                        value={attendantPassword}
                        onChange={(e) => setAttendantPassword(e.target.value)}
                        placeholder="Password (6+)"
                        required={createStaffNow}
                      />
                    </div>
                  </div>
                )}
              </div>

              <Button
                type="submit"
                variant="emerald"
                size="lg"
                disabled={submitting}
                className="w-full"
              >
                {submitting ? 'Commissioning Plant...' : 'Complete Plant Setup & Sign In'}
              </Button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-5">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <Lock className="w-3.5 h-3.5" />
                  <span>{initialPlantName}</span>
                </div>
                <h1 className="text-2xl font-bold tracking-tight mt-1.5 text-slate-900 dark:text-slate-50">
                  Operator Sign In
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Enter your staff credentials to access your assigned station.
                </p>
              </div>

              {error && (
                <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 text-xs text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Staff Email
                </label>
                <Input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="operator@plant.com"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Password
                </label>
                <Input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  required
                />
              </div>

              <Button
                type="submit"
                variant="emerald"
                size="lg"
                disabled={submitting}
                className="w-full"
              >
                {submitting ? 'Verifying Credentials...' : 'Sign In to Plant Terminal'}
              </Button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
