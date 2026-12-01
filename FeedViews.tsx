import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ExternalLink, RefreshCw, UploadCloud } from 'lucide-react';
import { useAds } from '../contexts/AdsContext';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch, formatCount, VIDEO_CATEGORIES } from '../lib/api';
import type { ChannelSummary, PostItem, VideoItem } from '../types';
import { AdSlot } from './AdSlot';
import { PostCard } from './PostCard';
import { PullToRefresh } from './PullToRefresh';
import { VideoCard } from './VideoCard';

interface FeedViewsProps {
  feed: 'home' | 'all' | 'discover' | 'subscriptions';
  onWatch: (video: VideoItem) => void;
  onOpenChannel: (channelId: string) => void;
  onNavigateUpload: () => void;
  onPromoteVideo?: (videoId: string) => void;
}

export function FeedViews({
  feed,
  onWatch,
  onOpenChannel,
  onNavigateUpload,
  onPromoteVideo,
}: FeedViewsProps) {
  const { user, openAuthModal } = useAuth();
  const { refreshAdsConfig } = useAds();
  const [categoryByFeed, setCategoryByFeed] = useState<Record<string, string>>({
    home: 'All',
    all: 'All',
    discover: 'All',
    subscriptions: 'All',
  });
  const category = categoryByFeed[feed] || 'All';
  const setCategory = (cat: string) => {
    setCategoryByFeed((prev) => ({ ...prev, [feed]: cat }));
  };

  const [homeContentFilter, setHomeContentFilter] = useState<'all' | 'videos' | 'posts'>('all');
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [promotedChannels, setPromotedChannels] = useState<ChannelSummary[]>([]);
  const [channelsSearch, setChannelsSearch] = useState<ChannelSummary[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  const fetchFeed = useCallback(
    async (targetPage: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams({
          feed,
          category,
          page: String(targetPage),
          limit: '24',
        });
        const [data, postsData] = await Promise.all([
          apiFetch<{
            videos: VideoItem[];
            promotedChannels?: ChannelSummary[];
            hasMore: boolean;
          }>(`/api/videos/feed?${params.toString()}`),
          feed === 'home' && !append
            ? apiFetch<{ posts: PostItem[] }>('/api/posts/feed?limit=15').catch(() => ({
                posts: [] as PostItem[],
              }))
            : Promise.resolve(null),
        ]);

        setVideos((prev) => {
          if (!append) return data.videos;
          const seen = new Set(prev.map((v) => v.id));
          return [...prev, ...data.videos.filter((v) => !seen.has(v.id))];
        });

        if (postsData && !append) {
          setPosts(postsData.posts || []);
        } else if (feed !== 'home' && !append) {
          setPosts([]);
        }

        if (!append) {
          setPromotedChannels(data.promotedChannels || []);
        }
        setHasMore(data.hasMore);
        setPage(targetPage);

        if (!append && feed === 'discover') {
          const chRes = await apiFetch<{ channels: ChannelSummary[] }>('/api/channels');
          setChannelsSearch(chRes.channels);
        } else if (!append) {
          setChannelsSearch([]);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load feed.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [feed, category]
  );

  useEffect(() => {
    fetchFeed(1, false);
  }, [fetchFeed]);

  const handlePullRefresh = useCallback(async () => {
    await Promise.all([fetchFeed(1, false), refreshAdsConfig()]);
  }, [fetchFeed, refreshAdsConfig]);

  // Infinite scroll observer
  useEffect(() => {
    if (!hasMore || loading || loadingMore) return;
    const el = loadMoreRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !loadingMore && hasMore) {
          fetchFeed(page + 1, true);
        }
      },
      { rootMargin: '260px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, loading, loadingMore, page, fetchFeed]);

  // Sync subscription state across cards & tabs
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{
        channelId: string;
        subscribed: boolean;
        subscribersCount: number;
      }>).detail;
      if (!detail) return;
      const updateCh = (ch: ChannelSummary) =>
        ch.id === detail.channelId
          ? { ...ch, isSubscribed: detail.subscribed, subscribersCount: detail.subscribersCount }
          : ch;
      const updateVid = (v: VideoItem) =>
        v.channelId === detail.channelId
          ? { ...v, isSubscribed: detail.subscribed, channelSubscribers: detail.subscribersCount }
          : v;

      setPromotedChannels((prev) => prev.map(updateCh));
      setChannelsSearch((prev) => prev.map(updateCh));
      setVideos((prev) => prev.map(updateVid));

      if (feed === 'subscriptions' && !detail.subscribed) {
        fetchFeed(1, false);
      }
    };
    window.addEventListener('hyper:sub-changed', handler);
    return () => window.removeEventListener('hyper:sub-changed', handler);
  }, [feed, fetchFeed]);

  const toggleChannelSub = async (e: React.MouseEvent, ch: ChannelSummary) => {
    e.stopPropagation();
    if (!user) return openAuthModal('login');
    if (ch.userId === user.id) return;
    const res = await apiFetch<{ subscribed: boolean; subscribersCount: number }>(
      `/api/channels/${encodeURIComponent(ch.id)}/subscribe`,
      { method: 'POST' }
    );
    window.dispatchEvent(
      new CustomEvent('hyper:sub-changed', {
        detail: {
          channelId: ch.id,
          subscribed: res.subscribed,
          subscribersCount: res.subscribersCount,
        },
      })
    );
  };

  const titleMap: Record<typeof feed, string> = {
    home: 'Home',
    all: 'All Videos',
    discover: 'Discover',
    subscriptions: 'Subscriptions',
  };

  if (feed === 'subscriptions' && !user) {
    return (
      <PullToRefresh onRefresh={handlePullRefresh} disabled={loading}>
        <div className="max-w-xl mx-auto py-16 text-center space-y-4">
          <h2 className="text-xl font-bold">Sign in to view Subscriptions</h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Follow creators and channels to see their latest videos and Shorts here.
          </p>
          <button
            onClick={() => openAuthModal('login')}
            className="px-5 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700"
          >
            Sign In
          </button>
        </div>
      </PullToRefresh>
    );
  }

  return (
    <PullToRefresh onRefresh={handlePullRefresh} disabled={loading}>
      <div className="space-y-6">
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h1 className="text-xl font-bold tracking-tight">{titleMap[feed]}</h1>
              {feed === 'home' && (
                <div className="inline-flex rounded-xl bg-zinc-200/70 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-0.5 text-xs">
                  {(
                    [
                      ['all', 'All'],
                      ['videos', 'Videos'],
                      ['posts', `Posts${posts.length > 0 ? ` (${posts.length})` : ''}`],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setHomeContentFilter(id)}
                      className={`px-3 py-1.5 rounded-lg font-semibold transition-colors ${
                        homeContentFilter === id
                          ? 'bg-rose-600 text-white'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={handlePullRefresh}
              className="min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-medium flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {!(feed === 'home' && homeContentFilter === 'posts') && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {VIDEO_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    category === cat
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                      : 'bg-zinc-200/70 text-zinc-700 hover:bg-zinc-300/80 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Feed-level Top Advertisement Slots (Position #1 before Promoted Channels & Videos; collapses to 0px if disabled) */}
        {feed === 'home' && <AdSlot slotKey="home_top" variant="leaderboard" />}
        {feed === 'all' && <AdSlot slotKey="all_feed" variant="banner" />}
        {feed === 'discover' && <AdSlot slotKey="discover_feed" variant="banner" />}

      {feed !== 'home' && promotedChannels.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
            Featured Channels
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {promotedChannels.map((ch) => (
              <div
                key={ch.id}
                onClick={() => onOpenChannel(ch.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') onOpenChannel(ch.id);
                }}
                className="flex items-center gap-3 p-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-rose-500/50 text-left transition-colors cursor-pointer"
              >
                <div className="w-11 h-11 rounded-full overflow-hidden bg-zinc-200 dark:bg-zinc-800 shrink-0 flex items-center justify-center text-xs font-bold">
                  {ch.avatarUrl ? (
                    <img
                      src={ch.avatarUrl}
                      alt={ch.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    ch.name.slice(0, 2).toUpperCase()
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold truncate">{ch.name}</div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate tabular-nums">
                    {formatCount(ch.subscribersCount)} subscribers · Promoted
                  </div>
                </div>
                {user?.id !== ch.userId && (
                  <button
                    type="button"
                    onClick={(e) => toggleChannelSub(e, ch)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold shrink-0 inline-flex items-center gap-1 ${
                      ch.isSubscribed
                        ? 'bg-zinc-200 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200'
                        : 'bg-rose-600 text-white hover:bg-rose-700'
                    }`}
                  >
                    {ch.isSubscribed && <Check className="w-3 h-3" />}
                    {ch.isSubscribed ? 'Subscribed' : 'Subscribe'}
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

        {feed === 'discover' && channelsSearch.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
            Channels
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {channelsSearch.slice(0, 8).map((ch) => (
              <div
                key={ch.id}
                onClick={() => onOpenChannel(ch.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') onOpenChannel(ch.id);
                }}
                className="flex items-center gap-3 p-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600 text-left transition-colors cursor-pointer"
              >
                <div className="w-10 h-10 rounded-full overflow-hidden bg-zinc-200 dark:bg-zinc-800 shrink-0 flex items-center justify-center text-xs font-bold">
                  {ch.avatarUrl ? (
                    <img
                      src={ch.avatarUrl}
                      alt={ch.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    ch.name.slice(0, 2).toUpperCase()
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold truncate">{ch.name}</div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate tabular-nums">
                    {ch.handle} · {formatCount(ch.subscribersCount)} subs
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {user?.id !== ch.userId && (
                    <button
                      type="button"
                      onClick={(e) => toggleChannelSub(e, ch)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 ${
                        ch.isSubscribed
                          ? 'bg-zinc-200 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200'
                          : 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                      }`}
                    >
                      {ch.isSubscribed && <Check className="w-3 h-3" />}
                      {ch.isSubscribed ? 'Subscribed' : 'Subscribe'}
                    </button>
                  )}
                  {ch.youtubeSubscribe?.enabled && (
                    <a
                      href={ch.youtubeSubscribe.subscribeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="px-2 py-1.5 rounded-lg bg-[#FF0000] hover:bg-red-700 text-white text-[10px] font-semibold inline-flex items-center gap-1"
                      title={`YouTube Subscribe: ${ch.youtubeSubscribe.channelName}`}
                    >
                      YT
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {error ? (
        <div className="p-6 rounded-2xl border border-rose-500/30 bg-rose-500/5 text-center space-y-3">
          <p className="text-sm text-rose-500">{error}</p>
          <button
            type="button"
            onClick={() => fetchFeed(1, false)}
            className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold"
          >
            Retry
          </button>
        </div>
      ) : loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="space-y-3 animate-pulse">
              <div className="aspect-video rounded-xl bg-zinc-200 dark:bg-zinc-900" />
              <div className="flex gap-3">
                <div className="w-9 h-9 rounded-full bg-zinc-200 dark:bg-zinc-900 shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 bg-zinc-200 dark:bg-zinc-900 rounded w-4/5" />
                  <div className="h-3 bg-zinc-200 dark:bg-zinc-900 rounded w-1/2" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : feed === 'home' && homeContentFilter === 'posts' ? (
        posts.length === 0 ? (
          <div className="py-16 text-center rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 space-y-3 px-4">
            <h3 className="text-base font-semibold">No community posts yet</h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
              Share photo updates, announcements, and posts with your subscribers from the Upload / Create view.
            </p>
            <button
              type="button"
              onClick={() => (user ? onNavigateUpload() : openAuthModal('register'))}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
            >
              <UploadCloud className="w-4 h-4" />
              Create Post
            </button>
          </div>
        ) : (
          <div className="max-w-2xl mx-auto space-y-5">
            {posts.map((p) => (
              <PostCard
                key={p.id}
                post={p}
                onOpenChannel={onOpenChannel}
                onUpdated={(upd) => setPosts((prev) => prev.map((x) => (x.id === upd.id ? upd : x)))}
                onDeleted={(pid) => setPosts((prev) => prev.filter((x) => x.id !== pid))}
              />
            ))}
          </div>
        )
      ) : videos.length === 0 && posts.length === 0 ? (
        <div className="py-16 text-center rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 space-y-3 px-4">
          <h3 className="text-base font-semibold">
            {feed === 'subscriptions'
              ? 'No videos from subscribed channels yet'
              : 'No videos published here yet'}
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
            HYPER displays only real creator uploads and admin-approved video links. Upload a video or subscribe to creators to get started.
          </p>
          <button
            type="button"
            onClick={() => (user ? onNavigateUpload() : openAuthModal('register'))}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
          >
            <UploadCloud className="w-4 h-4" />
            {user ? 'Upload First Video' : 'Create Account to Upload'}
          </button>
        </div>
      ) : (
        <div className="space-y-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-5 gap-y-7">
            {(feed === 'home' ? videos.slice(0, 4) : videos).map((v) => (
              <VideoCard
                key={v.id}
                video={v}
                onWatch={onWatch}
                onOpenChannel={onOpenChannel}
                onUpdated={() => fetchFeed(1, false)}
                onPromoteVideo={onPromoteVideo}
              />
            ))}
          </div>

          {feed === 'home' && <AdSlot slotKey="home_feed_native" variant="native" />}

          {feed === 'home' && homeContentFilter === 'all' && posts.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                  Community Posts
                </h2>
                <button
                  type="button"
                  onClick={() => setHomeContentFilter('posts')}
                  className="text-xs text-rose-500 font-semibold hover:underline"
                >
                  View all posts
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {posts.slice(0, 4).map((p) => (
                  <PostCard
                    key={p.id}
                    post={p}
                    onOpenChannel={onOpenChannel}
                    onUpdated={(upd) => setPosts((prev) => prev.map((x) => (x.id === upd.id ? upd : x)))}
                    onDeleted={(pid) => setPosts((prev) => prev.filter((x) => x.id !== pid))}
                  />
                ))}
              </div>
            </section>
          )}

          {feed === 'home' && promotedChannels.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                Featured Channels
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {promotedChannels.map((ch) => (
                  <div
                    key={`home-ch-${ch.id}`}
                    onClick={() => onOpenChannel(ch.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') onOpenChannel(ch.id);
                    }}
                    className="flex items-center gap-3 p-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-rose-500/50 text-left transition-colors cursor-pointer"
                  >
                    <div className="w-11 h-11 rounded-full overflow-hidden bg-zinc-200 dark:bg-zinc-800 shrink-0 flex items-center justify-center text-xs font-bold">
                      {ch.avatarUrl ? (
                        <img
                          src={ch.avatarUrl}
                          alt={ch.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        ch.name.slice(0, 2).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold truncate">{ch.name}</div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate tabular-nums">
                        {formatCount(ch.subscribersCount)} subscribers · Promoted
                      </div>
                    </div>
                    {user?.id !== ch.userId && (
                      <button
                        type="button"
                        onClick={(e) => toggleChannelSub(e, ch)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold shrink-0 inline-flex items-center gap-1 ${
                          ch.isSubscribed
                            ? 'bg-zinc-200 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200'
                            : 'bg-rose-600 text-white hover:bg-rose-700'
                        }`}
                      >
                        {ch.isSubscribed && <Check className="w-3 h-3" />}
                        {ch.isSubscribed ? 'Subscribed' : 'Subscribe'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {feed === 'home' && videos.length > 4 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-5 gap-y-7">
              {videos.slice(4).map((v) => (
                <VideoCard
                  key={v.id}
                  video={v}
                  onWatch={onWatch}
                  onOpenChannel={onOpenChannel}
                  onUpdated={() => fetchFeed(1, false)}
                  onPromoteVideo={onPromoteVideo}
                />
              ))}
            </div>
          )}

          {hasMore && (
            <div ref={loadMoreRef} className="flex justify-center pt-4">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => fetchFeed(page + 1, true)}
                className="px-6 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50"
              >
                {loadingMore ? 'Loading...' : 'Load More Videos'}
              </button>
            </div>
          )}
        </div>
      )}
      </div>
    </PullToRefresh>
  );
}
