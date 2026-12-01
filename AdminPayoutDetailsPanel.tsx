import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Landmark,
  Pause,
  QrCode,
  Receipt,
  Search,
  ShieldCheck,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch, getMemorySessionToken, uploadWithProgress } from '../lib/api';
import type { WithdrawalRequestItem, WithdrawalStatus, WithdrawalStatusEntry } from '../types';
import { AuthImage } from './AuthImage';

export interface InspectedPayoutDetail {
  id: string;
  userId: string;
  creatorId: string;
  creatorFullName: string;
  creatorUsername: string;
  creatorName: string;
  creatorEmail: string;
  channelId: string;
  channelName: string;
  amountPaise: number;
  method: string;
  upiId: string;
  qrImageUrl: string;
  bankHolderName: string;
  bankName: string;
  branchName: string;
  bankAccountNumber: string;
  bankAccountMasked: string;
  bankIfsc: string;
  status: WithdrawalStatus;
  payoutReference: string;
  paymentProofUrl: string;
  adminNote: string;
  detailsVerifiedAt: number | null;
  detailsVerifiedBy: string | null;
  statusHistory: WithdrawalStatusEntry[];
  createdAt: number;
  updatedAt: number;
  paidAt: number | null;
}

export function getAdminWithdrawalBadge(status: WithdrawalStatus): string {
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
    default:
      return 'text-amber-500 border-amber-500/30 bg-amber-500/10';
  }
}

