import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Ban,
  Check,
  CheckCircle2,
  Copy,
  DollarSign,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  Flag,
  Globe,
  KeyRound,
  Landmark,
  Link2,
  Lock,
  Megaphone,
  Pause,
  Play,
  Plus,
  Search,
  Shield,
  Smartphone,
  Sparkles,
  Trash2,
  Tv,
  Users,
  Video,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  apiFetch,
  formatCountdown,
  formatDuration,
  getMemorySessionToken,
  setMemorySessionToken,
  VIDEO_CATEGORIES,
} from '../lib/api';
import { buildAdSenseHeadSnippet } from '../lib/adsense';
import { PasswordInput } from './PasswordInput';
import {
  AdminPaymentHistoryTable,
  AdminPayoutDetailsPanel,
  getAdminWithdrawalBadge,
  type InspectedPayoutDetail,
} from './AdminPayoutDetailsPanel';
import type {
  AdGlobalConfig,
  AdSlotConfig,
  AdminAuditLogItem,
  AdminMonetizationOverview,
  AndroidAdsConfigResponse,
  ChannelPromotionItem,
  ReportItem,
  SavedYouTubeChannel,
  VideoItem,
  VideoPromotionItem,
  YouTubeSubscribeConfig,
} from '../types';

type AdminTab =
  | 'overview'
  | 'ads'
  | 'monetization'
  | 'link'
  | 'video-promote'
  | 'channel-promote'
  | 'youtube-subscribe'
  | 'users'
  | 'channels'
  | 'videos'
  | 'reports'
  | 'audit-logs';

