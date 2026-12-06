import { useState, type FormEvent } from 'react';
import { KeyRound, Plus, Save, UserCheck, UserX } from 'lucide-react';
import type { PlantSettings, User, UserRole } from '../types';
import { api } from '../lib/api';
import { cn, formatDateTime } from '../lib/utils';
import { Button } from './ui/Button';
import { Input, Select } from './ui/Input';
import { Modal } from './ui/Modal';

interface SettingsStaffViewProps {
  settings: PlantSettings;
  users: User[];
  currentUserId: number;
  onSettingsUpdated: (settings: PlantSettings) => void;
  onUsersRefresh: () => Promise<void>;
}

export function SettingsStaffView({
  settings,
  users,
  currentUserId,
  onSettingsUpdated,
  onUsersRefresh,
}: SettingsStaffViewProps) {
  const [plantName, setPlantName] = useState(settings.plantName);
  const [plantAddress, setPlantAddress] = useState(settings.plantAddress);
  const [plantPhone, setPlantPhone] = useState(settings.plantPhone);
  const [currencySymbol, setCurrencySymbol] = useState(settings.currencySymbol);
  const [defaultPricePerKg, setDefaultPricePerKg] = useState(String(settings.defaultPricePerKg));
  const [lowStockThresholdKg, setLowStockThresholdKg] = useState(
    String(settings.lowStockThresholdKg)
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Add user modal
  const [showAddUser, setShowAddUser] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('CASHIER');
  const [newPassword, setNewPassword] = useState('');
  const [userError, setUserError] = useState<string | null>(null);
  const [savingUser, setSavingUser] = useState(false);

  // Reset password modal
  const [resetUser, setResetUser] = useState<User | null>(null);
  const [resetPassword, setResetPassword] = useState('');

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsMsg(null);
    try {
      const updated = await api.updateSettings({
        plantName,
        plantAddress,
        plantPhone,
        currencySymbol,
        defaultPricePerKg: Number(defaultPricePerKg),
        lowStockThresholdKg: Number(lowStockThresholdKg),
      });
      onSettingsUpdated(updated);
      setSettingsMsg({
        type: 'success',
        text: 'Plant configuration and default LPG rate saved.',
      });
    } catch (err) {
      setSettingsMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save settings',
      });
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setUserError(null);
    setSavingUser(true);
    try {
      await api.createUser({
        fullName: newName,
        email: newEmail,
        role: newRole,
        password: newPassword,
      });
      setShowAddUser(false);
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      await onUsersRefresh();
    } catch (err) {
      setUserError(err instanceof Error ? err.message : 'Unable to create user');
    } finally {
      setSavingUser(false);
    }
  }

  async function handleToggleActive(user: User) {
    if (user.id === currentUserId) return;
    await api.updateUser(user.id, { isActive: !user.isActive });
    await onUsersRefresh();
  }

  async function handleRoleChange(user: User, role: UserRole) {
    if (user.id === currentUserId) return;
    await api.updateUser(user.id, { role });
    await onUsersRefresh();
  }

  async function handleResetPassword(e: FormEvent) {
    e.preventDefault();
    if (!resetUser) return;
    setSavingUser(true);
    setUserError(null);
    try {
      await api.updateUser(resetUser.id, { password: resetPassword });
      setResetUser(null);
      setResetPassword('');
      await onUsersRefresh();
    } catch (err) {
      setUserError(err instanceof Error ? err.message : 'Password update failed');
    } finally {
      setSavingUser(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Plant Configuration Card */}
      <form
        onSubmit={handleSaveSettings}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Plant Details &amp; Pricing Configuration
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Printed on thermal receipts and applied as the default Cashier POS rate.
            </p>
          </div>
          {settingsMsg && (
            <span
              className={cn(
                'text-xs font-medium',
                settingsMsg.type === 'error'
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              )}
            >
              {settingsMsg.text}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Plant Name
            </label>
            <Input
              value={plantName}
              onChange={(e) => setPlantName(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Plant Address
            </label>
            <Input
              value={plantAddress}
              onChange={(e) => setPlantAddress(e.target.value)}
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
              required
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Currency Symbol
            </label>
            <Input
              value={currencySymbol}
              onChange={(e) => setCurrencySymbol(e.target.value)}
              maxLength={4}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Default Price per kg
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
              Default Low-Stock Alert (kg)
            </label>
            <Input
              type="number"
              step="1"
              min="0"
              value={lowStockThresholdKg}
              onChange={(e) => setLowStockThresholdKg(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="flex justify-end">
          <Button type="submit" variant="emerald" disabled={savingSettings}>
            <Save className="w-4 h-4" />
            <span>{savingSettings ? 'Saving...' : 'Save Plant Configuration'}</span>
          </Button>
        </div>
      </form>

      {/* Staff Accounts & Role Access */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
              Staff Accounts &amp; Role Permissions
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Provision Cashier POS, Gas Attendant Tablet, and Administrator operators.
            </p>
          </div>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setUserError(null);
              setShowAddUser(true);
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Staff Member</span>
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4 font-medium">Operator Name</th>
                <th className="py-2.5 px-4 font-medium">Email</th>
                <th className="py-2.5 px-4 font-medium">Assigned Role</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium">Created</th>
                <th className="py-2.5 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {users.map((u) => {
                const isSelf = u.id === currentUserId;
                return (
                  <tr
                    key={u.id}
                    className="h-12 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {u.fullName}
                      {isSelf && (
                        <span className="ml-2 text-[11px] text-slate-400 dark:text-slate-500">
                          (You)
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-4 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {u.email}
                    </td>
                    <td className="py-2 px-4 whitespace-nowrap">
                      <Select
                        value={u.role}
                        disabled={isSelf}
                        onChange={(e) => handleRoleChange(u, e.target.value as UserRole)}
                        className="h-8 w-36 text-xs"
                        aria-label={`Role for ${u.fullName}`}
                      >
                        <option value="ADMIN">Admin</option>
                        <option value="CASHIER">Cashier</option>
                        <option value="ATTENDANT">Attendant</option>
                      </Select>
                    </td>
                    <td className="py-2 px-4 whitespace-nowrap">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-medium',
                          u.isActive
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70'
                            : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                        )}
                      >
                        {u.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-2 px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatDateTime(u.createdAt)}
                    </td>
                    <td className="py-2 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setUserError(null);
                            setResetPassword('');
                            setResetUser(u);
                          }}
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>Password</span>
                        </Button>
                        {!isSelf && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleToggleActive(u)}
                          >
                            {u.isActive ? (
                              <>
                                <UserX className="w-3.5 h-3.5" />
                                <span>Disable</span>
                              </>
                            ) : (
                              <>
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>Enable</span>
                              </>
                            )}
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Staff Modal */}
      <Modal
        open={showAddUser}
        onClose={() => setShowAddUser(false)}
        title="Provision New Staff Operator"
        subtitle="Assign a Cashier, Attendant, or Admin role"
      >
        <form onSubmit={handleCreateUser} className="space-y-4">
          {userError && (
            <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 text-xs text-red-700 dark:text-red-300">
              {userError}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Full Name
            </label>
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Chinedu Okafor"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Email Address
              </label>
              <Input
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="staff@plant.com"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Station Role
              </label>
              <Select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as UserRole)}
              >
                <option value="CASHIER">Cashier (POS)</option>
                <option value="ATTENDANT">Gas Attendant (Tablet)</option>
                <option value="ADMIN">Administrator</option>
              </Select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Initial Password (min 6 characters)
            </label>
            <Input
              type="password"
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Enter temporary password"
              required
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setShowAddUser(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="emerald" disabled={savingUser}>
              {savingUser ? 'Creating...' : 'Create Account'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        open={Boolean(resetUser)}
        onClose={() => setResetUser(null)}
        title="Reset Staff Password"
        subtitle={resetUser ? `${resetUser.fullName} · ${resetUser.email}` : undefined}
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          {userError && (
            <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 text-xs text-red-700 dark:text-red-300">
              {userError}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              New Password (min 6 characters)
            </label>
            <Input
              type="password"
              minLength={6}
              value={resetPassword}
              onChange={(e) => setResetPassword(e.target.value)}
              placeholder="Enter new password"
              required
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setResetUser(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="emerald" disabled={savingUser}>
              {savingUser ? 'Updating...' : 'Update Password'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