export function AdminPayoutDetailsPanel({
  detail,
  onClose,
  onRefreshAll,
  onStatusMsg,
  onErrorMsg,
}: {
  detail: InspectedPayoutDetail;
  onClose: () => void;
  onRefreshAll: () => Promise<void>;
  onStatusMsg: (msg: string) => void;
  onErrorMsg: (msg: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [largeQrOpen, setLargeQrOpen] = useState(false);
  const [decodedQrText, setDecodedQrText] = useState('');
  const [scanningCamera, setScanningCamera] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [utrInput, setUtrInput] = useState(detail.payoutReference || '');
  const [adminNoteInput, setAdminNoteInput] = useState('');
  const [proofUrl, setProofUrl] = useState(detail.paymentProofUrl || '');
  const [proofUploading, setProofUploading] = useState(false);
  const [proofProgress, setProofProgress] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    setUtrInput(detail.payoutReference || '');
    setProofUrl(detail.paymentProofUrl || '');
    setDecodedQrText('');
    setAdminNoteInput('');
  }, [detail.id, detail.payoutReference, detail.paymentProofUrl]);

  const stopCamera = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setScanningCamera(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  const copyValue = async (key: string, val: string) => {
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      onErrorMsg('Clipboard permission denied in this browser.');
    }
  };

  const downloadAuthenticatedFile = async (url: string, filename: string) => {
    try {
      const token = getMemorySessionToken();
      const res = await fetch(url, {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Download failed.');
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objUrl), 4000);
    } catch (err) {
      onErrorMsg(err instanceof Error ? err.message : 'Download failed.');
    }
  };

  const decodeUploadedQrImage = async () => {
    if (!detail.qrImageUrl) return;
    try {
      const token = getMemorySessionToken();
      const res = await fetch(detail.qrImageUrl, {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Could not load uploaded QR image.');
      const blob = await res.blob();
      const bmp = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      canvas.width = bmp.width;
      canvas.height = bmp.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas not supported');
      ctx.drawImage(bmp, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const result = jsQR(imgData.data, imgData.width, imgData.height);
      bmp.close();
      if (result?.data) {
        setDecodedQrText(result.data);
        onStatusMsg('UPI QR decoded cleanly from uploaded image.');
      } else {
        onErrorMsg('No readable QR code payload detected in the uploaded image.');
      }
    } catch (err) {
      onErrorMsg(err instanceof Error ? err.message : 'QR decoding failed.');
    }
  };

  const startCameraScan = async () => {
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Device camera is unavailable in this browser context. Use "Decode Uploaded QR" instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setScanningCamera(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
        const scanFrame = () => {
          const v = videoRef.current;
          const c = canvasRef.current;
          if (!v || !c || !streamRef.current) return;
          if (v.readyState >= 2 && v.videoWidth > 0) {
            c.width = v.videoWidth;
            c.height = v.videoHeight;
            const ctx = c.getContext('2d');
            if (ctx) {
              ctx.drawImage(v, 0, 0, c.width, c.height);
              const imgData = ctx.getImageData(0, 0, c.width, c.height);
              const decoded = jsQR(imgData.data, imgData.width, imgData.height);
              if (decoded?.data) {
                setDecodedQrText(decoded.data);
                stopCamera();
                onStatusMsg('Scanned QR code payload via camera.');
                return;
              }
            }
          }
          rafRef.current = requestAnimationFrame(scanFrame);
        };
        rafRef.current = requestAnimationFrame(scanFrame);
      });
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Camera access denied.');
    }
  };

  const handleProofUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProofUploading(true);
    setProofProgress(0);
    try {
      const fd = new FormData();
      fd.append('proof', file);
      const res = await uploadWithProgress<{ paymentProofUrl: string }>(
        `/api/admin/monetization/withdrawals/${encodeURIComponent(detail.id)}/proof`,
        fd,
        setProofProgress
      );
      setProofUrl(res.paymentProofUrl);
      onStatusMsg('Payment confirmation screenshot attached.');
      await onRefreshAll();
    } catch (err) {
      onErrorMsg(err instanceof Error ? err.message : 'Proof upload failed.');
    } finally {
      setProofUploading(false);
    }
  };

  const runAction = async (
    action:
      | 'verify_details'
      | 'under_review'
      | 'approve'
      | 'processing'
      | 'on_hold'
      | 'reject'
      | 'mark_paid'
  ) => {
    setBusy(true);
    try {
      await apiFetch(`/api/admin/monetization/withdrawals/${encodeURIComponent(detail.id)}/action`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          payoutReference: action === 'mark_paid' ? utrInput : undefined,
          paymentProofUrl: action === 'mark_paid' ? proofUrl : undefined,
          adminNote: adminNoteInput || undefined,
        }),
      });
      onStatusMsg(`Withdrawal ${detail.id} updated (${action.replace('_', ' ')}).`);
      await onRefreshAll();
    } catch (err) {
      onErrorMsg(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const isFinalized = detail.status === 'paid' || detail.status === 'rejected';

  return (
    <div className="p-5 rounded-2xl bg-sky-500/5 border border-sky-500/30 space-y-5 text-xs">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-sky-400">
              Admin Payout Inspection — {detail.id}
            </span>
            <span
              className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${getAdminWithdrawalBadge(detail.status)}`}
            >
              {detail.status.replace('_', ' ')}
            </span>
            {detail.detailsVerifiedAt && (
              <span className="text-emerald-500 font-semibold flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" /> Verified Details
              </span>
            )}
          </div>
          <div className="text-[11px] text-zinc-400 font-mono mt-1">
            Requested: {new Date(detail.createdAt).toLocaleString()} · Amount:{' '}
            <span className="text-emerald-400 font-bold text-sm">
              ₹{(detail.amountPaise / 100).toFixed(2)}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            stopCamera();
            onClose();
          }}
          className="px-3 py-1.5 rounded-lg border border-zinc-700 hover:bg-zinc-800 text-zinc-300 flex items-center gap-1"
        >
          <X className="w-3.5 h-3.5" /> Close Panel
        </button>
      </div>

      {/* 13+ Full Creator & Bank & UPI Inspection Fields */}
      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* Creator Identity */}
        <div className="p-3.5 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-1.5 font-mono text-[11px]">
          <div className="text-zinc-500 font-sans font-bold uppercase text-[10px] tracking-wider mb-1">
            Creator Identity
          </div>
          <div>
            <span className="text-zinc-500">Full Name:</span> {detail.creatorFullName || detail.creatorName || '—'}
          </div>
          <div>
            <span className="text-zinc-500">Username:</span> @{detail.creatorUsername || '—'}
          </div>
          <div>
            <span className="text-zinc-500">Creator ID:</span> {detail.creatorId}
          </div>
          <div>
            <span className="text-zinc-500">Channel:</span> {detail.channelName}
          </div>
          <div>
            <span className="text-zinc-500">Email:</span> {detail.creatorEmail}
          </div>
        </div>

        {/* Complete Bank Details */}
        <div className="p-3.5 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-1.5 font-mono text-[11px]">
          <div className="text-zinc-500 font-sans font-bold uppercase text-[10px] tracking-wider mb-1">
            Bank Account Details
          </div>
          <div>
            <span className="text-zinc-500">Holder Name:</span> {detail.bankHolderName || '—'}
          </div>
          <div>
            <span className="text-zinc-500">Bank Name:</span> {detail.bankName || '—'}
          </div>
          <div>
            <span className="text-zinc-500">Branch:</span> {detail.branchName || '—'}
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="truncate">
              <span className="text-zinc-500">Account No.:</span>{' '}
              <span className="font-bold text-emerald-400">
                {detail.bankAccountNumber || detail.bankAccountMasked || '—'}
              </span>
            </span>
            {detail.bankAccountNumber && (
              <button
                type="button"
                onClick={() => copyValue('acc', detail.bankAccountNumber)}
                className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 inline-flex items-center gap-1 shrink-0"
              >
                {copiedKey === 'acc' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                {copiedKey === 'acc' ? 'Copied' : 'Copy Account'}
              </button>
            )}
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>
              <span className="text-zinc-500">IFSC Code:</span>{' '}
              <span className="font-bold">{detail.bankIfsc || '—'}</span>
            </span>
            {detail.bankIfsc && (
              <button
                type="button"
                onClick={() => copyValue('ifsc', detail.bankIfsc)}
                className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 inline-flex items-center gap-1 shrink-0"
              >
                {copiedKey === 'ifsc' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                {copiedKey === 'ifsc' ? 'Copied' : 'Copy IFSC'}
              </button>
            )}
          </div>
        </div>

        {/* UPI ID + Large QR Preview + Camera/Image Scan */}
        <div className="p-3.5 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-2.5 text-[11px]">
          <div className="text-zinc-500 font-bold uppercase text-[10px] tracking-wider">
            UPI ID & QR Verification
          </div>
          <div className="flex items-center justify-between gap-2 font-mono">
            <span className="truncate">
              <span className="text-zinc-500">UPI:</span>{' '}
              <span className="font-bold text-sky-400">{detail.upiId || '—'}</span>
            </span>
            {detail.upiId && (
              <button
                type="button"
                onClick={() => copyValue('upi', detail.upiId)}
                className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 inline-flex items-center gap-1 shrink-0"
              >
                {copiedKey === 'upi' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                {copiedKey === 'upi' ? 'Copied' : 'Copy UPI ID'}
              </button>
            )}
          </div>

          {detail.qrImageUrl && (
            <div className="flex items-start gap-3">
              <AuthImage
                src={detail.qrImageUrl}
                alt="Creator UPI QR"
                className="w-24 h-24 rounded-lg object-contain bg-white border border-zinc-200 dark:border-zinc-700 shrink-0"
              />
              <div className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() => setLargeQrOpen((v) => !v)}
                  className="px-2.5 py-1 rounded-lg border border-zinc-700 hover:bg-zinc-800 inline-flex items-center gap-1 font-semibold"
                >
                  <QrCode className="w-3 h-3" />
                  {largeQrOpen ? 'Hide Large QR' : 'View UPI QR Code'}
                </button>
                <button
                  type="button"
                  onClick={decodeUploadedQrImage}
                  className="px-2.5 py-1 rounded-lg border border-sky-500/40 text-sky-400 hover:bg-sky-500/10 inline-flex items-center gap-1 font-semibold"
                >
                  <Search className="w-3 h-3" />
                  Decode QR Payload
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadAuthenticatedFile(detail.qrImageUrl, `hyper-upi-qr-${detail.id}.png`)
                  }
                  className="px-2.5 py-1 rounded-lg border border-zinc-700 hover:bg-zinc-800 inline-flex items-center gap-1 font-semibold"
                >
                  <Download className="w-3 h-3" />
                  Download QR Code
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            {!scanningCamera ? (
              <button
                type="button"
                onClick={startCameraScan}
                className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 inline-flex items-center gap-1.5 font-semibold"
              >
                <Camera className="w-3.5 h-3.5" />
                Scan QR Code (Camera)
              </button>
            ) : (
              <button
                type="button"
                onClick={stopCamera}
                className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white inline-flex items-center gap-1.5 font-semibold"
              >
                Stop Camera Scanner
              </button>
            )}
          </div>

          {cameraError && <div className="text-rose-400 text-[11px]">{cameraError}</div>}

          {scanningCamera && (
            <div className="space-y-1.5">
              <video
                ref={videoRef}
                muted
                playsInline
                className="w-full max-w-xs rounded-lg border border-zinc-700 bg-black"
              />
              <canvas ref={canvasRef} className="hidden" />
              <div className="text-[10px] text-zinc-400">Point camera at creator UPI QR code...</div>
            </div>
          )}

          {decodedQrText && (
            <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 space-y-1">
              <div className="text-[10px] text-emerald-400 font-bold uppercase">Decoded QR Payload</div>
              <div className="font-mono text-[11px] break-all text-zinc-200">{decodedQrText}</div>
              <button
                type="button"
                onClick={() => copyValue('qrdata', decodedQrText)}
                className="text-sky-400 hover:underline font-semibold inline-flex items-center gap-1"
              >
                <Copy className="w-3 h-3" /> {copiedKey === 'qrdata' ? 'Copied Payload' : 'Copy QR Link'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Large Modal Preview for Uploaded QR */}
      {largeQrOpen && detail.qrImageUrl && (
        <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 flex flex-col items-center gap-3">
          <div className="text-zinc-400 font-semibold">
            Scan Directly with Phone UPI App ({detail.creatorFullName || detail.creatorName})
          </div>
          <AuthImage
            src={detail.qrImageUrl}
            alt="Large Creator UPI QR"
            className="w-64 h-64 rounded-xl object-contain bg-white p-2"
          />
        </div>
      )}

      {/* Admin Verification, Status Lifecycle, Proof Upload & Mark as Paid */}
      {!isFinalized && (
        <div className="p-4 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => runAction('verify_details')}
              className="px-3 py-1.5 rounded-lg border border-emerald-500/40 text-emerald-500 hover:bg-emerald-500/10 font-semibold inline-flex items-center gap-1"
            >
              <ShieldCheck className="w-3.5 h-3.5" /> Verify Payment Details
            </button>
            <button
              type="button"
              disabled={busy || detail.status === 'under_review'}
              onClick={() => runAction('under_review')}
              className="px-3 py-1.5 rounded-lg border border-amber-500/40 text-amber-400 hover:bg-amber-500/10 font-semibold inline-flex items-center gap-1 disabled:opacity-40"
            >
              <Clock className="w-3.5 h-3.5" /> Under Review
            </button>
            <button
              type="button"
              disabled={busy || detail.status === 'approved'}
              onClick={() => runAction('approve')}
              className="px-3 py-1.5 rounded-lg border border-sky-500/40 text-sky-400 hover:bg-sky-500/10 font-semibold inline-flex items-center gap-1 disabled:opacity-40"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Approve Withdrawal
            </button>
            <button
              type="button"
              disabled={busy || detail.status === 'processing'}
              onClick={() => runAction('processing')}
              className="px-3 py-1.5 rounded-lg border border-indigo-400/40 text-indigo-400 hover:bg-indigo-500/10 font-semibold inline-flex items-center gap-1 disabled:opacity-40"
            >
              <Landmark className="w-3.5 h-3.5" /> Mark Processing
            </button>
            <button
              type="button"
              disabled={busy || detail.status === 'on_hold'}
              onClick={() => runAction('on_hold')}
              className="px-3 py-1.5 rounded-lg border border-orange-500/40 text-orange-400 hover:bg-orange-500/10 font-semibold inline-flex items-center gap-1 disabled:opacity-40"
            >
              <Pause className="w-3.5 h-3.5" /> Hold Withdrawal
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => runAction('reject')}
              className="px-3 py-1.5 rounded-lg border border-rose-500/40 text-rose-500 hover:bg-rose-500/10 font-semibold inline-flex items-center gap-1"
            >
              <XCircle className="w-3.5 h-3.5" /> Reject (Refund Balance)
            </button>
          </div>

          <div className="grid sm:grid-cols-12 gap-3 items-center pt-1">
            <div className="sm:col-span-4">
              <input
                type="text"
                value={utrInput}
                onChange={(e) => setUtrInput(e.target.value)}
                placeholder="Real UTR / Bank Transaction ID *"
                className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 font-mono"
              />
            </div>
            <div className="sm:col-span-4">
              <input
                type="text"
                value={adminNoteInput}
                onChange={(e) => setAdminNoteInput(e.target.value)}
                placeholder="Admin note / verification comment"
                className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
              />
            </div>
            <div className="sm:col-span-4 flex flex-wrap items-center gap-2">
              <label className="h-10 px-3 rounded-xl border border-zinc-700 hover:bg-zinc-800 cursor-pointer inline-flex items-center gap-1.5 font-semibold">
                <Upload className="w-3.5 h-3.5" />
                {proofUploading ? `${proofProgress}%` : proofUrl ? 'Replace Proof' : 'Proof Image'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handleProofUpload}
                />
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={() => runAction('mark_paid')}
                className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold"
              >
                Mark as Paid
              </button>
            </div>
          </div>

          {proofUrl && (
            <div className="flex items-center gap-3 pt-1">
              <AuthImage
                src={proofUrl}
                alt="Payment Proof"
                className="w-14 h-14 rounded-lg object-cover border border-zinc-700"
              />
              <button
                type="button"
                onClick={() => downloadAuthenticatedFile(proofUrl, `payout-proof-${detail.id}.png`)}
                className="text-sky-400 hover:underline inline-flex items-center gap-1 font-semibold"
              >
                <Receipt className="w-3.5 h-3.5" /> Download Confirmation Receipt <ExternalLink className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Full Status Timeline */}
      {detail.statusHistory && detail.statusHistory.length > 0 && (
        <div className="p-3.5 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-2">
          <div className="text-[10px] font-bold uppercase text-zinc-500 tracking-wider">
            Withdrawal Status Change History & Audit Trail
          </div>
          <div className="space-y-1.5">
            {detail.statusHistory.map((h, i) => (
              <div
                key={`${detail.id}-hist-${i}`}
                className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono"
              >
                <span>
                  <span className="uppercase font-bold text-sky-400">{h.status.replace('_', ' ')}</span>
                  <span className="text-zinc-500"> ({h.actorRole})</span>
                  {h.note ? <span className="text-zinc-300 font-sans"> — {h.note}</span> : null}
                </span>
                <span className="text-zinc-500">{new Date(h.timestamp).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminPaymentHistoryTable({
  items,
  onInspect,
}: {
  items: WithdrawalRequestItem[];
  onInspect: (id: string) => void;
}) {
  const [statusFilter, setStatusFilter] = useState<'all' | WithdrawalStatus>('all');
  const [query, setQuery] = useState('');

  const normalized = query.trim().toLowerCase();
  const filtered = items.filter((w) => {
    if (statusFilter !== 'all' && w.status !== statusFilter) return false;
    if (!normalized) return true;
    const hay = [
      w.id,
      w.userId,
      w.creatorFullName,
      w.creatorName,
      w.creatorUsername,
      w.upiId,
      w.bankIfsc,
      w.bankName,
      w.payoutReference,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(normalized);
  });

  return (
    <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-bold flex items-center gap-2">
          <Receipt className="w-4 h-4 text-sky-500" />
          Admin Payment History & Settlement Ledger ({filtered.length})
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Creator, ID, UTR, IFSC..."
            className="h-9 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | WithdrawalStatus)}
            className="h-9 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800"
          >
            <option value="all">All Statuses</option>
            <option value="paid">Paid</option>
            <option value="pending">Pending</option>
            <option value="under_review">Under Review</option>
            <option value="approved">Approved</option>
            <option value="processing">Processing</option>
            <option value="on_hold">On Hold</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="text-zinc-500">No payment records match the current filter.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500">
                <th className="py-2.5 pr-3 font-semibold">Creator</th>
                <th className="py-2.5 px-3 font-semibold text-right">Amount</th>
                <th className="py-2.5 px-3 font-semibold">Method</th>
                <th className="py-2.5 px-3 font-semibold">UPI / Bank Details</th>
                <th className="py-2.5 px-3 font-semibold">IFSC</th>
                <th className="py-2.5 px-3 font-semibold">UTR / Txn ID</th>
                <th className="py-2.5 px-3 font-semibold">Payment Date</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 pl-3 font-semibold text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800 font-mono">
              {filtered.map((w) => (
                <tr key={`hist-${w.id}`}>
                  <td className="py-2.5 pr-3 font-sans">
                    <div className="font-semibold">{w.creatorFullName || w.creatorName}</div>
                    <div className="text-[10px] text-zinc-500 font-mono">
                      @{w.creatorUsername || 'creator'} · {w.userId}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-bold tabular-nums">
                    ₹{(w.amountPaise / 100).toFixed(2)}
                  </td>
                  <td className="py-2.5 px-3 uppercase text-[11px]">{w.method.replace('_', ' ')}</td>
                  <td className="py-2.5 px-3 text-[11px] max-w-[210px] truncate">
                    {w.method === 'upi_id'
                      ? w.upiId
                      : w.method === 'bank_account'
                        ? `${w.bankName || w.bankHolderName} (${w.bankAccountMasked})`
                        : w.upiId || 'UPI QR Code'}
                  </td>
                  <td className="py-2.5 px-3 text-[11px]">{w.bankIfsc || '—'}</td>
                  <td className="py-2.5 px-3 text-[11px] text-emerald-500">
                    {w.payoutReference || '—'}
                  </td>
                  <td className="py-2.5 px-3 text-[11px] text-zinc-500">
                    {new Date(w.paidAt || w.updatedAt || w.createdAt).toLocaleString()}
                  </td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${getAdminWithdrawalBadge(w.status)}`}
                    >
                      {w.status.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="py-2.5 pl-3 text-right font-sans">
                    <button
                      type="button"
                      onClick={() => onInspect(w.id)}
                      className="text-sky-500 hover:underline font-semibold"
                    >
                      Inspect
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
