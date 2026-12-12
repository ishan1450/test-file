import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldAlert, KeyRound, AlertCircle } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';

type TransferOwnershipResult = {
  message: string;
  admins_deleted: number;
  agents_deleted: number;
  leads_preserved: number;
  meta_integration_preserved: boolean;
};

export const TransferOwnership: React.FC = () => {
  const { logout } = useAuth();
  const navigate = useNavigate();

  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (confirmation.trim().toUpperCase() !== 'TRANSFER') {
      setError('Type TRANSFER in the confirmation box to proceed.');
      return;
    }

    const confirmed = window.confirm(
      'This will permanently remove ALL administrator and agent accounts (including your own), while keeping ALL leads and Meta integration settings. The next person who signs in at /claim-admin becomes the new Admin. Continue?'
    );
    if (!confirmed) return;

    setBusy(true);
    try {
      const res = await api.post<TransferOwnershipResult>('/maintenance/transfer-ownership', {
        password,
        confirmation: confirmation.trim(),
      });
      await logout();
      navigate('/claim-admin', {
        replace: true,
        state: {
          transferComplete: true,
          leadsPreserved: res.leads_preserved,
        },
      });
    } catch (err: any) {
      setError(err.message || 'Ownership transfer failed. No changes were committed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center border border-rose-200">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Transfer CRM Ownership</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Hand over this CRM to your client while keeping all leads and Meta configuration intact.
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-amber-300 bg-amber-50 p-5 space-y-3 text-xs text-amber-950 leading-relaxed">
        <div className="flex items-center gap-2 font-bold text-sm text-amber-900">
          <ShieldAlert className="w-4 h-4 text-amber-700" />
          <span>Review what happens when you run this</span>
        </div>

        <div>
          <strong className="block text-rose-800">What will be removed:</strong>
          <ul className="list-disc pl-5 mt-1 space-y-1">
            <li>All Administrator accounts (including your currently signed-in account)</li>
            <li>All Agent accounts (approved, pending, and rejected)</li>
            <li>Existing lead assignments will be cleared (leads become unassigned)</li>
          </ul>
        </div>

        <div>
          <strong className="block text-emerald-800">What will be preserved:</strong>
          <ul className="list-disc pl-5 mt-1 space-y-1">
            <li>All existing Leads and their full activity history</li>
            <li>Meta Lead Ads page connection, access token, forms, field mappings, and sync logs</li>
          </ul>
        </div>

        <p className="pt-1 font-medium">
          Right after this completes, anyone visiting <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">/login</code> or{' '}
          <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">/claim-admin</code> can claim the single Admin account.
        </p>
      </div>

      <form onSubmit={handleTransfer} className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
        {error && (
          <div role="alert" className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Current Admin Password
          </label>
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your current admin password"
            className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500 focus:border-transparent"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Type <span className="font-mono font-bold text-rose-700">TRANSFER</span> to confirm
          </label>
          <input
            type="text"
            required
            value={confirmation}
            onChange={(e) => setConfirmation(e.target.value)}
            placeholder="TRANSFER"
            className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500 focus:border-transparent"
          />
        </div>

        <button
          type="submit"
          disabled={busy || confirmation.trim().toUpperCase() !== 'TRANSFER' || !password}
          className="w-full py-2.5 px-4 bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold rounded-lg shadow-sm transition-colors disabled:opacity-50"
        >
          {busy ? 'Transferring Ownership...' : 'Remove All Admins & Agents (Keep Leads)'}
        </button>
      </form>
    </div>
  );
};