function toLocalInputValue(ms: number): string {
  const d = new Date(ms);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

export function AdminPanelView({
  initialVideoPromoteId = '',
  initialTab = 'overview',
}: {
  initialVideoPromoteId?: string;
  initialTab?: AdminTab;
}) {
  const { user, refreshUser } = useAuth();
  const [tab, setTab] = useState<AdminTab>(initialVideoPromoteId ? 'video-promote' : initialTab);
  const [nowTick, setNowTick] = useState(Date.now());
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // Inline Admin Setup / Login / Reset when unauthorized
  const [bootstrapStatus, setBootstrapStatus] = useState<{
    superAdminExists: boolean;
    superAdminEmail: string;
  } | null>(null);
  const [adminMode, setAdminMode] = useState<'login' | 'setup' | 'reset'>('login');
  const [adminEmail, setAdminEmail] = useState('asarafalamt20@gmail.com');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');
  const [adminRecoveryInput, setAdminRecoveryInput] = useState('');
  const [adminNewPassword, setAdminNewPassword] = useState('');
  const [adminConfirmNewPassword, setAdminConfirmNewPassword] = useState('');
  const [issuedRecovery, setIssuedRecovery] = useState('');
  const [copiedRecovery, setCopiedRecovery] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  // Users, Channels, Videos, Reports, Audit Logs
  const [userQuery, setUserQuery] = useState('');
  const [users, setUsers] = useState<Array<Record<string, unknown>>>([]);
  const [channelQuery, setChannelQuery] = useState('');
  const [channels, setChannels] = useState<Array<Record<string, unknown>>>([]);
  const [videoQuery, setVideoQuery] = useState('');
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogItem[]>([]);

  // Detail modal
  const [inspectModal, setInspectModal] = useState<
    | { kind: 'user'; data: Record<string, unknown> }
    | { kind: 'channel'; data: Record<string, unknown> }
    | { kind: 'video'; data: VideoItem }
    | null
  >(null);

  // Add Video by Link
  const [linkUrl, setLinkUrl] = useState('');
  const [inspected, setInspected] = useState<{
    provider: string;
    externalVideoId: string;
    embedUrl: string;
    videoUrl: string;
    rawTitle: string;
    rawAuthor: string;
    rawDescription: string;
    originalTitle?: string;
    originalDescription?: string;
    originalLanguage?: string;
    providerCategory?: string;
    originalCategory?: string;
    detectedCategory?: string;
    providerKeywords?: string[];
    originalTags?: string[];
    autoTags?: string[];
    thumbnailUrl: string;
    originalThumbnailUrl?: string;
    durationSeconds: number;
    isShort: boolean;
    orientation: 'landscape' | 'portrait';
    youtubeApiConfigured?: boolean;
    metadataSource?: string;
    availability?: {
      title: boolean;
      description: boolean;
      tags: boolean;
      category: boolean;
      thumbnail: boolean;
    };
    metadataNotice?: string;
  } | null>(null);
  const [linkTitle, setLinkTitle] = useState('');
  const [linkDesc, setLinkDesc] = useState('');
  const [linkOrigDesc, setLinkOrigDesc] = useState('');
  const [linkOrigLang, setLinkOrigLang] = useState('');
  const [linkAiDesc, setLinkAiDesc] = useState('');
  const [linkAiLang, setLinkAiLang] = useState<'Original' | 'Hindi' | 'English' | 'Hinglish'>('Original');
  const [linkCategory, setLinkCategory] = useState('General');
  const [linkTagsList, setLinkTagsList] = useState<string[]>([]);
  const [linkTagDraft, setLinkTagDraft] = useState('');
  const [editingTagIdx, setEditingTagIdx] = useState<number | null>(null);
  const [editingTagVal, setEditingTagVal] = useState('');
  const [linkThumb, setLinkThumb] = useState('');
  const [linkDuration, setLinkDuration] = useState(0);
  const [pubHome, setPubHome] = useState(true);
  const [pubShorts, setPubShorts] = useState(false);
  const [pubAll, setPubAll] = useState(true);
  const [pubDiscover, setPubDiscover] = useState(true);
  const [linkDownloads, setLinkDownloads] = useState(false);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [tagsLoading, setTagsLoading] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);

  // Video ID Promote
  const [promoVideoId, setPromoVideoId] = useState(initialVideoPromoteId);
  const [previewVideo, setPreviewVideo] = useState<VideoItem | null>(null);
  const [promoPlacement, setPromoPlacement] = useState<
    'home_top' | 'shorts_top' | 'both_home_and_shorts' | 'discover_top' | 'category_top'
  >('both_home_and_shorts');
  const [promoCategoryTarget, setPromoCategoryTarget] = useState('');
  const [promoPriority, setPromoPriority] = useState(100);
  const [promoStart, setPromoStart] = useState(() => toLocalInputValue(Date.now()));
  const [promoDays, setPromoDays] = useState(1);
  const [promoHours, setPromoHours] = useState(0);
  const [promoEnd, setPromoEnd] = useState(() =>
    toLocalInputValue(Date.now() + 24 * 3600 * 1000)
  );
  const [videoPromotions, setVideoPromotions] = useState<VideoPromotionItem[]>([]);

  // Channel Promote
  const [chPromoSearch, setChPromoSearch] = useState('');
  const [chPromoResults, setChPromoResults] = useState<Array<Record<string, unknown>>>([]);
  const [selectedChannelId, setSelectedChannelId] = useState('');
  const [chPlacement, setChPlacement] = useState<
    'home_recommendations' | 'discover' | 'channel_recommendations'
  >('home_recommendations');
  const [chPriority, setChPriority] = useState(100);
  const [chStart, setChStart] = useState(() => toLocalInputValue(Date.now()));
  const [chDays, setChDays] = useState(1);
  const [chHours, setChHours] = useState(0);
  const [channelPromotions, setChannelPromotions] = useState<ChannelPromotionItem[]>([]);

  // YouTube Direct Subscribe
  const [ytChannels, setYtChannels] = useState<SavedYouTubeChannel[]>([]);
  const [ytInput, setYtInput] = useState('');
  const [ytName, setYtName] = useState('');
  const [ytAssignChannelId, setYtAssignChannelId] = useState('');
  const [ytAssignChannelInput, setYtAssignChannelInput] = useState('');
  const [ytAssignChannelName, setYtAssignChannelName] = useState('');
  const [ytAssignVideoId, setYtAssignVideoId] = useState('');
  const [ytAssignVideoInput, setYtAssignVideoInput] = useState('');
  const [ytAssignVideoName, setYtAssignVideoName] = useState('');

  // Advertisement Management (Future-Ready AdSense & AdMob)
  const [adsGlobal, setAdsGlobal] = useState<AdGlobalConfig | null>(null);
  const [adsSlots, setAdsSlots] = useState<AdSlotConfig[]>([]);
  const [adsTxtPreview, setAdsTxtPreview] = useState('');
  const [androidSdkPreview, setAndroidSdkPreview] = useState<AndroidAdsConfigResponse | null>(null);
  const [adsSlotEdits, setAdsSlotEdits] = useState<
    Record<string, { adUnitId: string; placement: string; format: string; notes: string }>
  >({});
  const [adsPlatformView, setAdsPlatformView] = useState<'website' | 'android'>('website');
  const [adsPreviewSlotKey, setAdsPreviewSlotKey] = useState<string>('home_top');
  const [adsBusy, setAdsBusy] = useState(false);
  const [copiedHeadSnippet, setCopiedHeadSnippet] = useState(false);

  // Creator Monetization & Payout Ledger
  const [monOverview, setMonOverview] = useState<AdminMonetizationOverview | null>(null);
  const [monBusy, setMonBusy] = useState(false);
  const [monPolicyDraft, setMonPolicyDraft] = useState({
    creatorSharePercent: 70,
    minWithdrawalRupees: '500',
    minSubscribersRequired: 0,
    minViewsRequired: 0,
    minVideosRequired: 1,
    autoApproveEligible: false,
  });
  const [revVideoId, setRevVideoId] = useState('');
  const [revGrossRupees, setRevGrossRupees] = useState('');
  const [revPeriodMonth, setRevPeriodMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [revConfirmNow, setRevConfirmNow] = useState(false);
  const [revNotes, setRevNotes] = useState('');
  const [utrDrafts, setUtrDrafts] = useState<Record<string, string>>({});
  const [payoutInspect, setPayoutInspect] = useState<InspectedPayoutDetail | null>(null);

  const isAdmin = Boolean(user && (user.adminRole === 'super_admin' || user.adminRole === 'admin'));

  useEffect(() => {
    const t = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (initialVideoPromoteId) {
      setPromoVideoId(initialVideoPromoteId);
      setTab('video-promote');
    }
  }, [initialVideoPromoteId]);

  useEffect(() => {
    if (!isAdmin) {
      apiFetch<{ superAdminExists: boolean; superAdminEmail: string }>(
        '/api/auth/admin-bootstrap-status'
      )
        .then((res) => {
          setBootstrapStatus(res);
          setAdminEmail(res.superAdminEmail);
          if (!res.superAdminExists) {
            setAdminMode('setup');
          } else {
            setAdminMode('login');
          }
        })
        .catch(() => {});
    }
  }, [isAdmin]);

  const syncEndFromDuration = (startVal: string, days: number, hours: number) => {
    const startMs = new Date(startVal).getTime();
    if (Number.isNaN(startMs)) return;
    const endMs = startMs + (days * 24 + hours) * 3600 * 1000;
    setPromoEnd(toLocalInputValue(endMs));
  };

  const syncDurationFromEnd = (startVal: string, endVal: string) => {
    const startMs = new Date(startVal).getTime();
    const endMs = new Date(endVal).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) return;
    const totalHours = Math.max(1, Math.round((endMs - startMs) / (3600 * 1000)));
    setPromoDays(Math.floor(totalHours / 24));
    setPromoHours(totalHours % 24);
  };

  const loadOverview = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const res = await apiFetch<{ counts: Record<string, number> }>('/api/admin/overview');
      setCounts(res.counts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin overview.');
    }
  }, [isAdmin]);

  const loadVideoPromos = useCallback(async () => {
    if (!isAdmin) return;
    const res = await apiFetch<{ promotions: VideoPromotionItem[] }>('/api/admin/video-promotions');
    setVideoPromotions(res.promotions);
  }, [isAdmin]);

  const loadChannelPromos = useCallback(async () => {
    if (!isAdmin) return;
    const res = await apiFetch<{ promotions: ChannelPromotionItem[] }>(
      '/api/admin/channel-promotions'
    );
    setChannelPromotions(res.promotions);
  }, [isAdmin]);

  const loadUsers = useCallback(async () => {
    if (!isAdmin) return;
    const res = await apiFetch<{ users: Array<Record<string, unknown>> }>(
      `/api/admin/users?q=${encodeURIComponent(userQuery)}`
    );
    setUsers(res.users);
  }, [isAdmin, userQuery]);

  const loadChannels = useCallback(async () => {
    if (!isAdmin) return;
    const res = await apiFetch<{ channels: Array<Record<string, unknown>> }>(
      `/api/admin/channels?q=${encodeURIComponent(channelQuery)}`
    );
    setChannels(res.channels);
  }, [isAdmin, channelQuery]);

  const loadVideos = useCallback(async () => {
    if (!isAdmin) return;
    const res = await apiFetch<{ videos: VideoItem[] }>(
      `/api/admin/videos?q=${encodeURIComponent(videoQuery)}`
    );
    setVideos(res.videos);
  }, [isAdmin, videoQuery]);

  const loadReports = useCallback(async () => {
    if (!isAdmin) return;
    const res = await apiFetch<{ reports: ReportItem[] }>('/api/admin/reports');
    setReports(res.reports);
  }, [isAdmin]);

  const loadAuditLogs = useCallback(async () => {
    if (!isAdmin) return;
    const res = await apiFetch<{ logs: AdminAuditLogItem[] }>('/api/admin/audit-logs');
    setAuditLogs(res.logs);
  }, [isAdmin]);

  const loadYouTubeSubscribeData = useCallback(async () => {
    if (!isAdmin) return;
    const [ytRes, chRes, vidRes] = await Promise.all([
      apiFetch<{ channels: SavedYouTubeChannel[] }>('/api/admin/youtube-channels'),
      apiFetch<{ channels: Array<Record<string, unknown>> }>('/api/admin/channels?q='),
      apiFetch<{ videos: VideoItem[] }>('/api/admin/videos?q='),
    ]);
    setYtChannels(ytRes.channels);
    setChannels(chRes.channels);
    setVideos(vidRes.videos);
  }, [isAdmin]);

  const loadAdsAdmin = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const res = await apiFetch<{
        global: AdGlobalConfig;
        slots: AdSlotConfig[];
        adsTxtPreview: string;
        androidConfig: AndroidAdsConfigResponse;
      }>('/api/admin/ads');
      setAdsGlobal(res.global);
      setAdsSlots(res.slots);
      setAdsTxtPreview(res.adsTxtPreview);
      setAndroidSdkPreview(res.androidConfig);
      const edits: Record<
        string,
        { adUnitId: string; placement: string; format: string; notes: string }
      > = {};
      for (const s of res.slots) {
        edits[s.slotKey] = {
          adUnitId: s.adUnitId,
          placement: s.placement,
          format: s.format,
          notes: s.notes,
        };
      }
      setAdsSlotEdits(edits);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load advertisement settings.');
    }
  }, [isAdmin]);

  const loadMonetizationAdmin = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const res = await apiFetch<AdminMonetizationOverview>('/api/admin/monetization/overview');
      setMonOverview(res);
      setMonPolicyDraft({
        creatorSharePercent: res.settings.creatorSharePercent,
        minWithdrawalRupees: (res.settings.minWithdrawalPaise / 100).toFixed(2),
        minSubscribersRequired: res.settings.minSubscribersRequired,
        minViewsRequired: res.settings.minViewsRequired,
        minVideosRequired: res.settings.minVideosRequired,
        autoApproveEligible: res.settings.autoApproveEligible,
      });
      if (!revVideoId && res.monetizableVideos.length > 0) {
        setRevVideoId(res.monetizableVideos[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load monetization overview.');
    }
  }, [isAdmin, revVideoId]);

  useEffect(() => {
    if (!isAdmin) return;
    loadOverview();
    if (tab === 'ads') loadAdsAdmin();
    if (tab === 'monetization') loadMonetizationAdmin();
    if (tab === 'video-promote') loadVideoPromos();
    if (tab === 'channel-promote') loadChannelPromos();
    if (tab === 'youtube-subscribe') loadYouTubeSubscribeData();
    if (tab === 'users') loadUsers();
    if (tab === 'channels') loadChannels();
    if (tab === 'videos') loadVideos();
    if (tab === 'reports') loadReports();
    if (tab === 'audit-logs') loadAuditLogs();
  }, [
    isAdmin,
    tab,
    loadOverview,
    loadAdsAdmin,
    loadMonetizationAdmin,
    loadVideoPromos,
    loadChannelPromos,
    loadYouTubeSubscribeData,
    loadUsers,
    loadChannels,
    loadVideos,
    loadReports,
    loadAuditLogs,
  ]);

  useEffect(() => {
    if (!isAdmin || !promoVideoId.trim()) {
      setPreviewVideo(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await apiFetch<{ video: VideoItem }>(
          `/api/videos/${encodeURIComponent(promoVideoId.trim())}`
        );
        setPreviewVideo(res.video);
      } catch {
        setPreviewVideo(null);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [promoVideoId, isAdmin]);

  if (!user || !isAdmin) {
    const targetAdminEmail = bootstrapStatus?.superAdminEmail || 'asarafalamt20@gmail.com';
    return (
      <div className="max-w-md mx-auto py-10">
        <div className="p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-lg space-y-5">
          <div className="text-center space-y-2">
            <Shield className="w-10 h-10 text-rose-500 mx-auto" />
            <h2 className="text-xl font-bold">
              {adminMode === 'setup'
                ? 'First-Time Super Admin Setup'
                : adminMode === 'reset'
                  ? 'Reset Admin Password'
                  : 'Authorized Administrator Login'}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {adminMode === 'setup'
                ? `Create the hashed password for Super Admin (${targetAdminEmail}). Passwords are never hardcoded.`
                : 'Backend-verified Super Admin & Admin access only. Normal users cannot open Admin controls.'}
            </p>
          </div>

          {user && !isAdmin && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-600 dark:text-amber-400">
              Signed in as <span className="font-mono">{user.email}</span> (standard user). Sign in with an authorized administrator account below.
            </div>
          )}

          {authError && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-500">
              {authError}
            </div>
          )}

          {issuedRecovery ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-2">
                <div className="text-xs text-zinc-500">Save Your Admin Recovery Backup Code</div>
                <div className="flex items-center justify-between gap-2">
                  <code className="font-mono text-sm font-bold text-rose-500">{issuedRecovery}</code>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(issuedRecovery);
                      setCopiedRecovery(true);
                      setTimeout(() => setCopiedRecovery(false), 2000);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-xs flex items-center gap-1"
                  >
                    {copiedRecovery ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedRecovery ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  setIssuedRecovery('');
                  if (adminMode === 'reset') {
                    setAdminMode('login');
                  } else {
                    await refreshUser();
                  }
                }}
                className="w-full h-11 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
              >
                {adminMode === 'reset' ? 'Continue to Admin Sign In' : 'Enter Admin Console'}
              </button>
            </div>
          ) : adminMode === 'setup' ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setAuthError('');
                if (adminPassword !== adminConfirmPassword) {
                  setAuthError('Passwords do not match. Please enter the same password twice.');
                  return;
                }
                setAuthBusy(true);
                try {
                  const res = await apiFetch<{ recoveryCode: string; sessionToken?: string }>(
                    '/api/auth/admin-setup',
                    {
                      method: 'POST',
                      body: JSON.stringify({ password: adminPassword }),
                    }
                  );
                  if (res.sessionToken) setMemorySessionToken(res.sessionToken, true);
                  setAdminPassword('');
                  setAdminConfirmPassword('');
                  setIssuedRecovery(res.recoveryCode);
                } catch (err) {
                  setAuthError(err instanceof Error ? err.message : 'Admin setup failed.');
                } finally {
                  setAuthBusy(false);
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs text-zinc-500 mb-1">Super Admin Email</label>
                <input
                  type="email"
                  disabled
                  value={targetAdminEmail}
                  className="w-full h-10 px-3 rounded-xl bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-mono opacity-80"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-500 mb-1">Set Super Admin Password (min 8 chars)</label>
                <PasswordInput
                  required
                  minLength={8}
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Choose a strong password"
                  leftIcon={<Lock className="w-4 h-4" />}
                  className="w-full h-10 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-500 mb-1">Confirm Super Admin Password</label>
                <PasswordInput
                  required
                  minLength={8}
                  value={adminConfirmPassword}
                  onChange={(e) => setAdminConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  leftIcon={<Lock className="w-4 h-4" />}
                  className="w-full h-10 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={authBusy}
                className="w-full h-11 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold"
              >
                {authBusy ? 'Creating Super Admin...' : 'Initialize Super Admin Account'}
              </button>
            </form>
          ) : adminMode === 'reset' ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setAuthError('');
                if (adminNewPassword !== adminConfirmNewPassword) {
                  setAuthError('New passwords do not match. Please enter the same password twice.');
                  return;
                }
                setAuthBusy(true);
                try {
                  const res = await apiFetch<{ newRecoveryCode: string }>('/api/auth/reset-password', {
                    method: 'POST',
                    body: JSON.stringify({
                      email: adminEmail,
                      recoveryCode: adminRecoveryInput,
                      newPassword: adminNewPassword,
                    }),
                  });
                  setAdminRecoveryInput('');
                  setAdminNewPassword('');
                  setAdminConfirmNewPassword('');
                  setIssuedRecovery(res.newRecoveryCode);
                } catch (err) {
                  setAuthError(err instanceof Error ? err.message : 'Password reset failed.');
                } finally {
                  setAuthBusy(false);
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs text-zinc-500 mb-1">Admin Email</label>
                <input
                  type="email"
                  required
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-500 mb-1">Recovery Code</label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={adminRecoveryInput}
                    onChange={(e) => setAdminRecoveryInput(e.target.value)}
                    placeholder="REC-XXXX-XXXX"
                    className="w-full h-10 pl-9 pr-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-zinc-500 mb-1">New Password (min 8 chars)</label>
                <PasswordInput
                  required
                  minLength={8}
                  value={adminNewPassword}
                  onChange={(e) => setAdminNewPassword(e.target.value)}
                  placeholder="Enter new password"
                  leftIcon={<Lock className="w-4 h-4" />}
                  className="w-full h-10 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-500 mb-1">Confirm New Password</label>
                <PasswordInput
                  required
                  minLength={8}
                  value={adminConfirmNewPassword}
                  onChange={(e) => setAdminConfirmNewPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  leftIcon={<Lock className="w-4 h-4" />}
                  className="w-full h-10 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={authBusy}
                className="w-full h-11 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
              >
                {authBusy ? 'Resetting...' : 'Reset Admin Password'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthError('');
                  setAdminMode('login');
                }}
                className="w-full text-xs text-zinc-500 hover:underline"
              >
                Back to Admin Sign In
              </button>
            </form>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setAuthError('');
                setAuthBusy(true);
                try {
                  const res = await apiFetch<{
                    sessionToken?: string;
                    user?: { adminRole?: string | null };
                  }>('/api/auth/login', {
                    method: 'POST',
                    body: JSON.stringify({ email: adminEmail, password: adminPassword }),
                  });
                  if (res.sessionToken) setMemorySessionToken(res.sessionToken, true);
                  setAdminPassword('');
                  await refreshUser();
                  if (
                    res.user?.adminRole !== 'super_admin' &&
                    res.user?.adminRole !== 'admin'
                  ) {
                    setAuthError(
                      'Signed in, but this account does not have administrator privileges.'
                    );
                  }
                } catch (err) {
                  setAuthError(err instanceof Error ? err.message : 'Admin login failed.');
                } finally {
                  setAuthBusy(false);
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs text-zinc-500 mb-1">Administrator Email</label>
                <input
                  type="email"
                  required
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-500 mb-1">Password</label>
                <PasswordInput
                  required
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Enter admin password"
                  leftIcon={<Lock className="w-4 h-4" />}
                  className="w-full h-10 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={authBusy}
                className="w-full h-11 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold"
              >
                {authBusy ? 'Verifying...' : 'Sign In to Admin Console'}
              </button>
              <div className="flex justify-between text-xs text-zinc-500 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setAuthError('');
                    setAdminMode('reset');
                  }}
                  className="hover:underline"
                >
                  Forgot Admin Password?
                </button>
                {bootstrapStatus && !bootstrapStatus.superAdminExists && (
                  <button
                    type="button"
                    onClick={() => {
                      setAuthError('');
                      setAdminMode('setup');
                    }}
                    className="text-rose-500 hover:underline"
                  >
                    First-Time Setup
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  const mergeDeduplicatedTags = (incoming: string[], base: string[] = []): string[] => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of [...base, ...incoming]) {
      const cleaned = raw.replace(/^#+/, '').trim();
      const key = cleaned.toLowerCase();
      if (cleaned.length >= 2 && !seen.has(key)) {
        seen.add(key);
        out.push(cleaned);
      }
    }
    return out;
  };

  const handleInspectLink = async () => {
    if (!linkUrl.trim()) return;
    setInspectLoading(true);
    setError('');
    setStatusMsg('');
    try {
      const res = await apiFetch<{
        provider: string;
        externalVideoId: string;
        embedUrl: string;
        videoUrl: string;
        rawTitle: string;
        rawAuthor: string;
        rawDescription: string;
        originalTitle?: string;
        originalDescription?: string;
        originalLanguage?: string;
        providerCategory?: string;
        originalCategory?: string;
        detectedCategory?: string;
        providerKeywords?: string[];
        originalTags?: string[];
        autoTags?: string[];
        thumbnailUrl: string;
        originalThumbnailUrl?: string;
        durationSeconds: number;
        isShort: boolean;
        orientation: 'landscape' | 'portrait';
        youtubeApiConfigured?: boolean;
        metadataSource?: string;
        availability?: {
          title: boolean;
          description: boolean;
          tags: boolean;
          category: boolean;
          thumbnail: boolean;
        };
        metadataNotice?: string;
      }>('/api/admin/import-link/inspect', {
        method: 'POST',
        body: JSON.stringify({ url: linkUrl }),
      });
      setInspected(res);
      setLinkTitle(res.originalTitle || res.rawTitle || '');
      // Always keep original description intact in its original language without translation or fabrication
      const origDesc = res.originalDescription ?? res.rawDescription ?? '';
      setLinkOrigDesc(origDesc);
      setLinkDesc(origDesc);
      setLinkOrigLang(res.originalLanguage || 'Unknown');
      setLinkAiDesc('');
      setLinkCategory(res.detectedCategory || 'General');
      setLinkTagsList(mergeDeduplicatedTags(res.originalTags || res.autoTags || []));
      setLinkThumb(res.originalThumbnailUrl || res.thumbnailUrl || '');
      setLinkDuration(res.durationSeconds || 0);
      setPubShorts(res.isShort);
      setLinkDownloads(res.provider === 'direct');
      setStatusMsg(
        res.metadataNotice ||
          `Official metadata loaded (${res.originalLanguage || 'Detected'}). Original details preserved.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to inspect URL.');
    } finally {
      setInspectLoading(false);
    }
  };

  const handleAutoGenerateTags = async (useAi: boolean) => {
    setTagsLoading(true);
    setError('');
    try {
      const res = await apiFetch<{
        tags: string[];
        language: string;
        detectedCategory: string;
      }>('/api/admin/import-link/generate-tags', {
        method: 'POST',
        body: JSON.stringify({
          url: linkUrl,
          provider: inspected?.provider || 'external',
          title: linkTitle || inspected?.rawTitle,
          description: linkDesc || linkOrigDesc || inspected?.rawDescription,
          category: linkCategory,
          channelName: inspected?.rawAuthor,
          providerKeywords: inspected?.providerKeywords || [],
          useAi,
        }),
      });
      setLinkTagsList((prev) => mergeDeduplicatedTags(res.tags, prev));
      if (!linkOrigLang && res.language) setLinkOrigLang(res.language);
      setStatusMsg(`Generated ${res.tags.length} relevant tags (${res.language}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate tags.');
    } finally {
      setTagsLoading(false);
    }
  };

  const handleAiSuggest = async () => {
    if (!linkUrl) return;
    setAiLoading(true);
    setError('');
    try {
      const res = await apiFetch<{
        suggestion: {
          title: string;
          description: string;
          language: string;
          hashtags: string[];
          category: string;
        };
      }>('/api/admin/import-link/ai-suggest', {
        method: 'POST',
        body: JSON.stringify({
          url: linkUrl,
          provider: inspected?.provider || 'external',
          rawTitle: linkTitle || inspected?.rawTitle,
          rawAuthor: inspected?.rawAuthor,
          rawDescription: linkOrigDesc || linkDesc || inspected?.rawDescription,
          originalLanguage: linkOrigLang,
          targetLanguage: linkAiLang,
        }),
      });
      if (!linkTitle.trim()) setLinkTitle(res.suggestion.title);
      // Store AI description separately so Original Description is NEVER overwritten without Admin consent
      setLinkAiDesc(res.suggestion.description);
      if (res.suggestion.category) setLinkCategory(res.suggestion.category);
      setLinkTagsList((prev) => mergeDeduplicatedTags(res.suggestion.hashtags, prev));
      setStatusMsg(
        `AI generated ${res.suggestion.language} description & tags separately. Original Description kept intact — click "Use AI Description" if desired.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI suggestion failed.');
    } finally {
      setAiLoading(false);
    }
  };

  const addDraftTag = () => {
    const parts = linkTagDraft
      .split(',')
      .map((s) => s.replace(/^#+/, '').trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    setLinkTagsList((prev) => mergeDeduplicatedTags(parts, prev));
    setLinkTagDraft('');
  };

  const handlePublishLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatusMsg('');
    try {
      const res = await apiFetch<{ video: VideoItem }>('/api/admin/import-link/publish', {
        method: 'POST',
        body: JSON.stringify({
          url: linkUrl,
          title: linkTitle,
          description: linkDesc,
          originalTitle: inspected?.originalTitle || inspected?.rawTitle || linkTitle,
          originalDescription: inspected?.originalDescription ?? linkOrigDesc,
          originalLanguage: linkOrigLang,
          originalTags: inspected?.originalTags || [],
          originalCategory: inspected?.originalCategory || inspected?.providerCategory || '',
          originalThumbnailUrl: inspected?.originalThumbnailUrl || inspected?.thumbnailUrl || linkThumb,
          metadataSource: inspected?.metadataSource || '',
          aiGeneratedDescription: linkAiDesc,
          category: linkCategory,
          hashtags: linkTagsList,
          thumbnailUrl: linkThumb,
          durationSeconds: Number(linkDuration || 0),
          orientation: inspected?.orientation || (pubShorts ? 'portrait' : 'landscape'),
          publishHome: pubHome,
          publishShorts: pubShorts,
          publishAll: pubAll,
          publishDiscover: pubDiscover,
          downloadsEnabled: linkDownloads,
        }),
      });
      setStatusMsg(`Published video ${res.video.id} ("${res.video.title}").`);
      setLinkUrl('');
      setInspected(null);
      setLinkTitle('');
      setLinkDesc('');
      setLinkOrigDesc('');
      setLinkOrigLang('');
      setLinkAiDesc('');
      setLinkTagsList([]);
      setLinkTagDraft('');
      setLinkThumb('');
      setLinkDuration(0);
      loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish link.');
    }
  };

  const togglePublishFlag = async (
    v: VideoItem,
    field: 'publishHome' | 'publishShorts' | 'publishAll' | 'publishDiscover'
  ) => {
    await apiFetch(`/api/videos/${encodeURIComponent(v.id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ [field]: !v[field] }),
    });
    loadVideos();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <Shield className="w-5 h-5 text-rose-500" />
            HYPER Admin Console
          </h1>
          <p className="text-xs text-zinc-500">
            Signed in as {user.email} ({user.adminRole})
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            ['overview', 'Overview'],
            ['ads', 'Advertisements'],
            ['monetization', 'Monetization & Payouts'],
            ['link', 'Add Video by Link'],
            ['video-promote', 'Video ID Promote'],
            ['channel-promote', 'Channel Promote'],
            ['youtube-subscribe', 'YouTube Subscribe'],
            ['users', 'Users'],
            ['channels', 'Channels'],
            ['videos', 'Videos & Publish Control'],
            ['reports', 'Reports'],
            ['audit-logs', 'Audit Log'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setTab(id);
              setError('');
              setStatusMsg('');
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              tab === id
                ? 'bg-rose-600 text-white'
                : 'bg-zinc-200/70 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {statusMsg && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-500">
          {statusMsg}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-500">
          {error}
        </div>
      )}

      {/* OVERVIEW */}
      {tab === 'overview' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            ['Real Users', counts.users ?? 0],
            ['Channels', counts.channels ?? 0],
            ['Videos', counts.videos ?? 0],
            ['Shorts', counts.shorts ?? 0],
            ['Active Video Promos', counts.activeVideoPromos ?? 0],
            ['Active Channel Promos', counts.activeChannelPromos ?? 0],
            ['Pending Reports', counts.pendingReports ?? 0],
          ].map(([label, val]) => (
            <div
              key={String(label)}
              className="p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
            >
              <div className="text-xs text-zinc-500">{label}</div>
              <div className="text-2xl font-bold mt-1 font-mono tabular-nums">{val}</div>
            </div>
          ))}
        </div>
      )}

      {/* ADVERTISEMENTS (FUTURE-READY GOOGLE ADSENSE & ADMOB) */}
      {tab === 'ads' && adsGlobal && (
        <div className="space-y-6">
          {/* Top Master Controls & Status */}
          <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <Megaphone className="w-4 h-4 text-rose-500" />
                  Advertisement Infrastructure (AdSense + AdMob)
                </h2>
                <p className="text-xs text-zinc-500 mt-1">
                  Future-ready system. Real Google Ads stay off until account approval and Ad Unit IDs are configured.
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
                <span className={adsGlobal.canLoadRealAdSense ? 'text-emerald-500 font-semibold' : 'text-amber-500 font-semibold'}>
                  Web AdSense: {adsGlobal.canLoadRealAdSense ? 'LIVE' : 'FUTURE-READY'}
                </span>
                <span className="text-zinc-400">/</span>
                <span className={adsGlobal.canLoadRealAdMob ? 'text-emerald-500 font-semibold' : 'text-amber-500 font-semibold'}>
                  Android AdMob: {adsGlobal.canLoadRealAdMob ? 'LIVE' : adsGlobal.admobTestMode ? 'TEST MODE' : 'FUTURE-READY'}
                </span>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <button
                type="button"
                disabled={adsBusy}
                onClick={async () => {
                  setAdsBusy(true);
                  setError('');
                  setStatusMsg('');
                  try {
                    const res = await apiFetch<{
                      global: AdGlobalConfig;
                      slots: AdSlotConfig[];
                      adsTxtPreview: string;
                      androidConfig: AndroidAdsConfigResponse;
                    }>('/api/admin/ads/global', {
                      method: 'PATCH',
                      body: JSON.stringify({ adsMasterEnabled: !adsGlobal.adsMasterEnabled }),
                    });
                    setAdsGlobal(res.global);
                    setAdsSlots(res.slots);
                    setAdsTxtPreview(res.adsTxtPreview);
                    setAndroidSdkPreview(res.androidConfig);
                    window.dispatchEvent(new Event('hyper:ads-updated'));
                    setStatusMsg(
                      res.global.adsMasterEnabled
                        ? 'Advertisement system enabled across HYPER.'
                        : 'All advertisement slots collapsed (0px space).'
                    );
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Failed to toggle master ads.');
                  } finally {
                    setAdsBusy(false);
                  }
                }}
                className={`p-3.5 rounded-xl border text-left transition-colors ${
                  adsGlobal.adsMasterEnabled
                    ? 'border-emerald-500/40 bg-emerald-500/5'
                    : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950'
                }`}
              >
                <div className="text-zinc-500">Master Ads System</div>
                <div className="text-sm font-bold mt-0.5">
                  {adsGlobal.adsMasterEnabled ? 'Enabled' : 'Disabled'}
                </div>
              </button>

              <button
                type="button"
                disabled={adsBusy}
                onClick={async () => {
                  setAdsBusy(true);
                  setError('');
                  try {
                    const res = await apiFetch<{
                      global: AdGlobalConfig;
                      slots: AdSlotConfig[];
                      adsTxtPreview: string;
                      androidConfig: AndroidAdsConfigResponse;
                    }>('/api/admin/ads/global', {
                      method: 'PATCH',
                      body: JSON.stringify({ showPlaceholders: !adsGlobal.showPlaceholders }),
                    });
                    setAdsGlobal(res.global);
                    setAdsSlots(res.slots);
                    setAdsTxtPreview(res.adsTxtPreview);
                    setAndroidSdkPreview(res.androidConfig);
                    window.dispatchEvent(new Event('hyper:ads-updated'));
                    setStatusMsg(
                      res.global.showPlaceholders
                        ? 'Clean Advertisement placeholders visible until AdSense approval.'
                        : 'Placeholders hidden (slots collapse until real AdSense ads are live).'
                    );
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Failed to update placeholders.');
                  } finally {
                    setAdsBusy(false);
                  }
                }}
                className={`p-3.5 rounded-xl border text-left transition-colors ${
                  adsGlobal.showPlaceholders
                    ? 'border-sky-500/40 bg-sky-500/5'
                    : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950'
                }`}
              >
                <div className="text-zinc-500">Placeholder Preview Mode</div>
                <div className="text-sm font-bold mt-0.5">
                  {adsGlobal.showPlaceholders ? 'Showing Labels' : 'Collapsed Empty'}
                </div>
              </button>

              {(() => {
                const homeTop = adsSlots.find((s) => s.slotKey === 'home_top');
                if (!homeTop) return null;
                return (
                  <button
                    type="button"
                    disabled={adsBusy}
                    onClick={async () => {
                      setAdsBusy(true);
                      setError('');
                      try {
                        const res = await apiFetch<{
                          global: AdGlobalConfig;
                          slots: AdSlotConfig[];
                          androidConfig: AndroidAdsConfigResponse;
                        }>('/api/admin/ads/slots/home_top', {
                          method: 'PATCH',
                          body: JSON.stringify({ enabled: !homeTop.enabled }),
                        });
                        setAdsGlobal(res.global);
                        setAdsSlots(res.slots);
                        setAndroidSdkPreview(res.androidConfig);
                        window.dispatchEvent(new Event('hyper:ads-updated'));
                        setStatusMsg(
                          !homeTop.enabled
                            ? 'Home Top Advertisement enabled at Position #1.'
                            : 'Home Top Advertisement disabled (0px gap).'
                        );
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'Failed to toggle Home Top Ad.');
                      } finally {
                        setAdsBusy(false);
                      }
                    }}
                    className={`p-3.5 rounded-xl border text-left transition-colors ${
                      homeTop.enabled
                        ? 'border-rose-500/40 bg-rose-500/5'
                        : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950'
                    }`}
                  >
                    <div className="text-zinc-500">Home Top Ad (Pos #1)</div>
                    <div className="text-sm font-bold mt-0.5">
                      {homeTop.enabled ? 'Active Top Slot' : 'Disabled'}
                    </div>
                  </button>
                );
              })()}

              <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950">
                <div className="text-zinc-500">Configured Slots</div>
                <div className="text-sm font-bold mt-0.5 font-mono tabular-nums">
                  {adsSlots.filter((s) => s.enabled).length} / {adsSlots.length} Enabled
                </div>
              </div>
            </div>
          </div>

          {/* Platform Configuration Switcher: Website AdSense vs Android AdMob */}
          <div className="grid lg:grid-cols-2 gap-6">
            {/* Website — Google AdSense */}
            <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Globe className="w-4 h-4 text-sky-500" />
                  Website — Google AdSense
                </h3>
                <span className="text-[11px] font-mono text-zinc-500">
                  {adsGlobal.adsenseApprovalStatus === 'approved' ? 'Approved' : 'Pending Approval'}
                </span>
              </div>

              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                <label className="flex items-center justify-between p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 cursor-pointer">
                  <span>Enable AdSense Integration</span>
                  <input
                    type="checkbox"
                    checked={adsGlobal.adsenseEnabled}
                    onChange={(e) =>
                      setAdsGlobal({ ...adsGlobal, adsenseEnabled: e.target.checked })
                    }
                  />
                </label>

                <label className="flex items-center justify-between p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 cursor-pointer">
                  <span>AdSense Auto Ads</span>
                  <input
                    type="checkbox"
                    checked={adsGlobal.adsenseAutoAds}
                    onChange={(e) =>
                      setAdsGlobal({ ...adsGlobal, adsenseAutoAds: e.target.checked })
                    }
                  />
                </label>
              </div>

              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-zinc-500 mb-1">Google AdSense Approval Status</label>
                  <select
                    value={adsGlobal.adsenseApprovalStatus}
                    onChange={(e) =>
                      setAdsGlobal({
                        ...adsGlobal,
                        adsenseApprovalStatus: e.target.value as 'pending_approval' | 'approved',
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800"
                  >
                    <option value="pending_approval">Pending Approval (Safe Placeholder Only)</option>
                    <option value="approved">Approved (Ready to Load Live Script)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-zinc-500 mb-1">AdSense Publisher ID</label>
                  <input
                    type="text"
                    value={adsGlobal.adsensePublisherId}
                    onChange={(e) =>
                      setAdsGlobal({ ...adsGlobal, adsensePublisherId: e.target.value })
                    }
                    placeholder="ca-pub-XXXXXXXXXXXXXXXX"
                    className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono"
                  />
                </div>
              </div>

              <div className="text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-500">Central HTML Head Script (Loads only after approval)</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(
                        buildAdSenseHeadSnippet(adsGlobal.adsensePublisherId)
                      );
                      setCopiedHeadSnippet(true);
                      window.setTimeout(() => setCopiedHeadSnippet(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copiedHeadSnippet ? 'Copied' : 'Copy snippet'}
                  </button>
                </div>
                <pre className="p-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono text-[11px] overflow-x-auto text-zinc-700 dark:text-zinc-300">
                  {buildAdSenseHeadSnippet(adsGlobal.adsensePublisherId)}
                </pre>
              </div>

              <div className="text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-zinc-500">Custom /ads.txt Content (Leave empty to auto-generate)</label>
                  <a
                    href="/ads.txt"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-sky-500 hover:underline"
                  >
                    Open /ads.txt <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <textarea
                  rows={2}
                  value={adsGlobal.adsTxtContent}
                  onChange={(e) => setAdsGlobal({ ...adsGlobal, adsTxtContent: e.target.value })}
                  placeholder="google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0"
                  className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono text-[11px]"
                />
                <div className="text-[11px] text-zinc-500 font-mono break-all">
                  Preview: {adsTxtPreview}
                </div>
              </div>
            </div>

            {/* Android App — Google AdMob */}
            <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-emerald-500" />
                  Android App — Google AdMob
                </h3>
                <span className="text-[11px] font-mono text-zinc-500">
                  {adsGlobal.admobTestMode ? 'Test IDs Mode' : 'Production Mode'}
                </span>
              </div>

              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                <label className="flex items-center justify-between p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 cursor-pointer">
                  <span>Enable AdMob SDK</span>
                  <input
                    type="checkbox"
                    checked={adsGlobal.admobEnabled}
                    onChange={(e) =>
                      setAdsGlobal({ ...adsGlobal, admobEnabled: e.target.checked })
                    }
                  />
                </label>

                <label className="flex items-center justify-between p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 cursor-pointer">
                  <span>Android Test Mode</span>
                  <input
                    type="checkbox"
                    checked={adsGlobal.admobTestMode}
                    onChange={(e) =>
                      setAdsGlobal({ ...adsGlobal, admobTestMode: e.target.checked })
                    }
                  />
                </label>

                <label className="flex items-center justify-between p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 cursor-pointer">
                  <span>UMP Privacy Consent</span>
                  <input
                    type="checkbox"
                    checked={adsGlobal.consentUmpEnabled}
                    onChange={(e) =>
                      setAdsGlobal({ ...adsGlobal, consentUmpEnabled: e.target.checked })
                    }
                  />
                </label>

                <label className="flex items-center justify-between p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 cursor-pointer">
                  <span>Personalized Ads Default</span>
                  <input
                    type="checkbox"
                    checked={adsGlobal.personalizedAdsDefault}
                    onChange={(e) =>
                      setAdsGlobal({ ...adsGlobal, personalizedAdsDefault: e.target.checked })
                    }
                  />
                </label>
              </div>

              <div className="text-xs">
                <label className="block text-zinc-500 mb-1">AdMob Android App ID</label>
                <input
                  type="text"
                  value={adsGlobal.admobAppId}
                  onChange={(e) => setAdsGlobal({ ...adsGlobal, admobAppId: e.target.value })}
                  placeholder="ca-app-pub-XXXXXXXXXXXXXXXX~YYYYYYYYYY"
                  className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono"
                />
              </div>

              <div className="text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-500">Android SDK Remote Config Feed</span>
                  <a
                    href="/api/ads/android-config"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-emerald-500 hover:underline"
                  >
                    /api/ads/android-config <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <pre className="p-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono text-[11px] max-h-36 overflow-auto text-zinc-700 dark:text-zinc-300">
                  {JSON.stringify(androidSdkPreview, null, 2)}
                </pre>
              </div>
            </div>
          </div>

          {/* Video Pre-Roll & Mid-Roll Ads (Google IMA HTML5 SDK / VAST) */}
          <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Video className="w-4 h-4 text-rose-500" />
                  Video Pre-Roll & Mid-Roll Ads (Google IMA HTML5 SDK / VAST)
                </h3>
                <p className="text-[11px] text-zinc-500 mt-0.5">
                  Policy-compliant: executes ONLY on HYPER-hosted uploaded & direct MP4/WebM videos — never inside YouTube, Vimeo, or Dailymotion iframes.
                </p>
              </div>
              <span className="text-[11px] font-mono text-zinc-500">
                {adsGlobal.imaEnabled
                  ? adsGlobal.videoAdsTestMode
                    ? 'IMA TEST MODE'
                    : 'IMA LIVE TAGS'
                  : 'IMA DISABLED'}
              </span>
            </div>

            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <label className="flex items-center justify-between p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 cursor-pointer">
                <span>Enable Video Pre-Roll & Mid-Roll (Google IMA)</span>
                <input
                  type="checkbox"
                  checked={Boolean(adsGlobal.imaEnabled)}
                  onChange={(e) => setAdsGlobal({ ...adsGlobal, imaEnabled: e.target.checked })}
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 cursor-pointer">
                <span>Video Ads Test Mode (Google Sample VAST Tag)</span>
                <input
                  type="checkbox"
                  checked={Boolean(adsGlobal.videoAdsTestMode)}
                  onChange={(e) =>
                    setAdsGlobal({ ...adsGlobal, videoAdsTestMode: e.target.checked })
                  }
                />
              </label>
            </div>

            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-zinc-500 mb-1">HTTPS Pre-Roll VAST Tag URL</label>
                <input
                  type="url"
                  value={adsGlobal.vastPrerollTag || ''}
                  onChange={(e) =>
                    setAdsGlobal({ ...adsGlobal, vastPrerollTag: e.target.value })
                  }
                  placeholder="https://pubads.g.doubleclick.net/gampad/ads?..."
                  className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono text-[11px]"
                />
              </div>

              <div>
                <label className="block text-zinc-500 mb-1">HTTPS Mid-Roll VAST Tag URL (optional)</label>
                <input
                  type="url"
                  value={adsGlobal.vastMidrollTag || ''}
                  onChange={(e) =>
                    setAdsGlobal({ ...adsGlobal, vastMidrollTag: e.target.value })
                  }
                  placeholder="https://pubads.g.doubleclick.net/gampad/ads?..."
                  className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono text-[11px]"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-zinc-500">
              Empty IDs are safe and never emit ad errors or load external Google ad scripts.
            </p>
            <button
              type="button"
              disabled={adsBusy}
              onClick={async () => {
                setAdsBusy(true);
                setError('');
                setStatusMsg('');
                try {
                  const res = await apiFetch<{
                    global: AdGlobalConfig;
                    slots: AdSlotConfig[];
                    adsTxtPreview: string;
                    androidConfig: AndroidAdsConfigResponse;
                  }>('/api/admin/ads/global', {
                    method: 'PATCH',
                    body: JSON.stringify({
                      adsMasterEnabled: adsGlobal.adsMasterEnabled,
                      showPlaceholders: adsGlobal.showPlaceholders,
                      adsenseEnabled: adsGlobal.adsenseEnabled,
                      adsenseApprovalStatus: adsGlobal.adsenseApprovalStatus,
                      adsensePublisherId: adsGlobal.adsensePublisherId,
                      adsenseAutoAds: adsGlobal.adsenseAutoAds,
                      adsTxtContent: adsGlobal.adsTxtContent,
                      admobEnabled: adsGlobal.admobEnabled,
                      admobTestMode: adsGlobal.admobTestMode,
                      admobAppId: adsGlobal.admobAppId,
                      consentUmpEnabled: adsGlobal.consentUmpEnabled,
                      personalizedAdsDefault: adsGlobal.personalizedAdsDefault,
                      imaEnabled: adsGlobal.imaEnabled,
                      vastPrerollTag: adsGlobal.vastPrerollTag,
                      vastMidrollTag: adsGlobal.vastMidrollTag,
                      videoAdsTestMode: adsGlobal.videoAdsTestMode,
                    }),
                  });
                  setAdsGlobal(res.global);
                  setAdsSlots(res.slots);
                  setAdsTxtPreview(res.adsTxtPreview);
                  setAndroidSdkPreview(res.androidConfig);
                  window.dispatchEvent(new Event('hyper:ads-updated'));
                  setStatusMsg('Saved global Google AdSense, AdMob & Video IMA configuration.');
                } catch (err) {
                  setError(
                    err instanceof Error ? err.message : 'Failed to save global ad configuration.'
                  );
                } finally {
                  setAdsBusy(false);
                }
              }}
              className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              Save Global AdSense, AdMob & Video Ads Settings
            </button>
          </div>

          {/* Placeholder Preview Box */}
          <div className="p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold">Advertisement Placeholder Live Preview</div>
              <select
                value={adsPreviewSlotKey}
                onChange={(e) => setAdsPreviewSlotKey(e.target.value)}
                className="px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs"
              >
                {adsSlots.map((s) => (
                  <option key={s.slotKey} value={s.slotKey}>
                    {s.label} ({s.platform})
                  </option>
                ))}
              </select>
            </div>
            {(() => {
              const previewSlot = adsSlots.find((s) => s.slotKey === adsPreviewSlotKey);
              if (!previewSlot) return null;
              if (!adsGlobal.adsMasterEnabled || !previewSlot.enabled) {
                return (
                  <div className="p-3 rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 text-xs text-zinc-500">
                    Slot "{previewSlot.label}" is currently Disabled — renders with 0px height and no blank space on HYPER.
                  </div>
                );
              }
              return (
                <div className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-zinc-200/70 dark:bg-zinc-800 flex items-center justify-center shrink-0">
                      <Megaphone className="w-4 h-4 text-zinc-500" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold">
                        Advertisement · {previewSlot.label}
                      </div>
                      <div className="text-[11px] text-zinc-500">{previewSlot.placement}</div>
                    </div>
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-zinc-500">
                    {previewSlot.format} · {previewSlot.adUnitId || 'Awaiting Ad Unit ID'}
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Separated Website vs Android Slot Management */}
          <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold">Per-Slot Controls & Future Ad Unit IDs</h3>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setAdsPlatformView('website')}
                  className={`px-3 py-1.5 rounded-lg font-semibold ${
                    adsPlatformView === 'website'
                      ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                  }`}
                >
                  Website Slots ({adsSlots.filter((s) => s.platform === 'website').length})
                </button>
                <button
                  type="button"
                  onClick={() => setAdsPlatformView('android')}
                  className={`px-3 py-1.5 rounded-lg font-semibold ${
                    adsPlatformView === 'android'
                      ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                  }`}
                >
                  Android App Slots ({adsSlots.filter((s) => s.platform === 'android').length})
                </button>
              </div>
            </div>

            <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {adsSlots
                .filter((s) => s.platform === adsPlatformView)
                .map((slot) => {
                  const edit = adsSlotEdits[slot.slotKey] || {
                    adUnitId: slot.adUnitId,
                    placement: slot.placement,
                    format: slot.format,
                    notes: slot.notes,
                  };
                  return (
                    <div key={slot.slotKey} className="py-4 first:pt-1 last:pb-1 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="text-xs font-bold flex items-center gap-2">
                            <span>{slot.label}</span>
                            <span className="font-mono text-[11px] font-normal text-zinc-500">
                              {slot.slotKey}
                            </span>
                          </div>
                          <div className="text-[11px] text-zinc-500 mt-0.5">{slot.notes}</div>
                        </div>

                        <div className="flex items-center gap-2 text-xs">
                          <button
                            type="button"
                            disabled={adsBusy}
                            onClick={async () => {
                              setAdsBusy(true);
                              setError('');
                              try {
                                const res = await apiFetch<{
                                  global: AdGlobalConfig;
                                  slots: AdSlotConfig[];
                                  androidConfig: AndroidAdsConfigResponse;
                                }>(`/api/admin/ads/slots/${encodeURIComponent(slot.slotKey)}`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({ enabled: !slot.enabled }),
                                });
                                setAdsGlobal(res.global);
                                setAdsSlots(res.slots);
                                setAndroidSdkPreview(res.androidConfig);
                                window.dispatchEvent(new Event('hyper:ads-updated'));
                                setStatusMsg(
                                  `${slot.label} ${!slot.enabled ? 'enabled' : 'disabled'}.`
                                );
                              } catch (err) {
                                setError(
                                  err instanceof Error ? err.message : 'Failed to toggle slot.'
                                );
                              } finally {
                                setAdsBusy(false);
                              }
                            }}
                            className={`px-3 py-1.5 rounded-lg font-semibold border ${
                              slot.enabled
                                ? 'border-emerald-500/40 text-emerald-500'
                                : 'border-zinc-300 dark:border-zinc-700 text-zinc-500'
                            }`}
                          >
                            {slot.enabled ? 'Enabled' : 'Disabled'}
                          </button>
                        </div>
                      </div>

                      <div className="grid sm:grid-cols-12 gap-2.5 text-xs">
                        <div className="sm:col-span-4">
                          <label className="block text-[11px] text-zinc-500 mb-1">
                            {slot.platform === 'website'
                              ? 'AdSense Ad Unit ID (numeric)'
                              : 'AdMob Ad Unit ID (ca-app-pub-.../...)'}
                          </label>
                          <input
                            type="text"
                            value={edit.adUnitId}
                            onChange={(e) =>
                              setAdsSlotEdits({
                                ...adsSlotEdits,
                                [slot.slotKey]: { ...edit, adUnitId: e.target.value },
                              })
                            }
                            placeholder={
                              slot.platform === 'website'
                                ? '1234567890'
                                : 'ca-app-pub-XXXXXXXXXXXXXXXX/YYYYYYYYYY'
                            }
                            className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono"
                          />
                        </div>

                        <div className="sm:col-span-4">
                          <label className="block text-[11px] text-zinc-500 mb-1">Placement</label>
                          <input
                            type="text"
                            value={edit.placement}
                            onChange={(e) =>
                              setAdsSlotEdits({
                                ...adsSlotEdits,
                                [slot.slotKey]: { ...edit, placement: e.target.value },
                              })
                            }
                            className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[11px] text-zinc-500 mb-1">Format</label>
                          <input
                            type="text"
                            value={edit.format}
                            onChange={(e) =>
                              setAdsSlotEdits({
                                ...adsSlotEdits,
                                [slot.slotKey]: { ...edit, format: e.target.value },
                              })
                            }
                            className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono"
                          />
                        </div>

                        <div className="sm:col-span-2 flex items-end">
                          <button
                            type="button"
                            disabled={adsBusy}
                            onClick={async () => {
                              setAdsBusy(true);
                              setError('');
                              setStatusMsg('');
                              try {
                                const res = await apiFetch<{
                                  global: AdGlobalConfig;
                                  slots: AdSlotConfig[];
                                  androidConfig: AndroidAdsConfigResponse;
                                }>(`/api/admin/ads/slots/${encodeURIComponent(slot.slotKey)}`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({
                                    adUnitId: edit.adUnitId,
                                    placement: edit.placement,
                                    format: edit.format,
                                    notes: edit.notes,
                                  }),
                                });
                                setAdsGlobal(res.global);
                                setAdsSlots(res.slots);
                                setAndroidSdkPreview(res.androidConfig);
                                window.dispatchEvent(new Event('hyper:ads-updated'));
                                setStatusMsg(`Updated ${slot.label}.`);
                              } catch (err) {
                                setError(
                                  err instanceof Error ? err.message : 'Failed to save slot.'
                                );
                              } finally {
                                setAdsBusy(false);
                              }
                            }}
                            className="w-full px-3 py-2 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 font-semibold hover:opacity-90"
                          >
                            Save Slot
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* ADD VIDEO BY LINK */}
      {tab === 'link' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handlePublishLink}
            className="p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4"
          >
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Link2 className="w-4 h-4 text-rose-500" />
              Import Video by URL (Auto Metadata, Original Description & Tags)
            </h2>
            <div className="flex gap-2">
              <input
                type="url"
                required
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="Paste YouTube, YouTube Shorts, Vimeo, Dailymotion, or .mp4 URL"
                className="flex-1 h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs"
              />
              <button
                type="button"
                disabled={inspectLoading || !linkUrl.trim()}
                onClick={handleInspectLink}
                className="px-4 h-10 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold whitespace-nowrap disabled:opacity-50"
              >
                {inspectLoading ? 'Fetching...' : 'Inspect'}
              </button>
            </div>

            {inspected && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-[11px]">
                  <div>
                    <div className="text-zinc-500">Provider</div>
                    <div className="font-mono font-semibold truncate">{inspected.provider}</div>
                  </div>
                  <div>
                    <div className="text-zinc-500">Video ID</div>
                    <div className="font-mono font-semibold truncate">{inspected.externalVideoId || '—'}</div>
                  </div>
                  <div>
                    <div className="text-zinc-500">YouTube Category</div>
                    <div className="font-semibold text-sky-500 truncate">
                      {inspected.originalCategory || 'Unavailable'}
                    </div>
                  </div>
                  <div>
                    <div className="text-zinc-500">Channel</div>
                    <div className="font-semibold truncate">{inspected.rawAuthor || '—'}</div>
                  </div>
                </div>
                {inspected.metadataNotice && (
                  <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-700 dark:text-amber-300">
                    {inspected.metadataNotice}
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs text-zinc-500 mb-1">Title (Original / Editable)</label>
              <input
                type="text"
                required
                value={linkTitle}
                onChange={(e) => setLinkTitle(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs text-zinc-500">
                  Active Description {linkOrigLang ? `(Detected Original: ${linkOrigLang})` : ''}
                </label>
                {linkOrigDesc && linkDesc !== linkOrigDesc && (
                  <button
                    type="button"
                    onClick={() => setLinkDesc(linkOrigDesc)}
                    className="text-[11px] font-semibold text-sky-500 hover:underline"
                  >
                    Restore Original Description
                  </button>
                )}
              </div>
              <textarea
                rows={4}
                value={linkDesc}
                onChange={(e) => setLinkDesc(e.target.value)}
                placeholder="Original description loads here automatically without translation..."
                className="w-full p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
              />
              {linkOrigDesc && (
                <p className="text-[11px] text-zinc-500">
                  Original description is preserved automatically in {linkOrigLang || 'its original language'} without forced translation.
                </p>
              )}
            </div>

            {/* Separate AI Generated Description Option */}
            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-rose-500" />
                  AI Description & Metadata Option (Separate)
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={linkAiLang}
                    onChange={(e) =>
                      setLinkAiLang(
                        e.target.value as 'Original' | 'Hindi' | 'English' | 'Hinglish'
                      )
                    }
                    className="h-8 px-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs"
                  >
                    <option value="Original">Original Language</option>
                    <option value="Hindi">Hindi</option>
                    <option value="English">English</option>
                    <option value="Hinglish">Hinglish</option>
                  </select>
                  <button
                    type="button"
                    disabled={!linkUrl || aiLoading}
                    onClick={handleAiSuggest}
                    className="h-8 px-3 rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-xs font-semibold disabled:opacity-50"
                  >
                    {aiLoading ? 'Generating...' : 'Generate AI'}
                  </button>
                </div>
              </div>
              {linkAiDesc && (
                <div className="space-y-2">
                  <textarea
                    rows={3}
                    value={linkAiDesc}
                    onChange={(e) => setLinkAiDesc(e.target.value)}
                    className="w-full p-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setLinkDesc(linkAiDesc)}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-[11px] font-semibold"
                    >
                      Use AI Description
                    </button>
                    {linkOrigDesc && (
                      <button
                        type="button"
                        onClick={() => setLinkDesc(linkOrigDesc)}
                        className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-[11px] font-semibold"
                      >
                        Keep Original Description
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-500 mb-1">Category</label>
                <select
                  value={linkCategory}
                  onChange={(e) => setLinkCategory(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
                >
                  {VIDEO_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-500 mb-1">Duration (seconds)</label>
                <input
                  type="number"
                  min={0}
                  value={linkDuration}
                  onChange={(e) => setLinkDuration(Math.max(0, Number(e.target.value)))}
                  className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm font-mono tabular-nums"
                />
              </div>
            </div>

            {/* Automatic & Editable Tag Manager */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs text-zinc-500">
                  Search Tags ({linkTagsList.length} saved & searchable)
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={tagsLoading}
                    onClick={() => handleAutoGenerateTags(false)}
                    className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 text-[11px] font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50"
                  >
                    Auto-Generate Tags
                  </button>
                  <button
                    type="button"
                    disabled={tagsLoading}
                    onClick={() => handleAutoGenerateTags(true)}
                    className="px-2.5 py-1 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-[11px] font-semibold disabled:opacity-50"
                  >
                    {tagsLoading ? 'Working...' : 'AI Expand Tags'}
                  </button>
                </div>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={linkTagDraft}
                  onChange={(e) => setLinkTagDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addDraftTag();
                    }
                  }}
                  placeholder="Add Hindi or English tags (comma separated)..."
                  className="flex-1 h-9 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs"
                />
                <button
                  type="button"
                  onClick={addDraftTag}
                  className="px-3 h-9 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold"
                >
                  Add
                </button>
              </div>

              {inspected?.availability && !inspected.availability.tags && linkTagsList.length === 0 && (
                <div className="px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-500">
                  Original YouTube tags unavailable for this link — add tags manually or leave empty.
                </div>
              )}

              {linkTagsList.length > 0 && (
                <div className="flex flex-wrap gap-1.5 p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                  {linkTagsList.map((tag, idx) =>
                    editingTagIdx === idx ? (
                      <span
                        key={`${tag}-${idx}`}
                        className="inline-flex items-center gap-1"
                      >
                        <input
                          type="text"
                          autoFocus
                          value={editingTagVal}
                          onChange={(e) => setEditingTagVal(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              const clean = editingTagVal.replace(/^#+/, '').trim();
                              if (clean) {
                                setLinkTagsList((prev) =>
                                  mergeDeduplicatedTags(
                                    prev.map((t, i) => (i === idx ? clean : t))
                                  )
                                );
                              }
                              setEditingTagIdx(null);
                            } else if (e.key === 'Escape') {
                              setEditingTagIdx(null);
                            }
                          }}
                          onBlur={() => {
                            const clean = editingTagVal.replace(/^#+/, '').trim();
                            if (clean) {
                              setLinkTagsList((prev) =>
                                mergeDeduplicatedTags(
                                  prev.map((t, i) => (i === idx ? clean : t))
                                )
                              );
                            }
                            setEditingTagIdx(null);
                          }}
                          className="h-6 px-2 rounded-md bg-white dark:bg-zinc-900 border border-rose-500 text-xs w-28"
                        />
                      </span>
                    ) : (
                      <span
                        key={`${tag}-${idx}`}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-[11px]"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTagIdx(idx);
                            setEditingTagVal(tag);
                          }}
                          title="Click to edit tag"
                          className="hover:text-rose-500"
                        >
                          #{tag}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setLinkTagsList((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label={`Remove tag ${tag}`}
                          className="text-zinc-400 hover:text-rose-500"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    )
                  )}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs text-zinc-500 mb-1">Thumbnail URL</label>
              <input
                type="url"
                value={linkThumb}
                onChange={(e) => setLinkThumb(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs pt-1">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={pubHome} onChange={(e) => setPubHome(e.target.checked)} />
                Publish to Home
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={pubShorts} onChange={(e) => setPubShorts(e.target.checked)} />
                Publish to Shorts
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={pubAll} onChange={(e) => setPubAll(e.target.checked)} />
                Publish to All
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={pubDiscover} onChange={(e) => setPubDiscover(e.target.checked)} />
                Publish to Discover
              </label>
            </div>

            {inspected?.provider === 'direct' && (
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={linkDownloads}
                  onChange={(e) => setLinkDownloads(e.target.checked)}
                />
                Allow viewer downloads (Direct MP4/WebM)
              </label>
            )}

            <button
              type="submit"
              className="w-full h-11 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
            >
              Publish Video Link
            </button>
          </form>

          <div className="p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
            <h3 className="text-sm font-bold">Live Preview & Auto Metadata Summary</h3>
            {inspected ? (
              <div className="space-y-3">
                <div className="aspect-video rounded-xl overflow-hidden bg-black">
                  {inspected.embedUrl ? (
                    <iframe
                      src={inspected.embedUrl}
                      title="Link preview"
                      className="w-full h-full"
                      allowFullScreen
                    />
                  ) : (
                    <video src={inspected.videoUrl} controls className="w-full h-full object-contain" />
                  )}
                </div>
                <div className="text-xs text-zinc-500 space-y-1.5">
                  <div>
                    {inspected.rawAuthor ? `Channel: ${inspected.rawAuthor} · ` : ''}
                    {inspected.externalVideoId ? `External ID: ${inspected.externalVideoId} · ` : ''}
                    {linkDuration > 0 ? `Duration: ${formatDuration(linkDuration)} · ` : ''}
                    Language: {linkOrigLang || 'Unknown'}
                  </div>
                  <div>
                    {inspected.provider === 'direct'
                      ? 'Direct video stream'
                      : 'Official provider embed (downloads disabled by provider rules)'}
                  </div>
                  {linkOrigDesc && (
                    <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-1">
                      <div className="font-semibold text-zinc-700 dark:text-zinc-300">
                        Original Description ({linkOrigLang || 'Preserved'})
                      </div>
                      <p className="whitespace-pre-wrap text-[11px] max-h-40 overflow-y-auto">
                        {linkOrigDesc}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="aspect-video rounded-xl bg-zinc-100 dark:bg-zinc-950 flex items-center justify-center text-xs text-zinc-500">
                Paste a link and click Inspect to preview
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIDEO ID PROMOTE */}
      {tab === 'video-promote' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setError('');
                setStatusMsg('');
                try {
                  await apiFetch('/api/admin/video-promotions', {
                    method: 'POST',
                    body: JSON.stringify({
                      videoId: promoVideoId.trim(),
                      placement: promoPlacement,
                      categoryTarget: promoCategoryTarget,
                      priority: Number(promoPriority),
                      startAt: promoStart,
                      days: Number(promoDays),
                      hours: Number(promoHours),
                    }),
                  });
                  setStatusMsg(`Promotion created for ${promoVideoId.trim()}.`);
                  loadVideoPromos();
                  loadOverview();
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Promotion failed.');
                }
              }}
              className="p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4"
            >
              <h2 className="text-sm font-bold flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-rose-500" />
                Video ID Promote — Top Position
              </h2>

              <div>
                <label className="block text-xs text-zinc-500 mb-1">Real Video ID</label>
                <input
                  type="text"
                  required
                  value={promoVideoId}
                  onChange={(e) => setPromoVideoId(e.target.value)}
                  placeholder="Enter VID-XXXXXXXX"
                  className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs text-zinc-500 mb-1">Placement</label>
                <select
                  value={promoPlacement}
                  onChange={(e) =>
                    setPromoPlacement(e.target.value as typeof promoPlacement)
                  }
                  className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
                >
                  <option value="home_top">1. Home Top</option>
                  <option value="shorts_top">2. Shorts Top</option>
                  <option value="both_home_and_shorts">3. Both Home and Shorts (Position #1 in Both)</option>
                  <option value="discover_top">4. Discover Top</option>
                  <option value="category_top">5. Category Top</option>
                </select>
              </div>

              {promoPlacement === 'category_top' && (
                <div>
                  <label className="block text-xs text-zinc-500 mb-1">Target Category</label>
                  <select
                    value={promoCategoryTarget}
                    onChange={(e) => setPromoCategoryTarget(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
                  >
                    <option value="">Use video category</option>
                    {VIDEO_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-500 mb-1">Start Date & Time</label>
                  <input
                    type="datetime-local"
                    value={promoStart}
                    onChange={(e) => {
                      setPromoStart(e.target.value);
                      syncEndFromDuration(e.target.value, promoDays, promoHours);
                    }}
                    className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-500 mb-1">End Date & Time</label>
                  <input
                    type="datetime-local"
                    value={promoEnd}
                    onChange={(e) => {
                      setPromoEnd(e.target.value);
                      syncDurationFromEnd(promoStart, e.target.value);
                    }}
                    className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-zinc-500 mb-1">Days</label>
                  <input
                    type="number"
                    min={0}
                    value={promoDays}
                    onChange={(e) => {
                      const d = Math.max(0, Number(e.target.value));
                      setPromoDays(d);
                      syncEndFromDuration(promoStart, d, promoHours);
                    }}
                    className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-500 mb-1">Additional Hours</label>
                  <input
                    type="number"
                    min={0}
                    value={promoHours}
                    onChange={(e) => {
                      const h = Math.max(0, Number(e.target.value));
                      setPromoHours(h);
                      syncEndFromDuration(promoStart, promoDays, h);
                    }}
                    className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-500 mb-1">Priority</label>
                  <input
                    type="number"
                    value={promoPriority}
                    onChange={(e) => setPromoPriority(Number(e.target.value))}
                    className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm font-mono"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={!previewVideo}
                className="w-full h-11 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-xs font-semibold"
              >
                Promote Video
              </button>
            </form>

            {/* Live Video Preview */}
            <div className="p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
              <h3 className="text-sm font-bold">Video Preview</h3>
              {previewVideo ? (
                <div className="space-y-3">
                  <div className="aspect-video rounded-xl overflow-hidden bg-black">
                    {previewVideo.embedUrl ? (
                      <iframe src={previewVideo.embedUrl} title={previewVideo.title} className="w-full h-full" />
                    ) : (
                      <video src={previewVideo.videoUrl} controls className="w-full h-full object-contain" />
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    {previewVideo.thumbnailUrl && (
                      <img
                        src={previewVideo.thumbnailUrl}
                        alt={previewVideo.title}
                        className="w-20 aspect-video rounded object-cover border border-zinc-700"
                      />
                    )}
                    <div>
                      <div className="text-sm font-bold">{previewVideo.title}</div>
                      <div className="text-xs text-zinc-500">
                        {previewVideo.channelName} · {previewVideo.category}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="aspect-video rounded-xl bg-zinc-100 dark:bg-zinc-950 flex items-center justify-center text-xs text-zinc-500">
                  Enter a valid Video ID to load thumbnail, channel, and preview
                </div>
              )}
            </div>
          </div>

          {/* Active & Expired Video Promotions History */}
          <div className="p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
            <h3 className="text-sm font-bold">Video Promotions & History</h3>
            {videoPromotions.length === 0 ? (
              <p className="text-xs text-zinc-500">No video promotions yet.</p>
            ) : (
              <div className="space-y-3">
                {videoPromotions.map((p) => (
                  <div
                    key={p.id}
                    className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold">{p.videoTitle}</span>
                        <span className="font-mono text-xs text-zinc-500">{p.videoId}</span>
                        <span
                          className={`text-xs font-semibold ${
                            p.status === 'active'
                              ? 'text-emerald-500'
                              : p.status === 'paused'
                                ? 'text-amber-500'
                                : 'text-zinc-500'
                          }`}
                        >
                          {p.status.toUpperCase()}
                        </span>
                      </div>
                      <div className="text-xs text-zinc-500 flex flex-wrap gap-2 tabular-nums">
                        <span>{p.channelName}</span>
                        <span>·</span>
                        <span>Placement: {p.placement}</span>
                        <span>·</span>
                        <span>Priority: {p.priority}</span>
                        <span>·</span>
                        <span className="font-mono">
                          Remaining: {formatCountdown(p.expiresAt, nowTick)}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {p.status === 'active' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/video-promotions/${p.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ action: 'pause' }),
                            });
                            loadVideoPromos();
                          }}
                          className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs flex items-center gap-1"
                        >
                          <Pause className="w-3.5 h-3.5" /> Pause
                        </button>
                      )}
                      {p.status === 'paused' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/video-promotions/${p.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ action: 'resume' }),
                            });
                            loadVideoPromos();
                          }}
                          className="px-3 py-1.5 rounded-lg border border-emerald-500/40 text-emerald-500 text-xs flex items-center gap-1"
                        >
                          <Play className="w-3.5 h-3.5" /> Resume
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/video-promotions/${p.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ action: 'extend', extendDays: 1, extendHours: 0 }),
                          });
                          loadVideoPromos();
                        }}
                        className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" /> +1 Day
                      </button>
                      {p.status !== 'cancelled' && p.status !== 'expired' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/video-promotions/${p.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ action: 'cancel' }),
                            });
                            loadVideoPromos();
                          }}
                          className="px-3 py-1.5 rounded-lg text-rose-500 border border-rose-500/30 text-xs flex items-center gap-1"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Cancel
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* CHANNEL PROMOTE */}
      {tab === 'channel-promote' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
              <h2 className="text-sm font-bold">Find Channel to Promote</h2>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={chPromoSearch}
                  onChange={(e) => setChPromoSearch(e.target.value)}
                  placeholder="Channel ID, User ID, Channel Name, or Email"
                  className="flex-1 h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const res = await apiFetch<{ channels: Array<Record<string, unknown>> }>(
                      `/api/admin/channels?q=${encodeURIComponent(chPromoSearch)}`
                    );
                    setChPromoResults(res.channels);
                  }}
                  className="px-4 h-10 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold"
                >
                  Search
                </button>
              </div>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {chPromoResults.map((ch) => (
                  <button
                    key={String(ch.id)}
                    type="button"
                    onClick={() => setSelectedChannelId(String(ch.id))}
                    className={`w-full p-3 rounded-xl border text-left flex items-center justify-between ${
                      selectedChannelId === String(ch.id)
                        ? 'border-rose-500 bg-rose-500/5'
                        : 'border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold">{String(ch.name)}</div>
                      <div className="text-[11px] text-zinc-500 font-mono">
                        {String(ch.id)} · {String(ch.userId)} · {String(ch.email)}
                      </div>
                    </div>
                    <span className="text-[11px] text-zinc-500 tabular-nums">
                      {Number(ch.subscribersCount)} subs
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setError('');
                try {
                  await apiFetch('/api/admin/channel-promotions', {
                    method: 'POST',
                    body: JSON.stringify({
                      channelId: selectedChannelId,
                      placement: chPlacement,
                      priority: Number(chPriority),
                      startAt: chStart,
                      days: Number(chDays),
                      hours: Number(chHours),
                    }),
                  });
                  setStatusMsg('Channel promoted successfully.');
                  loadChannelPromos();
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Channel promotion failed.');
                }
              }}
              className="p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4"
            >
              <h2 className="text-sm font-bold">Channel Promotion Settings</h2>
              <div>
                <label className="block text-xs text-zinc-500 mb-1">Channel ID</label>
                <input
                  type="text"
                  required
                  value={selectedChannelId}
                  onChange={(e) => setSelectedChannelId(e.target.value)}
                  placeholder="CHN-XXXXXXXX"
                  className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-500 mb-1">Placement</label>
                <select
                  value={chPlacement}
                  onChange={(e) => setChPlacement(e.target.value as typeof chPlacement)}
                  className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
                >
                  <option value="home_recommendations">Home Recommendations</option>
                  <option value="discover">Discover</option>
                  <option value="channel_recommendations">Channel Recommendations</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-500 mb-1">Start Time</label>
                  <input
                    type="datetime-local"
                    value={chStart}
                    onChange={(e) => setChStart(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-500 mb-1">Priority</label>
                  <input
                    type="number"
                    value={chPriority}
                    onChange={(e) => setChPriority(Number(e.target.value))}
                    className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-500 mb-1">Days</label>
                  <input
                    type="number"
                    min={0}
                    value={chDays}
                    onChange={(e) => setChDays(Math.max(0, Number(e.target.value)))}
                    className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-500 mb-1">Additional Hours</label>
                  <input
                    type="number"
                    min={0}
                    value={chHours}
                    onChange={(e) => setChHours(Math.max(0, Number(e.target.value)))}
                    className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm font-mono"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full h-11 rounded-xl bg-rose-600 text-white text-xs font-semibold"
              >
                Promote Channel
              </button>
            </form>
          </div>

          <div className="p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-3">
            <h3 className="text-sm font-bold">Channel Promotions History</h3>
            {channelPromotions.length === 0 ? (
              <p className="text-xs text-zinc-500">No channel promotions yet.</p>
            ) : (
              channelPromotions.map((p) => (
                <div
                  key={p.id}
                  className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-bold">
                      {p.channelName} <span className="font-mono text-xs text-zinc-500">{p.channelId}</span>
                    </div>
                    <div className="text-xs text-zinc-500 tabular-nums">
                      {p.placement} · Priority {p.priority} · {p.status.toUpperCase()} ·{' '}
                      {formatCountdown(p.expiresAt, nowTick)}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    {p.status === 'active' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/channel-promotions/${p.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ action: 'pause' }),
                          });
                          loadChannelPromos();
                        }}
                        className="px-3 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs"
                      >
                        Pause
                      </button>
                    )}
                    {p.status === 'paused' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/channel-promotions/${p.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ action: 'resume' }),
                          });
                          loadChannelPromos();
                        }}
                        className="px-3 py-1 rounded-lg border border-emerald-500/30 text-emerald-500 text-xs"
                      >
                        Resume
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/channel-promotions/${p.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ action: 'extend', extendDays: 1, extendHours: 0 }),
                        });
                        loadChannelPromos();
                      }}
                      className="px-3 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs"
                    >
                      +1 Day
                    </button>
                    {p.status !== 'cancelled' && p.status !== 'expired' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/channel-promotions/${p.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ action: 'cancel' }),
                          });
                          loadChannelPromos();
                        }}
                        className="px-3 py-1 rounded-lg border border-rose-500/30 text-rose-500 text-xs"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* YOUTUBE DIRECT SUBSCRIBE */}
      {tab === 'youtube-subscribe' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setError('');
                setStatusMsg('');
                try {
                  const res = await apiFetch<{ channel: SavedYouTubeChannel }>(
                    '/api/admin/youtube-channels',
                    {
                      method: 'POST',
                      body: JSON.stringify({ input: ytInput, name: ytName }),
                    }
                  );
                  setYtInput('');
                  setYtName('');
                  setStatusMsg(`Saved official YouTube channel "${res.channel.name}".`);
                  loadYouTubeSubscribeData();
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Failed to add YouTube channel.');
                }
              }}
              className="p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4"
            >
              <h2 className="text-sm font-bold flex items-center gap-2">
                <Tv className="w-4 h-4 text-[#FF0000]" />
                Add Official YouTube Channel (URL, @handle, or UC... ID)
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Save official YouTube channels here, then enable a separate YouTube Subscribe
                button on any HYPER Channel or Video. Users click the official YouTube subscribe
                confirmation page themselves.
              </p>
              <div>
                <label className="block text-xs text-zinc-500 mb-1">
                  YouTube Channel URL, @handle, or Channel ID
                </label>
                <input
                  type="text"
                  required
                  value={ytInput}
                  onChange={(e) => setYtInput(e.target.value)}
                  placeholder="https://www.youtube.com/@handle or UCxxxxxxxxxxxxxxxxxxxxxx"
                  className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-500 mb-1">Display Name</label>
                <input
                  type="text"
                  value={ytName}
                  onChange={(e) => setYtName(e.target.value)}
                  placeholder="Official Channel Name"
                  className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full h-11 rounded-xl bg-[#FF0000] hover:bg-red-700 text-white text-xs font-semibold"
              >
                Save YouTube Channel
              </button>
            </form>

            <div className="p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-3">
              <h3 className="text-sm font-bold">Saved YouTube Channels ({ytChannels.length})</h3>
              {ytChannels.length === 0 ? (
                <p className="text-xs text-zinc-500">
                  No YouTube channels saved yet. Add one on the left to reuse it quickly.
                </p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {ytChannels.map((yc) => (
                    <div
                      key={yc.id}
                      className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold truncate">{yc.name}</div>
                        <div className="text-[11px] text-zinc-500 font-mono truncate">
                          {yc.ytChannelId}
                        </div>
                        <a
                          href={yc.subscribeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-[#FF0000] hover:underline mt-0.5"
                        >
                          Official Subscribe Link
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setYtAssignChannelInput(yc.channelUrl);
                            setYtAssignChannelName(yc.name);
                            setYtAssignVideoInput(yc.channelUrl);
                            setYtAssignVideoName(yc.name);
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-[11px] font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        >
                          Use Below
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/youtube-channels/${yc.id}`, {
                              method: 'DELETE',
                            });
                            loadYouTubeSubscribeData();
                          }}
                          className="p-1.5 rounded-lg border border-rose-500/30 text-rose-500 hover:bg-rose-500/10"
                          aria-label="Remove saved YouTube channel"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Assign to HYPER Channel */}
            <div className="p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
              <h3 className="text-sm font-bold">Assign YouTube Subscribe to HYPER Channel</h3>
              <div>
                <label className="block text-xs text-zinc-500 mb-1">Select HYPER Channel</label>
                <select
                  value={ytAssignChannelId}
                  onChange={(e) => setYtAssignChannelId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs"
                >
                  <option value="">-- Choose a HYPER Channel --</option>
                  {channels.map((ch) => {
                    const yt = ch.youtubeSubscribe as YouTubeSubscribeConfig | null | undefined;
                    return (
                      <option key={String(ch.id)} value={String(ch.id)}>
                        {String(ch.name)} ({String(ch.id)}) {yt?.enabled ? `· YT: ${yt.channelName}` : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
              {ytChannels.length > 0 && (
                <div>
                  <label className="block text-xs text-zinc-500 mb-1">
                    Pick Saved YouTube Channel (optional)
                  </label>
                  <select
                    value=""
                    onChange={(e) => {
                      const found = ytChannels.find((y) => y.id === e.target.value);
                      if (found) {
                        setYtAssignChannelInput(found.channelUrl);
                        setYtAssignChannelName(found.name);
                      }
                    }}
                    className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs"
                  >
                    <option value="">-- Fill from saved list --</option>
                    {ytChannels.map((yc) => (
                      <option key={yc.id} value={yc.id}>
                        {yc.name} ({yc.ytChannelId})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs text-zinc-500 mb-1">
                  YouTube Channel URL / @handle / UC... ID
                </label>
                <input
                  type="text"
                  value={ytAssignChannelInput}
                  onChange={(e) => setYtAssignChannelInput(e.target.value)}
                  placeholder="https://www.youtube.com/@channel"
                  className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-500 mb-1">Button Label / YT Name</label>
                <input
                  type="text"
                  value={ytAssignChannelName}
                  onChange={(e) => setYtAssignChannelName(e.target.value)}
                  placeholder="Official YouTube Channel Name"
                  className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={!ytAssignChannelId || !ytAssignChannelInput}
                  onClick={async () => {
                    setError('');
                    setStatusMsg('');
                    try {
                      await apiFetch(
                        `/api/admin/channels/${encodeURIComponent(ytAssignChannelId)}/youtube-subscribe`,
                        {
                          method: 'PATCH',
                          body: JSON.stringify({
                            enabled: true,
                            youtubeChannelInput: ytAssignChannelInput,
                            youtubeChannelName: ytAssignChannelName,
                          }),
                        }
                      );
                      setStatusMsg(`Enabled YouTube Subscribe on channel ${ytAssignChannelId}.`);
                      loadYouTubeSubscribeData();
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Failed to enable.');
                    }
                  }}
                  className="flex-1 h-10 rounded-xl bg-[#FF0000] hover:bg-red-700 disabled:opacity-40 text-white text-xs font-semibold"
                >
                  Enable on Channel
                </button>
                <button
                  type="button"
                  disabled={!ytAssignChannelId}
                  onClick={async () => {
                    setError('');
                    setStatusMsg('');
                    try {
                      await apiFetch(
                        `/api/admin/channels/${encodeURIComponent(ytAssignChannelId)}/youtube-subscribe`,
                        {
                          method: 'PATCH',
                          body: JSON.stringify({ enabled: false }),
                        }
                      );
                      setStatusMsg(`Disabled YouTube Subscribe on channel ${ytAssignChannelId}.`);
                      loadYouTubeSubscribeData();
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Failed to disable.');
                    }
                  }}
                  className="px-4 h-10 rounded-xl border border-zinc-300 dark:border-zinc-700 disabled:opacity-40 text-xs font-semibold"
                >
                  Disable
                </button>
              </div>
            </div>

            {/* Assign to Specific Video */}
            <div className="p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
              <h3 className="text-sm font-bold">Assign / Override YouTube Subscribe on Video</h3>
              <div>
                <label className="block text-xs text-zinc-500 mb-1">Select Video or Enter ID</label>
                <select
                  value={ytAssignVideoId}
                  onChange={(e) => setYtAssignVideoId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs mb-2"
                >
                  <option value="">-- Choose a Video --</option>
                  {videos.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.title} ({v.id}) {v.youtubeSubscribe?.enabled ? `· YT: ${v.youtubeSubscribe.channelName}` : ''}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={ytAssignVideoId}
                  onChange={(e) => setYtAssignVideoId(e.target.value)}
                  placeholder="Or paste VID-XXXXXXXX"
                  className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-mono"
                />
              </div>
              {ytChannels.length > 0 && (
                <div>
                  <label className="block text-xs text-zinc-500 mb-1">
                    Pick Saved YouTube Channel (optional)
                  </label>
                  <select
                    value=""
                    onChange={(e) => {
                      const found = ytChannels.find((y) => y.id === e.target.value);
                      if (found) {
                        setYtAssignVideoInput(found.channelUrl);
                        setYtAssignVideoName(found.name);
                      }
                    }}
                    className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs"
                  >
                    <option value="">-- Fill from saved list --</option>
                    {ytChannels.map((yc) => (
                      <option key={yc.id} value={yc.id}>
                        {yc.name} ({yc.ytChannelId})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs text-zinc-500 mb-1">
                  YouTube Channel URL / @handle / UC... ID
                </label>
                <input
                  type="text"
                  value={ytAssignVideoInput}
                  onChange={(e) => setYtAssignVideoInput(e.target.value)}
                  placeholder="https://www.youtube.com/@channel"
                  className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-500 mb-1">Button Label / YT Name</label>
                <input
                  type="text"
                  value={ytAssignVideoName}
                  onChange={(e) => setYtAssignVideoName(e.target.value)}
                  placeholder="Official YouTube Channel Name"
                  className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={!ytAssignVideoId || !ytAssignVideoInput}
                  onClick={async () => {
                    setError('');
                    setStatusMsg('');
                    try {
                      await apiFetch(
                        `/api/admin/videos/${encodeURIComponent(ytAssignVideoId)}/youtube-subscribe`,
                        {
                          method: 'PATCH',
                          body: JSON.stringify({
                            enabled: true,
                            youtubeChannelInput: ytAssignVideoInput,
                            youtubeChannelName: ytAssignVideoName,
                          }),
                        }
                      );
                      setStatusMsg(`Enabled YouTube Subscribe on video ${ytAssignVideoId}.`);
                      loadYouTubeSubscribeData();
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Failed to enable on video.');
                    }
                  }}
                  className="flex-1 h-10 rounded-xl bg-[#FF0000] hover:bg-red-700 disabled:opacity-40 text-white text-xs font-semibold"
                >
                  Enable on Video
                </button>
                <button
                  type="button"
                  disabled={!ytAssignVideoId}
                  onClick={async () => {
                    setError('');
                    setStatusMsg('');
                    try {
                      await apiFetch(
                        `/api/admin/videos/${encodeURIComponent(ytAssignVideoId)}/youtube-subscribe`,
                        {
                          method: 'PATCH',
                          body: JSON.stringify({ enabled: false }),
                        }
                      );
                      setStatusMsg(`Disabled YouTube Subscribe on video ${ytAssignVideoId}.`);
                      loadYouTubeSubscribeData();
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Failed to disable on video.');
                    }
                  }}
                  className="px-4 h-10 rounded-xl border border-zinc-300 dark:border-zinc-700 disabled:opacity-40 text-xs font-semibold"
                >
                  Disable on Video
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* USERS */}
      {tab === 'users' && (
        <div className="p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Users className="w-4 h-4 text-rose-500" />
              All Real Users
            </h2>
            <div className="flex gap-2">
              <input
                type="text"
                value={userQuery}
                onChange={(e) => setUserQuery(e.target.value)}
                placeholder="Search User ID, Channel ID, email, or name"
                className="h-9 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs"
              />
              <button
                type="button"
                onClick={loadUsers}
                className="px-3 h-9 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs"
              >
                <Search className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500">
                <tr>
                  <th className="py-2 pr-3">User ID</th>
                  <th className="py-2 pr-3">Name & Email</th>
                  <th className="py-2 pr-3">Channel & ID</th>
                  <th className="py-2 pr-3">Role / State</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {users.map((u) => (
                  <tr key={String(u.id)}>
                    <td className="py-3 pr-3 font-mono">{String(u.id)}</td>
                    <td className="py-3 pr-3">
                      <div className="font-semibold">{String(u.displayName)}</div>
                      <div className="text-zinc-500">{String(u.email)}</div>
                    </td>
                    <td className="py-3 pr-3">
                      <div>{String(u.channelName || '—')}</div>
                      {Boolean(u.channelId) && (
                        <div className="font-mono text-[11px] text-zinc-500">
                          {String(u.channelId)}
                          {Boolean(u.channelSuspended) ? ' (Suspended)' : ''}
                        </div>
                      )}
                    </td>
                    <td className="py-3 pr-3">
                      {u.isSuspended ? (
                        <span className="text-rose-500 font-semibold">Suspended</span>
                      ) : (
                        <span>{String(u.adminRole || 'user')}</span>
                      )}
                    </td>
                    <td className="py-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setInspectModal({ kind: 'user', data: u })}
                        className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                      >
                        <Eye className="w-3 h-3 inline mr-1" /> Details
                      </button>
                      {u.adminRole !== 'super_admin' && (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/users/${String(u.id)}/suspend`, {
                                method: 'PATCH',
                                body: JSON.stringify({ suspended: !u.isSuspended }),
                              });
                              loadUsers();
                            }}
                            className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                          >
                            <Ban className="w-3 h-3 inline mr-1" />
                            {u.isSuspended ? 'Unsuspend' : 'Suspend'}
                          </button>
                          {user.adminRole === 'super_admin' && (
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/admin/users/${String(u.id)}/role`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({
                                    role: u.adminRole === 'admin' ? null : 'admin',
                                  }),
                                });
                                loadUsers();
                              }}
                              className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700"
                            >
                              {u.adminRole === 'admin' ? 'Revoke Admin' : 'Make Admin'}
                            </button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CHANNELS */}
      {tab === 'channels' && (
        <div className="p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold">Manage Channels</h2>
            <div className="flex gap-2">
              <input
                type="text"
                value={channelQuery}
                onChange={(e) => setChannelQuery(e.target.value)}
                placeholder="Channel ID, User ID, name, or email"
                className="h-9 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs"
              />
              <button
                type="button"
                onClick={loadChannels}
                className="px-3 h-9 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs"
              >
                Search
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {channels.map((c) => (
              <div
                key={String(c.id)}
                className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="font-bold text-sm flex flex-wrap items-center gap-2">
                    <span>{String(c.name)}</span>
                    {Boolean(c.isSuspended) && (
                      <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-500 text-[10px] font-semibold">
                        CHANNEL SUSPENDED
                      </span>
                    )}
                    {Boolean(c.userSuspended) && (
                      <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-500 text-[10px] font-semibold">
                        OWNER SUSPENDED
                      </span>
                    )}
                    {Boolean((c.youtubeSubscribe as YouTubeSubscribeConfig | null | undefined)?.enabled) && (
                      <span className="px-2 py-0.5 rounded bg-[#FF0000]/15 text-[#FF0000] text-[10px] font-semibold">
                        YT Subscribe ON
                      </span>
                    )}
                  </div>
                  <div className="text-zinc-500 font-mono">
                    {String(c.id)} · {String(c.userId)} · {String(c.email)} · {Number(c.subscribersCount)} subs ·{' '}
                    {Number(c.videosCount)} videos
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setYtAssignChannelId(String(c.id));
                      setTab('youtube-subscribe');
                    }}
                    className="px-3 py-1.5 rounded-lg border border-red-500/30 text-red-500 flex items-center gap-1"
                  >
                    <Tv className="w-3.5 h-3.5" /> YouTube Sub
                  </button>
                  <button
                    type="button"
                    onClick={() => setInspectModal({ kind: 'channel', data: c })}
                    className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 flex items-center gap-1"
                  >
                    <Eye className="w-3.5 h-3.5" /> Details
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/channels/${String(c.id)}/suspend`, {
                        method: 'PATCH',
                        body: JSON.stringify({ suspended: !c.isSuspended }),
                      });
                      loadChannels();
                    }}
                    className={`px-3 py-1.5 rounded-lg border flex items-center gap-1 ${
                      c.isSuspended
                        ? 'border-emerald-500/40 text-emerald-500'
                        : 'border-amber-500/40 text-amber-500'
                    }`}
                  >
                    <Ban className="w-3.5 h-3.5" />
                    {c.isSuspended ? 'Unsuspend Channel' : 'Suspend Channel'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/channels/${String(c.id)}`, { method: 'DELETE' });
                      loadChannels();
                      loadOverview();
                    }}
                    className="px-3 py-1.5 rounded-lg text-rose-500 border border-rose-500/30 hover:bg-rose-500/10 flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete Channel
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* VIDEOS & PUBLISH CONTROL */}
      {tab === 'videos' && (
        <div className="p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold">Videos, Publish Status & Download Permissions</h2>
            <div className="flex gap-2">
              <input
                type="text"
                value={videoQuery}
                onChange={(e) => setVideoQuery(e.target.value)}
                placeholder="Search Video ID, title, or channel"
                className="h-9 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs"
              />
              <button
                type="button"
                onClick={loadVideos}
                className="px-3 h-9 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs"
              >
                Search
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {videos.map((v) => (
              <div
                key={v.id}
                className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {v.thumbnailUrl ? (
                    <img
                      src={v.thumbnailUrl}
                      alt={v.title}
                      referrerPolicy="no-referrer"
                      className="w-20 aspect-video rounded-lg object-cover bg-zinc-950 shrink-0"
                    />
                  ) : (
                    <div className="w-20 aspect-video rounded-lg bg-zinc-900 flex items-center justify-center shrink-0">
                      <Play className="w-4 h-4 text-zinc-400" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="font-bold text-sm truncate">{v.title}</div>
                    <div className="text-zinc-500 font-mono truncate">
                      {v.id} · {v.channelName} · {v.sourceType} · {v.category}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                      {(
                        [
                          ['publishHome', 'Home'],
                          ['publishShorts', 'Shorts'],
                          ['publishAll', 'All'],
                          ['publishDiscover', 'Discover'],
                        ] as const
                      ).map(([field, label]) => (
                        <button
                          key={field}
                          type="button"
                          onClick={() => togglePublishFlag(v, field)}
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                            v[field]
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-500'
                              : 'border-zinc-300 dark:border-zinc-700 text-zinc-500'
                          }`}
                        >
                          {label}: {v[field] ? 'ON' : 'OFF'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setInspectModal({ kind: 'video', data: v })}
                    className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 flex items-center gap-1"
                  >
                    <Eye className="w-3.5 h-3.5" /> Details
                  </button>
                  {(v.sourceType === 'upload' || v.sourceType === 'direct') && (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/videos/${v.id}/download-permission`, {
                          method: 'PATCH',
                          body: JSON.stringify({ downloadsEnabled: !v.downloadsEnabled }),
                        });
                        loadVideos();
                      }}
                      className={`px-3 py-1.5 rounded-lg border flex items-center gap-1 ${
                        v.downloadsEnabled
                          ? 'border-emerald-500/40 text-emerald-500'
                          : 'border-zinc-300 dark:border-zinc-700 text-zinc-500'
                      }`}
                    >
                      <Download className="w-3.5 h-3.5" />
                      {v.downloadsEnabled ? 'Downloads Enabled' : 'Downloads Disabled'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setYtAssignVideoId(v.id);
                      setTab('youtube-subscribe');
                    }}
                    className={`px-3 py-1.5 rounded-lg border ${
                      v.youtubeSubscribe?.enabled
                        ? 'border-red-500/40 text-red-500'
                        : 'border-zinc-200 dark:border-zinc-700 text-zinc-500'
                    }`}
                  >
                    {v.youtubeSubscribe?.enabled ? 'YT Sub: ON' : 'YouTube Sub'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPromoVideoId(v.id);
                      setTab('video-promote');
                    }}
                    className="px-3 py-1.5 rounded-lg border border-amber-500/40 text-amber-500"
                  >
                    Promote
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/videos/${v.id}`, { method: 'DELETE' });
                      loadVideos();
                      loadOverview();
                    }}
                    className="px-3 py-1.5 rounded-lg border border-rose-500/30 text-rose-500"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* CREATOR MONETIZATION, 70/30 REVENUE LEDGER & PAYOUT CONSOLE */}
      {tab === 'monetization' && monOverview && (
        <div className="space-y-6">
          {/* Top KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              <div className="text-xs text-zinc-500">Confirmed Gross Revenue</div>
              <div className="text-2xl font-bold mt-1 font-mono tabular-nums">
                ₹{(monOverview.totals.confirmedGrossPaise / 100).toFixed(2)}
              </div>
            </div>
            <div className="p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              <div className="text-xs text-zinc-500">
                Creator Share ({monOverview.settings.creatorSharePercent}%)
              </div>
              <div className="text-2xl font-bold mt-1 font-mono tabular-nums text-emerald-500">
                ₹{(monOverview.totals.confirmedCreatorPaise / 100).toFixed(2)}
              </div>
            </div>
            <div className="p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              <div className="text-xs text-zinc-500">
                HYPER Share ({monOverview.settings.platformSharePercent}%)
              </div>
              <div className="text-2xl font-bold mt-1 font-mono tabular-nums text-sky-500">
                ₹{(monOverview.totals.confirmedPlatformPaise / 100).toFixed(2)}
              </div>
            </div>
            <div className="p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              <div className="text-xs text-zinc-500">Pending Confirmation</div>
              <div className="text-2xl font-bold mt-1 font-mono tabular-nums text-amber-500">
                ₹{(monOverview.totals.pendingGrossPaise / 100).toFixed(2)}
              </div>
            </div>
          </div>

          {/* Policy Settings + Record Video Ad Revenue */}
          <div className="grid lg:grid-cols-2 gap-6">
            {/* Policy Settings */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setMonBusy(true);
                setError('');
                setStatusMsg('');
                try {
                  await apiFetch('/api/admin/monetization/settings', {
                    method: 'PATCH',
                    body: JSON.stringify({
                      creatorSharePercent: Number(monPolicyDraft.creatorSharePercent),
                      minWithdrawalPaise: Math.round(
                        Number(monPolicyDraft.minWithdrawalRupees || 0) * 100
                      ),
                      minSubscribersRequired: Number(monPolicyDraft.minSubscribersRequired),
                      minViewsRequired: Number(monPolicyDraft.minViewsRequired),
                      minVideosRequired: Number(monPolicyDraft.minVideosRequired),
                      autoApproveEligible: monPolicyDraft.autoApproveEligible,
                    }),
                  });
                  setStatusMsg('Updated monetization split & eligibility policy.');
                  await loadMonetizationAdmin();
                } catch (err) {
                  setError(
                    err instanceof Error ? err.message : 'Failed to update monetization policy.'
                  );
                } finally {
                  setMonBusy(false);
                }
              }}
              className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4 text-xs"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <DollarSign className="w-4 h-4 text-emerald-500" />
                  Revenue Split & Eligibility Policy
                </h2>
                <span className="font-mono text-[11px] text-zinc-500">
                  {monPolicyDraft.creatorSharePercent}% / {100 - monPolicyDraft.creatorSharePercent}%
                </span>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-zinc-500 mb-1">Creator Share (%)</label>
                  <input
                    type="number"
                    min={5}
                    max={95}
                    value={monPolicyDraft.creatorSharePercent}
                    onChange={(e) =>
                      setMonPolicyDraft({
                        ...monPolicyDraft,
                        creatorSharePercent: Math.min(
                          95,
                          Math.max(5, Number(e.target.value || 70))
                        ),
                      })
                    }
                    className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-zinc-500 mb-1">Min Withdrawal (₹ INR)</label>
                  <input
                    type="number"
                    step="1"
                    min={1}
                    value={monPolicyDraft.minWithdrawalRupees}
                    onChange={(e) =>
                      setMonPolicyDraft({
                        ...monPolicyDraft,
                        minWithdrawalRupees: e.target.value,
                      })
                    }
                    className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-zinc-500 mb-1">Min Subscribers</label>
                  <input
                    type="number"
                    min={0}
                    value={monPolicyDraft.minSubscribersRequired}
                    onChange={(e) =>
                      setMonPolicyDraft({
                        ...monPolicyDraft,
                        minSubscribersRequired: Number(e.target.value || 0),
                      })
                    }
                    className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-zinc-500 mb-1">Min Channel Views</label>
                  <input
                    type="number"
                    min={0}
                    value={monPolicyDraft.minViewsRequired}
                    onChange={(e) =>
                      setMonPolicyDraft({
                        ...monPolicyDraft,
                        minViewsRequired: Number(e.target.value || 0),
                      })
                    }
                    className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-zinc-500 mb-1">Min Hosted Videos</label>
                  <input
                    type="number"
                    min={0}
                    value={monPolicyDraft.minVideosRequired}
                    onChange={(e) =>
                      setMonPolicyDraft({
                        ...monPolicyDraft,
                        minVideosRequired: Number(e.target.value || 0),
                      })
                    }
                    className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono"
                  />
                </div>
                <label className="flex items-center justify-between px-3 h-10 rounded-xl border border-zinc-200 dark:border-zinc-800 cursor-pointer self-end">
                  <span>Auto-approve eligible channels</span>
                  <input
                    type="checkbox"
                    checked={monPolicyDraft.autoApproveEligible}
                    onChange={(e) =>
                      setMonPolicyDraft({
                        ...monPolicyDraft,
                        autoApproveEligible: e.target.checked,
                      })
                    }
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={monBusy}
                className="h-10 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold"
              >
                Save Policy Settings
              </button>
            </form>

            {/* Record Verified Ad Revenue */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setMonBusy(true);
                setError('');
                setStatusMsg('');
                try {
                  await apiFetch('/api/admin/monetization/revenues', {
                    method: 'POST',
                    body: JSON.stringify({
                      videoId: revVideoId,
                      grossRupees: Number(revGrossRupees),
                      periodMonth: revPeriodMonth,
                      confirmImmediately: revConfirmNow,
                      notes: revNotes,
                    }),
                  });
                  setStatusMsg(
                    revConfirmNow
                      ? 'Revenue recorded and confirmed into creator available wallet.'
                      : 'Revenue recorded as pending confirmation.'
                  );
                  setRevGrossRupees('');
                  setRevNotes('');
                  await loadMonetizationAdmin();
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Failed to record revenue.');
                } finally {
                  setMonBusy(false);
                }
              }}
              className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-rose-500" />
                  Record Settled Video Ad Revenue
                </h2>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const token = getMemorySessionToken();
                      const res = await fetch('/api/admin/monetization/export.csv', {
                        credentials: 'include',
                        headers: token ? { Authorization: `Bearer ${token}` } : {},
                      });
                      if (!res.ok) throw new Error('Export failed.');
                      const blob = await res.blob();
                      const url = URL.createObjectURL(blob);
                      const link = document.createElement('a');
                      link.href = url;
                      link.download = 'hyper-monetization-ledger.csv';
                      document.body.appendChild(link);
                      link.click();
                      link.remove();
                      URL.revokeObjectURL(url);
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Failed to export CSV.');
                    }
                  }}
                  className="inline-flex items-center gap-1 text-sky-500 hover:underline font-semibold"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Export Ledger CSV
                </button>
              </div>

              <div>
                <label className="block text-zinc-500 mb-1">
                  HYPER-Hosted Video ({monOverview.monetizableVideos.length} eligible)
                </label>
                <select
                  required
                  value={revVideoId}
                  onChange={(e) => setRevVideoId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800"
                >
                  {monOverview.monetizableVideos.length === 0 ? (
                    <option value="">No uploaded / direct videos available</option>
                  ) : (
                    monOverview.monetizableVideos.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.title} — {v.channelName} ({v.adImpressions} ad views)
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-zinc-500 mb-1">Gross AdSense/IMA Revenue (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={revGrossRupees}
                    onChange={(e) => setRevGrossRupees(e.target.value)}
                    placeholder="100.00"
                    className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-zinc-500 mb-1">Billing Month</label>
                  <input
                    type="month"
                    required
                    value={revPeriodMonth}
                    onChange={(e) => setRevPeriodMonth(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono"
                  />
                </div>
              </div>

              {Number(revGrossRupees) > 0 && (() => {
                const gPaise = Math.round(Number(revGrossRupees) * 100);
                const cPaise = Math.floor((gPaise * monOverview.settings.creatorSharePercent) / 100);
                const pPaise = gPaise - cPaise;
                return (
                  <div className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between font-mono text-[11px]">
                    <span className="text-emerald-500">
                      Creator ({monOverview.settings.creatorSharePercent}%): ₹{(cPaise / 100).toFixed(2)}
                    </span>
                    <span className="text-sky-500">
                      HYPER ({monOverview.settings.platformSharePercent}%): ₹{(pPaise / 100).toFixed(2)}
                    </span>
                  </div>
                );
              })()}

              <div className="grid sm:grid-cols-2 gap-3 items-center">
                <input
                  type="text"
                  value={revNotes}
                  onChange={(e) => setRevNotes(e.target.value)}
                  placeholder="Report reference / notes (optional)"
                  className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800"
                />
                <label className="flex items-center justify-between px-3 h-10 rounded-xl border border-zinc-200 dark:border-zinc-800 cursor-pointer">
                  <span>Confirm & credit wallet now</span>
                  <input
                    type="checkbox"
                    checked={revConfirmNow}
                    onChange={(e) => setRevConfirmNow(e.target.checked)}
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={monBusy || !revVideoId}
                className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold"
              >
                Record Revenue Entry
              </button>
            </form>
          </div>

          {/* Creator Applications Queue */}
          <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-3 text-xs">
            <h2 className="text-sm font-bold">Creator Monetization Applications ({monOverview.applications.length})</h2>
            {monOverview.applications.length === 0 ? (
              <p className="text-zinc-500">No creator applications yet.</p>
            ) : (
              <div className="space-y-2">
                {monOverview.applications.map((a) => (
                  <div
                    key={a.userId}
                    className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-bold">
                        {a.channelName}{' '}
                        <span className="font-normal text-zinc-500">({a.email})</span>
                      </div>
                      <div className="text-zinc-500 mt-0.5">
                        {a.subscribersCount} subs · {a.videosCount} videos · {a.viewsCount} views ·{' '}
                        <span className="uppercase font-semibold">{a.status}</span>
                      </div>
                      {a.applicationNote && (
                        <div className="text-zinc-400 mt-0.5">Note: {a.applicationNote}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {(['approved', 'rejected', 'suspended'] as const).map((dec) => (
                        <button
                          key={dec}
                          type="button"
                          disabled={monBusy || a.status === dec}
                          onClick={async () => {
                            setMonBusy(true);
                            try {
                              await apiFetch(
                                `/api/admin/monetization/applications/${encodeURIComponent(a.userId)}/decision`,
                                {
                                  method: 'POST',
                                  body: JSON.stringify({ status: dec }),
                                }
                              );
                              setStatusMsg(`Updated ${a.channelName} monetization to ${dec}.`);
                              await loadMonetizationAdmin();
                            } catch (err) {
                              setError(err instanceof Error ? err.message : 'Decision failed.');
                            } finally {
                              setMonBusy(false);
                            }
                          }}
                          className={`px-3 py-1.5 rounded-lg border capitalize font-semibold disabled:opacity-40 ${
                            dec === 'approved'
                              ? 'border-emerald-500/40 text-emerald-500'
                              : dec === 'rejected'
                                ? 'border-rose-500/40 text-rose-500'
                                : 'border-amber-500/40 text-amber-500'
                          }`}
                        >
                          {dec}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Video Revenues Ledger */}
          <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-3 text-xs">
            <h2 className="text-sm font-bold">Video Revenue Confirmation Ledger ({monOverview.revenues.length})</h2>
            {monOverview.revenues.length === 0 ? (
              <p className="text-zinc-500">No revenue records entered yet.</p>
            ) : (
              <div className="space-y-2">
                {monOverview.revenues.map((r) => (
                  <div
                    key={r.id}
                    className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-bold">
                        {r.videoTitle}{' '}
                        <span className="font-mono text-zinc-500 font-normal">({r.periodMonth})</span>
                      </div>
                      <div className="text-zinc-500 font-mono mt-0.5">
                        {r.creatorName} · Gross ₹{(r.grossRevenuePaise / 100).toFixed(2)} · Creator ₹
                        {(r.creatorSharePaise / 100).toFixed(2)} · HYPER ₹
                        {(r.platformSharePaise / 100).toFixed(2)} ·{' '}
                        <span className="uppercase font-bold">{r.status}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {r.status === 'pending' && (
                        <button
                          type="button"
                          disabled={monBusy}
                          onClick={async () => {
                            setMonBusy(true);
                            try {
                              await apiFetch(
                                `/api/admin/monetization/revenues/${encodeURIComponent(r.id)}/confirm`,
                                { method: 'POST' }
                              );
                              setStatusMsg('Confirmed revenue and credited creator available wallet.');
                              await loadMonetizationAdmin();
                            } catch (err) {
                              setError(err instanceof Error ? err.message : 'Confirm failed.');
                            } finally {
                              setMonBusy(false);
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                        >
                          Confirm Credit
                        </button>
                      )}
                      {r.status !== 'reversed' && (
                        <button
                          type="button"
                          disabled={monBusy}
                          onClick={async () => {
                            setMonBusy(true);
                            try {
                              await apiFetch(
                                `/api/admin/monetization/revenues/${encodeURIComponent(r.id)}/reverse`,
                                {
                                  method: 'POST',
                                  body: JSON.stringify({ reason: 'Admin ledger adjustment' }),
                                }
                              );
                              setStatusMsg('Reversed revenue ledger entry.');
                              await loadMonetizationAdmin();
                            } catch (err) {
                              setError(err instanceof Error ? err.message : 'Reverse failed.');
                            } finally {
                              setMonBusy(false);
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg border border-rose-500/40 text-rose-500 font-semibold"
                        >
                          Reverse
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Creator Wallets + Freeze Controls */}
          <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-3 text-xs">
            <h2 className="text-sm font-bold">Creator Wallets ({monOverview.wallets.length})</h2>
            {monOverview.wallets.length === 0 ? (
              <p className="text-zinc-500">No creator wallets initialized yet.</p>
            ) : (
              <div className="space-y-2">
                {monOverview.wallets.map((w) => (
                  <div
                    key={w.userId}
                    className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-bold">
                        {w.channelName} <span className="font-normal text-zinc-500">({w.email})</span>
                      </div>
                      <div className="text-zinc-500 font-mono tabular-nums mt-0.5">
                        Available ₹{(w.availablePaise / 100).toFixed(2)} · Pending ₹
                        {(w.pendingPaise / 100).toFixed(2)} · Lifetime ₹
                        {(w.lifetimeEarnedPaise / 100).toFixed(2)} · Withdrawn ₹
                        {(w.totalWithdrawnPaise / 100).toFixed(2)}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={monBusy}
                      onClick={async () => {
                        setMonBusy(true);
                        try {
                          await apiFetch(
                            `/api/admin/monetization/wallets/${encodeURIComponent(w.userId)}/freeze`,
                            {
                              method: 'POST',
                              body: JSON.stringify({
                                isFrozen: !w.isFrozen,
                                frozenReason: !w.isFrozen ? 'Compliance review' : '',
                              }),
                            }
                          );
                          setStatusMsg(
                            !w.isFrozen ? `Froze wallet for ${w.channelName}.` : `Unfroze wallet for ${w.channelName}.`
                          );
                          await loadMonetizationAdmin();
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Wallet update failed.');
                        } finally {
                          setMonBusy(false);
                        }
                      }}
                      className={`px-3 py-1.5 rounded-lg border font-semibold ${
                        w.isFrozen
                          ? 'border-emerald-500/40 text-emerald-500'
                          : 'border-amber-500/40 text-amber-500'
                      }`}
                    >
                      {w.isFrozen ? 'Unfreeze Wallet' : 'Freeze Wallet'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Creator Withdrawal Requests & Encrypted Payout Inspection */}
          <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold flex items-center gap-2">
                <Landmark className="w-4 h-4 text-emerald-500" />
                Creator Withdrawal Queue ({monOverview.withdrawals.length})
              </h2>
              <div className="text-[11px] text-zinc-500 font-mono">
                Pending/Active: {monOverview.totals.pendingWithdrawalsCount ?? 0} · Settled Paid: ₹
                {((monOverview.totals.totalPaidOutPaise ?? 0) / 100).toFixed(2)}
              </div>
            </div>

            {payoutInspect && (
              <AdminPayoutDetailsPanel
                detail={payoutInspect}
                onClose={() => setPayoutInspect(null)}
                onRefreshAll={async () => {
                  await loadMonetizationAdmin();
                  try {
                    const refreshed = await apiFetch<InspectedPayoutDetail>(
                      `/api/admin/monetization/withdrawals/${encodeURIComponent(payoutInspect.id)}/payout-details`
                    );
                    setPayoutInspect(refreshed);
                  } catch {
                    // ignore if missing
                  }
                }}
                onStatusMsg={(msg) => setStatusMsg(msg)}
                onErrorMsg={(msg) => setError(msg)}
              />
            )}

            {monOverview.withdrawals.length === 0 ? (
              <p className="text-zinc-500">No withdrawal requests submitted yet.</p>
            ) : (
              <div className="space-y-3">
                {monOverview.withdrawals.map((w) => (
                  <div
                    key={w.id}
                    className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold flex flex-wrap items-center gap-2">
                          <span className="font-mono">₹{(w.amountPaise / 100).toFixed(2)}</span>
                          <span>· {w.creatorFullName || w.channelName || w.creatorName}</span>
                          {w.creatorUsername && (
                            <span className="font-mono font-normal text-zinc-400">@{w.creatorUsername}</span>
                          )}
                          <span className="font-normal text-zinc-500">({w.creatorEmail})</span>
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${getAdminWithdrawalBadge(w.status)}`}
                          >
                            {w.status.replace('_', ' ')}
                          </span>
                        </div>
                        <div className="text-zinc-500 font-mono mt-0.5">
                          {w.id} · {w.method.toUpperCase()} ·{' '}
                          {w.method === 'upi_id'
                            ? w.upiId
                            : w.method === 'bank_account'
                              ? `${w.bankHolderName} (${w.bankName || 'Bank'}) ${w.bankAccountMasked} (${w.bankIfsc})`
                              : 'Authenticated UPI QR Uploaded'}
                          {' · '}
                          {new Date(w.createdAt).toLocaleString()}
                        </div>
                        {w.payoutReference && (
                          <div className="text-emerald-500 font-mono mt-0.5">
                            UTR: {w.payoutReference}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const det = await apiFetch<InspectedPayoutDetail>(
                              `/api/admin/monetization/withdrawals/${encodeURIComponent(w.id)}/payout-details`
                            );
                            setPayoutInspect(det);
                          } catch (err) {
                            setError(err instanceof Error ? err.message : 'Failed to inspect details.');
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg border border-sky-500/40 text-sky-500 font-semibold hover:bg-sky-500/10"
                      >
                        Inspect Payment Details
                      </button>
                    </div>

                    {w.status !== 'paid' && w.status !== 'rejected' && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {w.status === 'pending' && (
                          <button
                            type="button"
                            disabled={monBusy}
                            onClick={async () => {
                              setMonBusy(true);
                              try {
                                await apiFetch(
                                  `/api/admin/monetization/withdrawals/${encodeURIComponent(w.id)}/action`,
                                  {
                                    method: 'POST',
                                    body: JSON.stringify({ action: 'approve' }),
                                  }
                                );
                                setStatusMsg('Withdrawal approved for settlement.');
                                await loadMonetizationAdmin();
                              } catch (err) {
                                setError(err instanceof Error ? err.message : 'Approve failed.');
                              } finally {
                                setMonBusy(false);
                              }
                            }}
                            className="px-3 py-1.5 rounded-lg border border-sky-500/40 text-sky-500 font-semibold"
                          >
                            Approve
                          </button>
                        )}
                        <input
                          type="text"
                          value={utrDrafts[w.id] || ''}
                          onChange={(e) =>
                            setUtrDrafts({ ...utrDrafts, [w.id]: e.target.value })
                          }
                          placeholder="Real UTR / Txn Reference ID"
                          className="h-8 px-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono"
                        />
                        <button
                          type="button"
                          disabled={monBusy}
                          onClick={async () => {
                            setMonBusy(true);
                            try {
                              await apiFetch(
                                `/api/admin/monetization/withdrawals/${encodeURIComponent(w.id)}/action`,
                                {
                                  method: 'POST',
                                  body: JSON.stringify({
                                    action: 'mark_paid',
                                    payoutReference: utrDrafts[w.id] || '',
                                  }),
                                }
                              );
                              setStatusMsg('Withdrawal marked paid with UTR reference.');
                              await loadMonetizationAdmin();
                            } catch (err) {
                              setError(err instanceof Error ? err.message : 'Mark paid failed.');
                            } finally {
                              setMonBusy(false);
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                        >
                          Mark Paid
                        </button>
                        <button
                          type="button"
                          disabled={monBusy}
                          onClick={async () => {
                            setMonBusy(true);
                            try {
                              await apiFetch(
                                `/api/admin/monetization/withdrawals/${encodeURIComponent(w.id)}/action`,
                                {
                                  method: 'POST',
                                  body: JSON.stringify({
                                    action: 'reject',
                                    adminNote: 'Rejected & refunded to available wallet',
                                  }),
                                }
                              );
                              setStatusMsg('Withdrawal rejected & balance refunded to creator wallet.');
                              await loadMonetizationAdmin();
                            } catch (err) {
                              setError(err instanceof Error ? err.message : 'Reject failed.');
                            } finally {
                              setMonBusy(false);
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg border border-rose-500/40 text-rose-500 font-semibold"
                        >
                          Reject (Refund Balance)
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <AdminPaymentHistoryTable
            items={monOverview.paymentHistory || monOverview.withdrawals}
            onInspect={async (wId) => {
              try {
                const det = await apiFetch<InspectedPayoutDetail>(
                  `/api/admin/monetization/withdrawals/${encodeURIComponent(wId)}/payout-details`
                );
                setPayoutInspect(det);
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Failed to load payment details.');
              }
            }}
          />
        </div>
      )}

      {/* REPORTS */}
      {tab === 'reports' && (
        <div className="p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <Flag className="w-4 h-4 text-rose-500" />
            Moderation Reports
          </h2>
          {reports.length === 0 ? (
            <p className="text-xs text-zinc-500">No reports filed.</p>
          ) : (
            reports.map((r) => (
              <div
                key={r.id}
                className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="font-bold">
                    {r.targetType.toUpperCase()}: <span className="font-mono">{r.targetId}</span>
                  </div>
                  <div className="text-zinc-500">
                    Reason: {r.reason} · By @{r.reporterUsername}
                  </div>
                  {r.details && <div className="text-zinc-400">{r.details}</div>}
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold uppercase text-amber-500">{r.status}</span>
                  {(['reviewed', 'resolved', 'dismissed'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/reports/${r.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ status: st }),
                        });
                        loadReports();
                        loadOverview();
                      }}
                      className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 capitalize hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      <CheckCircle2 className="w-3 h-3 inline mr-1" />
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* AUDIT LOG */}
      {tab === 'audit-logs' && (
        <div className="p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Activity className="w-4 h-4 text-rose-500" />
              Admin Action History & Audit Log
            </h2>
            <button
              type="button"
              onClick={loadAuditLogs}
              className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs"
            >
              Refresh
            </button>
          </div>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-zinc-500">No admin actions logged yet.</p>
          ) : (
            <div className="space-y-2">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-semibold">
                      <span className="font-mono text-rose-500">{log.action}</span> ·{' '}
                      {log.targetType.toUpperCase()} <span className="font-mono">{log.targetId}</span>
                    </div>
                    <div className="text-zinc-500 mt-0.5">{log.details}</div>
                  </div>
                  <div className="text-right text-[11px] text-zinc-500 font-mono">
                    <div>{log.adminEmail}</div>
                    <div>{new Date(log.createdAt).toLocaleString()}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* DETAIL INSPECTION MODAL */}
      {inspectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold capitalize">
                {inspectModal.kind} Full Details
              </h3>
              <button
                type="button"
                onClick={() => setInspectModal(null)}
                className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {inspectModal.kind === 'user' && (
              <div className="space-y-2 text-xs">
                <div><span className="text-zinc-500">User ID:</span> <span className="font-mono">{String(inspectModal.data.id)}</span></div>
                <div><span className="text-zinc-500">Email:</span> {String(inspectModal.data.email)}</div>
                <div><span className="text-zinc-500">Display Name:</span> {String(inspectModal.data.displayName)}</div>
                <div><span className="text-zinc-500">Username:</span> @{String(inspectModal.data.username)}</div>
                <div><span className="text-zinc-500">Bio:</span> {String(inspectModal.data.bio || '—')}</div>
                <div><span className="text-zinc-500">Channel ID:</span> <span className="font-mono">{String(inspectModal.data.channelId || '—')}</span></div>
                <div><span className="text-zinc-500">Channel Name:</span> {String(inspectModal.data.channelName || '—')}</div>
                <div><span className="text-zinc-500">Channel Status:</span> {inspectModal.data.channelSuspended ? 'Suspended' : 'Active'}</div>
                <div><span className="text-zinc-500">User Status:</span> {inspectModal.data.isSuspended ? 'Suspended' : 'Active'}</div>
                <div><span className="text-zinc-500">Privacy:</span> {inspectModal.data.isPrivate ? 'Private' : 'Public'}</div>
                <div><span className="text-zinc-500">Joined:</span> {new Date(Number(inspectModal.data.createdAt)).toLocaleString()}</div>
              </div>
            )}
            {inspectModal.kind === 'channel' && (
              <div className="space-y-2 text-xs">
                <div><span className="text-zinc-500">Channel ID:</span> <span className="font-mono">{String(inspectModal.data.id)}</span></div>
                <div><span className="text-zinc-500">Channel Name:</span> {String(inspectModal.data.name)}</div>
                <div><span className="text-zinc-500">Handle:</span> {String(inspectModal.data.handle)}</div>
                <div><span className="text-zinc-500">Owner User ID:</span> <span className="font-mono">{String(inspectModal.data.userId)}</span></div>
                <div><span className="text-zinc-500">Owner Email:</span> {String(inspectModal.data.email)}</div>
                <div><span className="text-zinc-500">Description:</span> {String(inspectModal.data.description || '—')}</div>
                <div><span className="text-zinc-500">Subscribers:</span> {Number(inspectModal.data.subscribersCount)}</div>
                <div><span className="text-zinc-500">Videos Count:</span> {Number(inspectModal.data.videosCount)}</div>
                <div><span className="text-zinc-500">Channel Status:</span> {inspectModal.data.isSuspended ? 'Suspended' : 'Active'}</div>
                <div><span className="text-zinc-500">Created:</span> {new Date(Number(inspectModal.data.createdAt)).toLocaleString()}</div>
              </div>
            )}
            {inspectModal.kind === 'video' && (
              <div className="space-y-2 text-xs">
                <div><span className="text-zinc-500">Video ID:</span> <span className="font-mono">{inspectModal.data.id}</span></div>
                <div><span className="text-zinc-500">Title:</span> {inspectModal.data.title}</div>
                <div><span className="text-zinc-500">Channel:</span> {inspectModal.data.channelName} (<span className="font-mono">{inspectModal.data.channelId}</span>)</div>
                <div><span className="text-zinc-500">Owner User ID:</span> <span className="font-mono">{inspectModal.data.userId}</span></div>
                <div><span className="text-zinc-500">Source Type:</span> {inspectModal.data.sourceType}</div>
                <div><span className="text-zinc-500">Category:</span> {inspectModal.data.category}</div>
                <div><span className="text-zinc-500">Views / Likes / Comments:</span> {inspectModal.data.viewsCount} / {inspectModal.data.likesCount} / {inspectModal.data.commentsCount}</div>
                <div><span className="text-zinc-500">External URL:</span> <span className="break-all">{inspectModal.data.externalUrl || inspectModal.data.videoUrl}</span></div>
                <div><span className="text-zinc-500">Description:</span> {inspectModal.data.description || '—'}</div>
                <div><span className="text-zinc-500">Created:</span> {new Date(inspectModal.data.createdAt).toLocaleString()}</div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
