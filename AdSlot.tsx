import React, { useEffect, useRef } from 'react';
import { Megaphone } from 'lucide-react';
import { useAds } from '../contexts/AdsContext';
import { canServeRealAdSenseSlot, ensureAdSenseScriptLoaded, pushAdSenseSlot } from '../lib/adsense';
import type { AdSlotKey } from '../types';

interface AdSlotProps {
  slotKey: AdSlotKey;
  variant?: 'leaderboard' | 'banner' | 'native' | 'compact' | 'rectangle' | 'responsive';
  className?: string;
}

export function AdSlot({ slotKey, variant = 'responsive', className = '' }: AdSlotProps) {
  const { globalConfig, getSlot } = useAds();
  const slot = getSlot(slotKey);
  const pushedKeyRef = useRef<string>('');

  const serveRealAd = canServeRealAdSenseSlot(globalConfig, slot);

  useEffect(() => {
    if (!serveRealAd || !globalConfig || !slot) return;
    const renderKey = `${globalConfig.adsensePublisherId}:${slot.slotKey}:${slot.adUnitId}`;
    if (pushedKeyRef.current === renderKey) return;
    pushedKeyRef.current = renderKey;
    if (ensureAdSenseScriptLoaded(globalConfig)) {
      pushAdSenseSlot();
    }
  }, [serveRealAd, globalConfig, slot]);

  // Collapse completely with zero blank space if ads master is disabled or slot is disabled
  if (!globalConfig || !globalConfig.adsMasterEnabled || !slot || !slot.enabled) {
    return null;
  }

  // Before Google Approval (or before unit IDs are added): show clean placeholder only if enabled
  if (!serveRealAd && !globalConfig.showPlaceholders) {
    return null;
  }

  const resolvedVariant =
    variant && (variant as string) !== 'responsive'
      ? variant
      : slot.format === 'leaderboard'
        ? 'leaderboard'
        : slot.format === 'native'
          ? 'native'
          : slot.format === 'rectangle'
            ? 'rectangle'
            : 'banner';

  const containerSizeClass =
    resolvedVariant === 'leaderboard'
      ? 'min-h-[88px] sm:min-h-[96px] px-4 py-3'
      : resolvedVariant === 'native'
        ? 'min-h-[120px] p-4'
        : resolvedVariant === 'compact'
          ? 'min-h-[76px] px-3 py-2.5'
          : resolvedVariant === 'rectangle'
            ? 'min-h-[180px] p-4'
            : 'min-h-[84px] px-4 py-3';

  return (
    <aside
      aria-label={`Advertisement - ${slot.label}`}
      data-ad-slot={slot.slotKey}
      data-ad-platform={slot.platform}
      className={`w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 transition-colors ${containerSizeClass} ${className}`}
    >
      {serveRealAd ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
            <span className="font-medium tracking-tight">Sponsored Advertisement</span>
            <span className="font-mono tabular-nums">{slot.slotKey}</span>
          </div>
          <ins
            className="adsbygoogle block w-full overflow-hidden"
            style={{ display: 'block' }}
            data-ad-client={globalConfig.adsensePublisherId}
            data-ad-slot={slot.adUnitId}
            data-ad-format={slot.format === 'rectangle' ? 'rectangle' : 'auto'}
            data-full-width-responsive="true"
            data-npa={globalConfig.personalizedAdsDefault ? '0' : '1'}
          />
        </div>
      ) : (
        <div className="h-full flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center shrink-0">
              <Megaphone className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                  Sponsored Advertisement
                </span>
                <span aria-hidden="true" className="text-zinc-400">
                  ·
                </span>
                <span className="text-zinc-600 dark:text-zinc-300 truncate">{slot.label}</span>
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                {slot.placement} · Future-ready Google AdSense space
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400 font-mono tabular-nums shrink-0">
            <span>{slot.format}</span>
            <span aria-hidden="true">·</span>
            <span>{slot.adUnitId ? `Unit ${slot.adUnitId}` : 'Awaiting Ad Unit ID'}</span>
          </div>
        </div>
      )}
    </aside>
  );
}
