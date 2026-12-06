import { useState, type FormEvent } from 'react';
import { MailPlus, Plus, Save, Trash2, UserCheck, UserX } from 'lucide-react';
import type { PlantSettings, StaffInvite, User, UserRole } from '../types';
import { api } from '../lib/api';
import { formatFirebaseUiError } from '../lib/firestoreErrors';
import { cn, formatDateTime } from '../lib/utils';
import { Button } from './ui/Button';
import { Input, Select } from './ui/Input';
import { Modal } from './ui/Modal';

interface SettingsStaffViewProps {
  settings: PlantSettings;
  users: User[];
  invites: StaffInvite[];
  currentUserId: string;
  onSettingsUpdated: (settings: PlantSettings) => void;
  onUsersRefresh: () => Promise<void>;
}

export function SettingsStaffView({
  settings,
  users,
  invites,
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

  // Authorize staff modal (Google email invite)
  const [showAddUser, setShowAddUser] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('CASHIER');
  const [userError, setUserError] = useState<string | null>(null);
  const [savingUser, setSavingUser] = useState(false);

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsMsg(null);
    try {
      const updated = await api.updateSettings(settings.companyId, {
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
        text: formatFirebaseUiError(err),
      });
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleCreateInvite(e: FormEvent) {
    e.preventDefault();
    setUserError(null);
    setSavingUser(true);
    try {
      const normalized = newEmail.trim().toLowerCase();
      if (!normalized.includes('@')) {
        setUserError('Enter a valid Google email address.');
        setSavingUser(false);
        return;
      }
      await api.createStaffInvite(settings.companyId, settings.plantName, {
        fullName: newName,
        email: normalized,
        role: newRole,
      });
      setShowAddUser(false);
      setNewName('');
      setNewEmail('');
      await onUsersRefresh();
    } catch (err) {
      setUserError(formatFirebaseUiError(err));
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

  async function handleInviteRoleChange(invite: StaffInvite, role: UserRole) {
    await api.updateStaffInvite(invite.id, { role });
    await onUsersRefresh();
  }

  async function handleToggleInviteActive(invite: StaffInvite) {
    await api.updateStaffInvite(invite.id, { isActive: !invite.isActive });
    await onUsersRefresh();
  }

  async function handleDeleteInvite(inviteId: string) {
    await api.deleteStaffInvite(inviteId);
    await onUsersRefresh();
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
              maxLength={120}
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
              maxLength={40}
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
              maxLength={6}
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

      {/* Active Staff Accounts & Role Access */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
              Active Staff Accounts &amp; Role Permissions
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Operators sign in with Email &amp; Password or Google. Authorize new staff emails below to grant station access.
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
            <span>Authorize Staff Email</span>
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
                <th className="py-2.5 px-4 font-medium">Joined</th>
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
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pre-Authorized Staff Google Invites */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <MailPlus className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Authorized Staff Email Invites
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Any listed email can sign in (with Google or by registering an Email &amp; Password account) to join your station with the assigned role.
              </p>
            </div>
          </div>
        </div>

        {invites.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            No pending staff invites yet. Click &ldquo;Authorize Staff Email&rdquo; above to grant Cashier or Attendant access to a team member&apos;s email.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4 font-medium">Staff Name</th>
                  <th className="py-2.5 px-4 font-medium">Email</th>
                  <th className="py-2.5 px-4 font-medium">Assigned Role</th>
                  <th className="py-2.5 px-4 font-medium">Invite Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {invites.map((inv) => (
                  <tr
                    key={inv.id}
                    className="h-12 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {inv.fullName}
                    </td>
                    <td className="py-2 px-4 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {inv.email}
                    </td>
                    <td className="py-2 px-4 whitespace-nowrap">
                      <Select
                        value={inv.role}
                        onChange={(e) => handleInviteRoleChange(inv, e.target.value as UserRole)}
                        className="h-8 w-36 text-xs"
                        aria-label={`Invite role for ${inv.email}`}
                      >
                        <option value="ADMIN">Admin</option>
                        <option value="CASHIER">Cashier</option>
                        <option value="ATTENDANT">Attendant</option>
                      </Select>
                    </td>
                    <td className="py-2 px-4 whitespace-nowrap">
                      <span
                        className={cn(
                          'inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium',
                          inv.isActive
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70'
                            : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                        )}
                      >
                        {inv.isActive ? 'Authorized' : 'Revoked'}
                      </span>
                    </td>
                    <td className="py-2 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleToggleInviteActive(inv)}
                        >
                          {inv.isActive ? 'Revoke' : 'Restore'}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleDeleteInvite(inv.id)}
                          aria-label={`Remove invite ${inv.email}`}
                        >
                          <Trash2 className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Authorize Staff Email Modal */}
      <Modal
        open={showAddUser}
        onClose={() => setShowAddUser(false)}
        title="Authorize Staff Operator"
        subtitle="Grant access for a Cashier, Attendant, or Admin (Email & Password or Google)"
      >
        <form onSubmit={handleCreateInvite} className="space-y-4">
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
              maxLength={100}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Staff Email Address
              </label>
              <Input
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="staff@company.com"
                maxLength={120}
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

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setShowAddUser(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="emerald" disabled={savingUser}>
              {savingUser ? 'Authorizing...' : 'Authorize Staff Access'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
