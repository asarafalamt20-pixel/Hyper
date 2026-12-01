import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  DollarSign,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Landmark,
  Lock,
  QrCode,
  Receipt,
  RefreshCw,
  Save,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Upload,
  Video,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch, formatCount, getMemorySessionToken, uploadWithProgress } from '../lib/api';
import type { CreatorMonetizationSummary, VideoItem, WithdrawalStatus } from '../types';
import { AuthImage } from './AuthImage';

function formatInr(paise: number): string {
  const value = (Number(paise || 0) / 100).toFixed(2);
  return `₹${value}`;
}

function getStatusBadgeStyle(status: WithdrawalStatus): string {
  switch (status) {
    case 'paid':
      return 'text-emerald-500 border-emerald-500/30 bg-emerald-500/10';
    case 'approved':
      return 'text-sky-500 border-sky-500/30 bg-sky-500/10';
    case 'processing':
      return 'text-indigo-400 border-indigo-400/30 bg-indigo-500/10';
    case 'under_review':
      return 'text-amber-400 border-amber-400/30 bg-amber-500/10';
    case 'on_hold':
      return 'text-orange-500 border-orange-500/30 bg-orange-500/10';
    case 'rejected':
      return 'text-rose-500 border-rose-500/30 bg-rose-500/10';
    case 'pending':
    default:
      return 'text-amber-500 border-amber-500/30 bg-amber-500/10';
  }
}

export function CreatorStudioView({
  onOpenWatch,
  onNavigateUpload,
}: {
  onOpenWatch?: (video: VideoItem) => void;
  onNavigateUpload?: () => void;
}) {
  const { user, openAuthModal } = useAuth();
  const [summary, setSummary] = useState<CreatorMonetizationSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const withdrawFormRef = useRef<HTMLDivElement | null>(null);

  // Monetization application
  const [applicationNote, setApplicationNote] = useState('');

  // Saved Creator Payment Details + Withdrawal form state
  const [payoutMethod, setPayoutMethod] = useState<'upi_id' | 'upi_qr' | 'bank_account'>('upi_id');
  const [amountRupees, setAmountRupees] = useState('');
  const [creatorFullName, setCreatorFullName] = useState('');
  const [upiId, setUpiId] = useState('');
  const [qrImageUrl, setQrImageUrl] = useState('');
  const [qrUploading, setQrUploading] = useState(false);
  const [qrProgress, setQrProgress] = useState(0);
  const [bankHolderName, setBankHolderName] = useState('');
  const [bankName, setBankName] = useState('');
  const [branchName, setBranchName] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [revealedAccount, setRevealedAccount] = useState('');
  const [bankIfsc, setBankIfsc] = useState('');
  const [editingPaymentProfile, setEditingPaymentProfile] = useState(false);
  const [expandedTimelineId, setExpandedTimelineId] = useState<string | null>(null);
  const [clientRequestId, setClientRequestId] = useState(() =>
    `wreq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  );

  const loadSummary = useCallback(async () => {
    if (!user) {
      setSummary(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<CreatorMonetizationSummary>('/api/creator/monetization/summary');
      setSummary(res);
      if (res.paymentProfile) {
        setCreatorFullName((prev) => prev || res.paymentProfile.creatorFullName || user.displayName || '');
        setUpiId((prev) => prev || res.paymentProfile.upiId || '');
        setQrImageUrl((prev) => prev || res.paymentProfile.qrImageUrl || '');
        setBankHolderName((prev) => prev || res.paymentProfile.bankHolderName || '');
        setBankName((prev) => prev || res.paymentProfile.bankName || '');
        setBranchName((prev) => prev || res.paymentProfile.branchName || '');
        setBankIfsc((prev) => prev || res.paymentProfile.bankIfsc || '');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Creator Studio.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  if (!user) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center">
          <Wallet className="w-7 h-7 text-rose-500" />
        </div>
        <h1 className="text-xl font-bold">Creator Studio & Wallet</h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Sign in to apply for HYPER Creator Monetization, track confirmed 70/30 revenue share, manage payment details, and submit UPI or bank withdrawal requests.
        </p>
        <button
          type="button"
          onClick={() => openAuthModal('login')}
          className="px-6 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold"
        >
          Sign In to Creator Studio
        </button>
      </div>
    );
  }

  const handleApplyMonetization = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setStatusMsg('');
    try {
      const res = await apiFetch<{ status: string; message: string }>(
        '/api/creator/monetization/apply',
        {
          method: 'POST',
          body: JSON.stringify({ applicationNote }),
        }
      );
      setStatusMsg(res.message);
      setApplicationNote('');
      await loadSummary();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Application failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleVideoMonetization = async (videoId: string, current: boolean) => {
    setBusy(true);
    setError('');
    setStatusMsg('');
    try {
      await apiFetch(`/api/videos/${encodeURIComponent(videoId)}/monetization`, {
        method: 'PATCH',
        body: JSON.stringify({ isMonetized: !current }),
      });
      setStatusMsg(!current ? 'Video monetization enabled.' : 'Video monetization paused.');
      await loadSummary();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update video monetization.');
    } finally {
      setBusy(false);
    }
  };

  const handleQrFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setQrUploading(true);
    setQrProgress(0);
    setError('');
    try {
      const fd = new FormData();
      fd.append('qr', file);
      const res = await uploadWithProgress<{ qrImageUrl: string }>(
        '/api/creator/payout-qr',
        fd,
        setQrProgress
      );
      setQrImageUrl(res.qrImageUrl);
      setStatusMsg('UPI QR image uploaded securely.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload QR image.');
    } finally {
      setQrUploading(false);
    }
  };

  const handleSavePaymentProfile = async () => {
    setSavingProfile(true);
    setError('');
    setStatusMsg('');
    try {
      await apiFetch('/api/creator/payment-details', {
        method: 'PUT',
        body: JSON.stringify({
          creatorFullName,
          bankHolderName,
          bankName,
          branchName,
          bankAccountNumber: bankAccountNumber.trim() || undefined,
          bankIfsc,
          upiId,
          qrImageUrl,
        }),
      });
      setBankAccountNumber('');
      setEditingPaymentProfile(false);
      setStatusMsg('Creator payment details encrypted and saved securely.');
      await loadSummary();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save payment details.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleRevealOwnAccount = async () => {
    if (revealedAccount) {
      setRevealedAccount('');
      return;
    }
    try {
      const res = await apiFetch<{ bankAccountNumber?: string }>(
        '/api/creator/payment-details?reveal=1'
      );
      setRevealedAccount(res.bankAccountNumber || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reveal account number.');
    }
  };

  const handleWithdrawalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setStatusMsg('');
    try {
      const parsedAmount = Number(amountRupees);
      await apiFetch('/api/creator/withdrawals', {
        method: 'POST',
        body: JSON.stringify({
          amountRupees: parsedAmount,
          method: payoutMethod,
          creatorFullName,
          upiId,
          qrImageUrl,
          bankHolderName,
          bankName,
          branchName,
          bankAccountNumber: bankAccountNumber.trim() || undefined,
          useSavedBankAccount: !bankAccountNumber.trim() && Boolean(summary?.paymentProfile?.hasBankAccount),
          bankIfsc,
          savePaymentDetails: true,
          clientRequestId,
        }),
      });
      setStatusMsg(
        'Withdrawal request submitted and added to the Admin review & payout queue.'
      );
      setAmountRupees('');
      setBankAccountNumber('');
      setClientRequestId(`wreq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
      await loadSummary();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Withdrawal submission failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenProof = async (proofUrl: string, id: string) => {
    try {
      const token = getMemorySessionToken();
      const res = await fetch(proofUrl, {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Unable to load payment confirmation receipt.');
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = `payout-receipt-${id}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open receipt.');
    }
  };

  if (loading && !summary) {
    return (
      <div className="space-y-4 py-6">
        <div className="h-24 rounded-2xl bg-zinc-200 dark:bg-zinc-900 animate-pulse" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-zinc-200 dark:bg-zinc-900 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (!summary) return null;

  const {
    settings,
    eligibility,
    application,
    wallet,
    paymentProfile,
    videos,
    monthlyBreakdown,
    transactions,
    withdrawals,
  } = summary;
  const appStatus = application?.status || 'not_applied';
  const minRupees = (settings.minWithdrawalPaise / 100).toFixed(2);
  const totalPendingPaise = Number(wallet.pendingPaise || 0) + Number(wallet.pendingWithdrawalPaise || 0);

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight flex items-center gap-2">
            <Wallet className="w-5 h-5 text-rose-500" />
            Creator Wallet & Monetization Studio
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            {settings.creatorSharePercent}% Creator / {settings.platformSharePercent}% HYPER Share · Confirmed ad revenue accounting · Creator ID:{' '}
            <span className="font-mono text-zinc-300">{paymentProfile?.creatorId || user.id}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => withdrawFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <ArrowDownToLine className="w-3.5 h-3.5" />
            Withdraw Money
          </button>
          {onNavigateUpload && (
            <button
              type="button"
              onClick={onNavigateUpload}
              className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Video
            </button>
          )}
          <button
            type="button"
            onClick={loadSummary}
            className="px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-xs font-semibold flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-500 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-500 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {wallet.isFrozen && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-500 flex items-start gap-3">
          <Ban className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">Wallet Frozen by Administrator</div>
            <div className="mt-0.5">
              Withdrawals are paused{wallet.frozenReason ? `: ${wallet.frozenReason}` : '.'}
            </div>
          </div>
        </div>
      )}

      {/* 4 KPI Wallet Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>Total Earnings ({settings.creatorSharePercent}%)</span>
            <Sparkles className="w-4 h-4 text-sky-500" />
          </div>
          <div className="text-2xl font-bold mt-2 font-mono tabular-nums">
            {formatInr(wallet.lifetimeEarnedPaise)}
          </div>
          <div className="text-[11px] text-zinc-500 mt-1">
            Confirmed eligible ad revenue
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>Available Balance</span>
            <DollarSign className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold mt-2 font-mono tabular-nums text-emerald-500">
            {formatInr(wallet.availablePaise)}
          </div>
          <div className="text-[11px] text-zinc-500 mt-1">
            Min withdrawal ₹{minRupees}
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>Pending Balance</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold mt-2 font-mono tabular-nums text-amber-500">
            {formatInr(totalPendingPaise)}
          </div>
          <div className="text-[11px] text-zinc-500 mt-1 font-mono">
            Ads {formatInr(wallet.pendingPaise)} · Payouts {formatInr(wallet.pendingWithdrawalPaise || 0)}
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>Paid Balance</span>
            <ArrowDownToLine className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-2xl font-bold mt-2 font-mono tabular-nums">
            {formatInr(wallet.paidOutPaise || 0)}
          </div>
          <div className="text-[11px] text-zinc-500 mt-1">
            {withdrawals.filter((w) => w.status === 'paid').length} settled payouts
          </div>
        </div>
      </div>

      {/* Partner Status + Withdraw Money & Creator Payment Details */}
      <div className="grid lg:grid-cols-12 gap-6" ref={withdrawFormRef}>
        {/* Left Column: Eligibility + Saved Payment Profile Summary */}
        <div className="lg:col-span-5 space-y-6">
          <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-rose-500" />
                Partner Program Status
              </h2>
              <span
                className={`text-[11px] font-semibold uppercase tracking-wide ${
                  appStatus === 'approved'
                    ? 'text-emerald-500'
                    : appStatus === 'pending'
                      ? 'text-amber-500'
                      : appStatus === 'rejected' || appStatus === 'suspended'
                        ? 'text-rose-500'
                        : 'text-zinc-500'
                }`}
              >
                {appStatus.replace('_', ' ')}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                <div className="text-zinc-500 text-[11px]">Subscribers</div>
                <div className="font-bold font-mono tabular-nums mt-0.5">
                  {formatCount(eligibility.subscribersCount)}
                </div>
                <div className="text-[10px] text-zinc-500 mt-0.5">
                  Min {settings.minSubscribersRequired}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                <div className="text-zinc-500 text-[11px]">Total Views</div>
                <div className="font-bold font-mono tabular-nums mt-0.5">
                  {formatCount(eligibility.totalViews)}
                </div>
                <div className="text-[10px] text-zinc-500 mt-0.5">
                  Min {settings.minViewsRequired}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                <div className="text-zinc-500 text-[11px]">Hosted Videos</div>
                <div className="font-bold font-mono tabular-nums mt-0.5">
                  {eligibility.monetizableVideosCount}
                </div>
                <div className="text-[10px] text-zinc-500 mt-0.5">
                  Min {settings.minVideosRequired}
                </div>
              </div>
            </div>

            <p className="text-[11px] text-zinc-500 leading-relaxed">
              The {settings.creatorSharePercent}% Creator / {settings.platformSharePercent}% HYPER split applies only to eligible confirmed ad revenue on HYPER-hosted videos.
            </p>

            {application?.reviewNote && (
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs">
                <span className="text-zinc-500">Admin Note: </span>
                <span>{application.reviewNote}</span>
              </div>
            )}

            {appStatus !== 'approved' && appStatus !== 'pending' && appStatus !== 'suspended' && (
              <form onSubmit={handleApplyMonetization} className="space-y-3 pt-1">
                <textarea
                  rows={2}
                  value={applicationNote}
                  onChange={(e) => setApplicationNote(e.target.value)}
                  placeholder="Tell the HYPER review team about your channel content (optional)"
                  className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs"
                />
                <button
                  type="submit"
                  disabled={busy || !eligibility.eligibleNow}
                  className="w-full h-11 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold"
                >
                  {eligibility.eligibleNow
                    ? 'Apply for Creator Monetization'
                    : 'Meet Minimum Thresholds to Apply'}
                </button>
              </form>
            )}
          </div>

          {/* Saved Payment Details Quick Card */}
          <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold flex items-center gap-2">
                <Lock className="w-4 h-4 text-emerald-500" />
                Saved Payment Details
              </h2>
              <button
                type="button"
                onClick={() => setEditingPaymentProfile((v) => !v)}
                className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 font-semibold flex items-center gap-1"
              >
                <Edit3 className="w-3 h-3" />
                {editingPaymentProfile ? 'Close Editor' : 'Add / Edit'}
              </button>
            </div>

            <div className="space-y-1.5 text-[11px] font-mono bg-zinc-50 dark:bg-zinc-950 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800">
              <div>
                <span className="text-zinc-500">Creator ID:</span> {paymentProfile?.creatorId || user.id}
              </div>
              <div>
                <span className="text-zinc-500">Username:</span> @{paymentProfile?.creatorUsername || user.username}
              </div>
              <div>
                <span className="text-zinc-500">Full Name:</span> {paymentProfile?.creatorFullName || 'Not set'}
              </div>
              <div>
                <span className="text-zinc-500">UPI ID / No.:</span> {paymentProfile?.upiId || 'Not set'}
              </div>
              <div>
                <span className="text-zinc-500">Bank:</span>{' '}
                {paymentProfile?.bankName
                  ? `${paymentProfile.bankName}${paymentProfile.branchName ? ` (${paymentProfile.branchName})` : ''}`
                  : 'Not set'}
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>
                  <span className="text-zinc-500">Account:</span>{' '}
                  {revealedAccount || paymentProfile?.bankAccountMasked || 'Not set'}{' '}
                  {paymentProfile?.bankIfsc ? `· ${paymentProfile.bankIfsc}` : ''}
                </span>
                {paymentProfile?.hasBankAccount && (
                  <button
                    type="button"
                    onClick={handleRevealOwnAccount}
                    className="text-sky-500 hover:underline inline-flex items-center gap-1"
                  >
                    {revealedAccount ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    {revealedAccount ? 'Hide' : 'Show'}
                  </button>
                )}
              </div>
              <div>
                <span className="text-zinc-500">UPI QR:</span>{' '}
                {paymentProfile?.qrImageUrl ? 'Uploaded & Saved' : 'Not uploaded'}
              </div>
            </div>

            {editingPaymentProfile && (
              <div className="pt-1 space-y-2.5">
                <button
                  type="button"
                  disabled={savingProfile}
                  onClick={handleSavePaymentProfile}
                  className="w-full h-10 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingProfile ? 'Saving Encrypted Details...' : 'Save Payment Details from Form'}
                </button>
                <p className="text-[11px] text-zinc-500">
                  Update any fields in the form on the right and click Save Payment Details to store them securely with AES-256-GCM encryption.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Withdraw Money + Full Creator Payment Details Form */}
        <div className="lg:col-span-7 p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Landmark className="w-4 h-4 text-emerald-500" />
              Withdraw Money
            </h2>
            <span className="text-[11px] text-zinc-500 flex items-center gap-1">
              <Lock className="w-3 h-3" /> AES-256-GCM Encrypted Payout Vault
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 text-xs">
            <button
              type="button"
              onClick={() => setPayoutMethod('upi_id')}
              className={`h-11 rounded-xl border font-semibold flex items-center justify-center gap-1.5 ${
                payoutMethod === 'upi_id'
                  ? 'border-rose-500 bg-rose-500/10 text-rose-500'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-500'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              UPI ID / No.
            </button>
            <button
              type="button"
              onClick={() => setPayoutMethod('upi_qr')}
              className={`h-11 rounded-xl border font-semibold flex items-center justify-center gap-1.5 ${
                payoutMethod === 'upi_qr'
                  ? 'border-rose-500 bg-rose-500/10 text-rose-500'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-500'
              }`}
            >
              <QrCode className="w-3.5 h-3.5" />
              UPI QR Code
            </button>
            <button
              type="button"
              onClick={() => setPayoutMethod('bank_account')}
              className={`h-11 rounded-xl border font-semibold flex items-center justify-center gap-1.5 ${
                payoutMethod === 'bank_account'
                  ? 'border-rose-500 bg-rose-500/10 text-rose-500'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-500'
              }`}
            >
              <Landmark className="w-3.5 h-3.5" />
              Bank Account
            </button>
          </div>

          <form onSubmit={handleWithdrawalSubmit} className="space-y-3.5 text-xs">
            {/* Creator Identity Row */}
            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-zinc-500 mb-1">Creator Full Name *</label>
                <input
                  type="text"
                  required
                  value={creatorFullName}
                  onChange={(e) => setCreatorFullName(e.target.value)}
                  placeholder="Legal full name"
                  className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800"
                />
              </div>
              <div>
                <label className="block text-zinc-500 mb-1">Creator Username</label>
                <input
                  type="text"
                  readOnly
                  value={`@${paymentProfile?.creatorUsername || user.username}`}
                  className="w-full h-10 px-3 rounded-xl bg-zinc-100 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800 text-zinc-500 font-mono"
                />
              </div>
              <div>
                <label className="block text-zinc-500 mb-1">Creator ID</label>
                <input
                  type="text"
                  readOnly
                  value={paymentProfile?.creatorId || user.id}
                  className="w-full h-10 px-3 rounded-xl bg-zinc-100 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800 text-zinc-500 font-mono"
                />
              </div>
            </div>

            {/* Withdrawal Amount */}
            <div>
              <label className="block text-zinc-500 mb-1">
                Withdrawal Amount (INR ₹ · Min ₹{minRupees}) *
              </label>
              <input
                type="number"
                step="0.01"
                min={Number(minRupees)}
                required
                value={amountRupees}
                onChange={(e) => setAmountRupees(e.target.value)}
                placeholder={`Enter amount >= ${minRupees}`}
                className="w-full h-11 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono tabular-nums"
              />
            </div>

            {/* UPI ID / Number + UPI QR */}
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-zinc-500 mb-1">
                  UPI ID or 10-Digit UPI Number {payoutMethod === 'upi_id' ? '*' : '(optional)'}
                </label>
                <input
                  type="text"
                  required={payoutMethod === 'upi_id'}
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="name@okaxis or 9876543210"
                  className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono"
                />
              </div>
              <div>
                <label className="block text-zinc-500 mb-1">
                  UPI QR Code Image {payoutMethod === 'upi_qr' ? '*' : '(optional)'}
                </label>
                <div className="flex items-center gap-2.5">
                  <label className="h-10 px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-900 font-semibold inline-flex items-center gap-1.5 shrink-0">
                    <QrCode className="w-3.5 h-3.5" />
                    {qrUploading ? `${qrProgress}%` : qrImageUrl ? 'Replace QR' : 'Upload QR'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={handleQrFileChange}
                    />
                  </label>
                  {qrImageUrl && (
                    <div className="flex items-center gap-2 min-w-0">
                      <AuthImage
                        src={qrImageUrl}
                        alt="Uploaded UPI QR"
                        className="w-10 h-10 rounded-lg object-cover border border-zinc-200 dark:border-zinc-800 shrink-0"
                      />
                      <span className="text-emerald-500 font-medium truncate">QR Attached</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Complete Bank Account Details */}
            <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                  Bank Account Details {payoutMethod === 'bank_account' ? '(Required)' : '(Saved Profile)'}
                </span>
                {paymentProfile?.hasBankAccount && !bankAccountNumber && (
                  <span className="text-[11px] font-mono text-emerald-500">
                    Saved {paymentProfile.bankAccountMasked} active
                  </span>
                )}
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-zinc-500 mb-1">
                    Bank Account Holder Full Name {payoutMethod === 'bank_account' ? '*' : ''}
                  </label>
                  <input
                    type="text"
                    required={payoutMethod === 'bank_account'}
                    value={bankHolderName}
                    onChange={(e) => setBankHolderName(e.target.value)}
                    placeholder="Account holder full name"
                    className="w-full h-10 px-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
                  />
                </div>
                <div>
                  <label className="block text-zinc-500 mb-1">
                    Bank Name {payoutMethod === 'bank_account' ? '*' : ''}
                  </label>
                  <input
                    type="text"
                    required={payoutMethod === 'bank_account'}
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="e.g. HDFC Bank, SBI"
                    className="w-full h-10 px-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
                  />
                </div>
                <div>
                  <label className="block text-zinc-500 mb-1">Branch Name</label>
                  <input
                    type="text"
                    value={branchName}
                    onChange={(e) => setBranchName(e.target.value)}
                    placeholder="Branch city / area"
                    className="w-full h-10 px-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
                  />
                </div>
                <div>
                  <label className="block text-zinc-500 mb-1">
                    IFSC Code {payoutMethod === 'bank_account' ? '*' : ''}
                  </label>
                  <input
                    type="text"
                    required={payoutMethod === 'bank_account'}
                    value={bankIfsc}
                    onChange={(e) => setBankIfsc(e.target.value.toUpperCase())}
                    placeholder="HDFC0001234"
                    className="w-full h-10 px-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 font-mono uppercase"
                  />
                </div>
              </div>

              <div>
                <label className="block text-zinc-500 mb-1">
                  Account Number{' '}
                  {payoutMethod === 'bank_account' && !paymentProfile?.hasBankAccount
                    ? '*'
                    : paymentProfile?.hasBankAccount
                      ? `(leave blank to use saved ${paymentProfile.bankAccountMasked})`
                      : '(optional)'}
                </label>
                <input
                  type="password"
                  required={payoutMethod === 'bank_account' && !paymentProfile?.hasBankAccount}
                  autoComplete="off"
                  value={bankAccountNumber}
                  onChange={(e) => setBankAccountNumber(e.target.value)}
                  placeholder={
                    paymentProfile?.hasBankAccount
                      ? `Saved ${paymentProfile.bankAccountMasked} — enter new digits only to update`
                      : '8–20 digit account number'
                  }
                  className="w-full h-10 px-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 font-mono"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={savingProfile}
                onClick={handleSavePaymentProfile}
                className="h-10 px-4 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 font-semibold flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                {savingProfile ? 'Saving...' : 'Save Payment Details'}
              </button>

              <button
                type="submit"
                disabled={busy || wallet.isFrozen || wallet.availablePaise < settings.minWithdrawalPaise}
                className="h-11 px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold"
              >
                {busy ? 'Submitting...' : 'Submit Withdrawal Request'}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Monetizable Videos Breakdown */}
      <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <Video className="w-4 h-4 text-sky-500" />
            Earnings from Individual Videos
          </h2>
          <span className="text-[11px] text-zinc-500">
            {videos.length} creator videos
          </span>
        </div>

        {videos.length === 0 ? (
          <p className="text-xs text-zinc-500">
            Upload a HYPER video to track views, video ad impressions, and creator earnings.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500">
                  <th className="py-2.5 pr-4 font-semibold">Video</th>
                  <th className="py-2.5 px-3 font-semibold">Source</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Views</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Ad Views</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Confirmed ({settings.creatorSharePercent}%)</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Pending</th>
                  <th className="py-2.5 pl-3 font-semibold text-right">Monetization</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {videos.map((v) => {
                  const isHosted = v.sourceType === 'upload' || v.sourceType === 'direct';
                  return (
                    <tr key={v.id}>
                      <td className="py-3 pr-4 max-w-xs">
                        <button
                          type="button"
                          onClick={async () => {
                            if (!onOpenWatch) return;
                            try {
                              const r = await apiFetch<{ video: VideoItem }>(
                                `/api/videos/${encodeURIComponent(v.id)}`
                              );
                              onOpenWatch(r.video);
                            } catch {
                              // ignore
                            }
                          }}
                          className="font-semibold truncate block max-w-full text-left hover:text-rose-500 transition-colors"
                        >
                          {v.title}
                        </button>
                        <div className="text-[11px] text-zinc-500 font-mono">{v.id}</div>
                      </td>
                      <td className="py-3 px-3 uppercase font-mono text-[11px] text-zinc-500">
                        {v.sourceType}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {formatCount(v.viewsCount)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {formatCount(v.adImpressions)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-500 font-semibold">
                        {formatInr(v.confirmedCreatorPaise)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-amber-500">
                        {formatInr(v.pendingCreatorPaise)}
                      </td>
                      <td className="py-3 pl-3 text-right">
                        {isHosted ? (
                          <button
                            type="button"
                            disabled={busy || appStatus !== 'approved'}
                            onClick={() => handleToggleVideoMonetization(v.id, v.isMonetized)}
                            className={`px-3 py-1.5 rounded-lg border text-[11px] font-semibold disabled:opacity-50 ${
                              v.isMonetized
                                ? 'border-emerald-500/40 text-emerald-500 bg-emerald-500/10'
                                : 'border-zinc-200 dark:border-zinc-700 text-zinc-500'
                            }`}
                          >
                            {v.isMonetized ? 'Active' : 'Enable'}
                          </button>
                        ) : (
                          <span className="text-[11px] text-zinc-500">
                            Embed Ineligible
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Monthly Earnings + Withdrawal History & Wallet Ledger */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-3">
          <h2 className="text-sm font-bold">Monthly Earnings Breakdown</h2>
          {monthlyBreakdown.length === 0 ? (
            <p className="text-xs text-zinc-500">No confirmed or pending revenue cycles recorded yet.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {monthlyBreakdown.map((m) => (
                <div
                  key={m.periodMonth}
                  className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between"
                >
                  <div>
                    <div className="font-mono font-semibold">{m.periodMonth}</div>
                    <div className="text-[11px] text-zinc-500">
                      Gross {formatInr(m.grossPaise)}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-emerald-500 font-bold">{formatInr(m.confirmedPaise)}</div>
                    {m.pendingPaise > 0 && (
                      <div className="text-[11px] text-amber-500">
                        +{formatInr(m.pendingPaise)} pending
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
          <h2 className="text-sm font-bold">Withdrawal History & Payout Status</h2>
          {withdrawals.length === 0 ? (
            <p className="text-xs text-zinc-500">No withdrawal requests submitted yet.</p>
          ) : (
            <div className="space-y-3 text-xs">
              {withdrawals.map((w) => {
                const isExpanded = expandedTimelineId === w.id;
                return (
                  <div
                    key={w.id}
                    className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="font-semibold flex flex-wrap items-center gap-2">
                          <span className="font-mono tabular-nums text-sm">
                            {formatInr(w.amountPaise)}
                          </span>
                          <span className="uppercase text-[11px] text-zinc-500 font-mono">
                            {w.method.replace('_', ' ')}
                          </span>
                          <span className="text-[11px] text-zinc-500 font-mono">{w.id}</span>
                        </div>
                        <div className="text-[11px] text-zinc-500 font-mono">
                          {w.method === 'upi_id' && w.upiId}
                          {w.method === 'bank_account' &&
                            `${w.bankHolderName} · ${w.bankName || 'Bank'} ${w.bankAccountMasked} · ${w.bankIfsc}`}
                          {w.method === 'upi_qr' && 'UPI QR Uploaded'}
                        </div>
                        {w.payoutReference && (
                          <div className="text-[11px] text-emerald-500 font-mono">
                            UTR / Transaction Ref: {w.payoutReference}
                          </div>
                        )}
                        {w.paymentProofUrl && (
                          <div>
                            <button
                              type="button"
                              onClick={() => handleOpenProof(w.paymentProofUrl, w.id)}
                              className="inline-flex items-center gap-1 text-[11px] text-sky-500 hover:underline font-semibold"
                            >
                              <Receipt className="w-3 h-3" />
                              Download Payment Confirmation Receipt
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                        {w.adminNote && (
                          <div className="text-[11px] text-zinc-400">Admin Note: {w.adminNote}</div>
                        )}
                      </div>

                      <div className="text-right space-y-1">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-md border text-[10px] font-bold uppercase tracking-wider ${getStatusBadgeStyle(w.status)}`}
                        >
                          {w.status.replace('_', ' ')}
                        </span>
                        <div className="text-[10px] text-zinc-500 font-mono">
                          Requested {new Date(w.createdAt).toLocaleString()}
                        </div>
                        {w.paidAt && (
                          <div className="text-[10px] text-emerald-500 font-mono">
                            Paid {new Date(w.paidAt).toLocaleString()}
                          </div>
                        )}
                      </div>
                    </div>

                    {w.statusHistory && w.statusHistory.length > 0 && (
                      <div className="pt-1 border-t border-zinc-200/60 dark:border-zinc-800/60">
                        <button
                          type="button"
                          onClick={() => setExpandedTimelineId(isExpanded ? null : w.id)}
                          className="text-[11px] text-zinc-500 hover:text-zinc-200 flex items-center gap-1 font-medium"
                        >
                          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          Status History ({w.statusHistory.length} updates)
                        </button>
                        {isExpanded && (
                          <div className="mt-2 space-y-1.5 pl-2 border-l-2 border-zinc-700">
                            {w.statusHistory.map((h, idx) => (
                              <div key={`${w.id}-h-${idx}`} className="text-[11px] flex flex-wrap items-center justify-between gap-2">
                                <span>
                                  <span className="font-mono uppercase font-semibold text-zinc-300">
                                    {h.status.replace('_', ' ')}
                                  </span>
                                  {h.note ? <span className="text-zinc-500"> — {h.note}</span> : null}
                                </span>
                                <span className="text-[10px] font-mono text-zinc-500">
                                  {new Date(h.timestamp).toLocaleString()}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {transactions.length > 0 && (
            <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
              <h3 className="text-xs font-bold text-zinc-500 uppercase tracking-wide">
                Recent Wallet Ledger Entries
              </h3>
              <div className="space-y-1.5 max-h-56 overflow-y-auto text-xs">
                {transactions.slice(0, 15).map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between py-1.5 border-b border-zinc-200/60 dark:border-zinc-800/60 last:border-none"
                  >
                    <div className="min-w-0 pr-3">
                      <div className="truncate">{tx.description}</div>
                      <div className="text-[10px] text-zinc-500 font-mono">
                        {new Date(tx.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className={tx.amountPaise >= 0 ? 'text-emerald-500 font-semibold' : 'text-rose-500 font-semibold'}>
                        {tx.amountPaise >= 0 ? `+${formatInr(tx.amountPaise)}` : `-${formatInr(Math.abs(tx.amountPaise))}`}
                      </div>
                      <div className="text-[10px] text-zinc-500">
                        Bal {formatInr(tx.balanceAfterPaise)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
