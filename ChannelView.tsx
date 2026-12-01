import React, { useCallback, useEffect, useState } from 'react';
import { Check, Edit3, ExternalLink, Search, Users, Youtube } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch, formatCount } from '../lib/api';
import type { ChannelSummary, PostItem, VideoItem } from '../types';
import { PostCard } from './PostCard';
import { VideoCard } from './VideoCard';

export function ChannelView({
  channelId,
  onSelectChannel,
  onWatch,
}: {
  channelId: string | null;
  onSelectChannel: (id: string) => void;
  onWatch: (video: VideoItem) => void;
}) {
  const { user, openAuthModal, refreshUser } = useAuth();
  const [channel, setChannel] = useState<ChannelSummary | null>(null);
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [allChannels, setAllChannels] = useState<ChannelSummary[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [tab, setTab] = useState<'videos' | 'shorts' | 'posts'>('videos');
  const [editOpen, setEditOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadChannel = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (channelId) {
        const res = await apiFetch<{
          channel: ChannelSummary;
          videos: VideoItem[];
          posts?: PostItem[];
        }>(`/api/channels/${encodeURIComponent(channelId)}`);
        setChannel(res.channel);
        setVideos(res.videos);
        setPosts(res.posts || []);
      } else {
        setChannel(null);
        setVideos([]);
        setPosts([]);
      }
      const listRes = await apiFetch<{ channels: ChannelSummary[] }>(
        `/api/channels?q=${encodeURIComponent(searchTerm)}`
      );
      setAllChannels(listRes.channels);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load channel.');
    } finally {
      setLoading(false);
    }
  }, [channelId, searchTerm]);

  useEffect(() => {
    loadChannel();
  }, [loadChannel]);

  useEffect(() => {
    const onSubChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ channelId: string; subscribed: boolean; subscribersCount: number }>).detail;
      if (!detail) return;
      setChannel((prev) =>
        prev && prev.id === detail.channelId
          ? { ...prev, isSubscribed: detail.subscribed, subscribersCount: detail.subscribersCount }
          : prev
      );
      setAllChannels((prev) =>
        prev.map((c) =>
          c.id === detail.channelId
            ? { ...c, isSubscribed: detail.subscribed, subscribersCount: detail.subscribersCount }
            : c
        )
      );
    };
    window.addEventListener('hyper:sub-changed', onSubChanged);
    return () => window.removeEventListener('hyper:sub-changed', onSubChanged);
  }, []);

  const handleToggleSub = async (targetId: string) => {
    if (!user) return openAuthModal('login');
    const res = await apiFetch<{ subscribed: boolean; subscribersCount: number }>(
      `/api/channels/${encodeURIComponent(targetId)}/subscribe`,
      { method: 'POST' }
    );
    if (channel && channel.id === targetId) {
      setChannel({ ...channel, isSubscribed: res.subscribed, subscribersCount: res.subscribersCount });
    }
    setAllChannels((prev) =>
      prev.map((c) =>
        c.id === targetId
          ? { ...c, isSubscribed: res.subscribed, subscribersCount: res.subscribersCount }
          : c
      )
    );
    window.dispatchEvent(
      new CustomEvent('hyper:sub-changed', {
        detail: {
          channelId: targetId,
          subscribed: res.subscribed,
          subscribersCount: res.subscribersCount,
        },
      })
    );
  };

  const filteredVideos = videos.filter((v) => (tab === 'shorts' ? v.isShort || v.publishShorts : !v.isShort));
  const isOwner = Boolean(user && channel && user.id === channel.userId);

  return (
    <div className="space-y-8">
      {channelId && channel && (
        <div className="space-y-5">
          <div className="h-44 sm:h-56 rounded-2xl overflow-hidden bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
            <img
              src={
                channel.coverUrl ||
                '/src/assets/images/default_channel_banner_1795963267295.jpg'
              }
              alt={`${channel.name} banner`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-20 h-20 rounded-full overflow-hidden bg-zinc-200 dark:bg-zinc-800 border-2 border-white dark:border-zinc-950 shrink-0 flex items-center justify-center text-xl font-bold">
                {channel.avatarUrl ? (
                  <img
                    src={channel.avatarUrl}
                    alt={channel.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  channel.name.slice(0, 2).toUpperCase()
                )}
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight">{channel.name}</h1>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center gap-2 mt-0.5 tabular-nums">
                  <span>{channel.handle}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatCount(channel.subscribersCount)} subscribers</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatCount(channel.subscriptionsCount || 0)} following</span>
                  <span aria-hidden="true">·</span>
                  <span>{posts.length} posts</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{channel.id}</span>
                </div>
                {channel.description && (
                  <p className="text-sm text-zinc-600 dark:text-zinc-300 mt-2 max-w-2xl">
                    {channel.description}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isOwner ? (
                <button
                  type="button"
                  onClick={() => setEditOpen(true)}
                  className="px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-semibold flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <Edit3 className="w-4 h-4" />
                  Edit Channel
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleToggleSub(channel.id)}
                  className={`px-5 py-2.5 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 ${
                    channel.isSubscribed
                      ? 'bg-zinc-200 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700'
                      : 'bg-rose-600 hover:bg-rose-700 text-white'
                  }`}
                >
                  {channel.isSubscribed && <Check className="w-3.5 h-3.5 text-emerald-500" />}
                  {channel.isSubscribed ? 'Subscribed' : 'Subscribe'}
                </button>
              )}

              {channel.youtubeSubscribe?.enabled && (
                <a
                  href={channel.youtubeSubscribe.subscribeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                  title={`Open official YouTube channel: ${channel.youtubeSubscribe.channelName}`}
                >
                  <Youtube className="w-4 h-4" />
                  <span>YouTube Subscribe</span>
                  <ExternalLink className="w-3 h-3 opacity-80" />
                </a>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 border-b border-zinc-200 dark:border-zinc-800 pb-2 overflow-x-auto">
            <button
              type="button"
              onClick={() => setTab('videos')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap ${
                tab === 'videos'
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              Videos ({videos.filter((v) => !v.isShort).length})
            </button>
            <button
              type="button"
              onClick={() => setTab('shorts')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap ${
                tab === 'shorts'
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              Shorts ({videos.filter((v) => v.isShort || v.publishShorts).length})
            </button>
            <button
              type="button"
              onClick={() => setTab('posts')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap ${
                tab === 'posts'
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              Posts ({posts.length})
            </button>
          </div>

          {!channel.canView ? (
            <div className="p-8 rounded-2xl border border-zinc-200 dark:border-zinc-800 text-center text-sm text-zinc-500">
              This channel is private. Subscribe to request access.
            </div>
          ) : tab === 'posts' ? (
            posts.length === 0 ? (
              <div className="p-10 rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 text-center text-xs text-zinc-500">
                No community posts published on this channel yet.
              </div>
            ) : (
              <div className="max-w-2xl space-y-4">
                {posts.map((p) => (
                  <PostCard
                    key={p.id}
                    post={p}
                    onOpenChannel={onSelectChannel}
                    onUpdated={(upd) => setPosts((prev) => prev.map((x) => (x.id === upd.id ? upd : x)))}
                    onDeleted={(pid) => setPosts((prev) => prev.filter((x) => x.id !== pid))}
                  />
                ))}
              </div>
            )
          ) : filteredVideos.length === 0 ? (
            <div className="p-10 rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 text-center text-xs text-zinc-500">
              No {tab} uploaded on this channel yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
              {filteredVideos.map((v) => (
                <VideoCard
                  key={v.id}
                  video={v}
                  variant={tab === 'shorts' ? 'short' : 'landscape'}
                  onWatch={onWatch}
                  onOpenChannel={onSelectChannel}
                  onUpdated={loadChannel}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Channel Directory & Search */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-bold flex items-center gap-2">
            <Users className="w-4 h-4 text-rose-500" />
            Search Channels
          </h2>
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Channel name, @handle, or ID..."
              className="w-full h-10 pl-9 pr-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm"
            />
          </div>
        </div>

        {error && <p className="text-xs text-rose-500">{error}</p>}

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-24 rounded-2xl bg-zinc-200 dark:bg-zinc-900 animate-pulse" />
            ))}
          </div>
        ) : allChannels.length === 0 ? (
          <p className="text-xs text-zinc-500">No channels found.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {allChannels.map((c) => (
              <div
                key={c.id}
                className="p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3"
              >
                <button
                  type="button"
                  onClick={() => onSelectChannel(c.id)}
                  className="flex items-center gap-3 min-w-0 text-left flex-1"
                >
                  <div className="w-12 h-12 rounded-full overflow-hidden bg-zinc-200 dark:bg-zinc-800 shrink-0 flex items-center justify-center text-xs font-bold">
                    {c.avatarUrl ? (
                      <img
                        src={c.avatarUrl}
                        alt={c.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      c.name.slice(0, 2).toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold truncate">{c.name}</div>
                    <div className="text-xs text-zinc-500 truncate tabular-nums">
                      {c.handle} · {formatCount(c.subscribersCount)} subs
                      {c.isPromoted ? ' · Promoted' : ''}
                    </div>
                  </div>
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  {c.youtubeSubscribe?.enabled && (
                    <a
                      href={c.youtubeSubscribe.subscribeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`Subscribe to ${c.youtubeSubscribe.channelName} on YouTube`}
                      className="p-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white"
                    >
                      <Youtube className="w-3.5 h-3.5" />
                    </a>
                  )}
                  {user?.id === c.userId ? (
                    <span className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-500">
                      Yours
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleToggleSub(c.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 shrink-0 ${
                        c.isSubscribed
                          ? 'bg-zinc-200 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                          : 'bg-rose-600 text-white hover:bg-rose-700'
                      }`}
                    >
                      {c.isSubscribed && <Check className="w-3 h-3 text-emerald-500" />}
                      {c.isSubscribed ? 'Subscribed' : 'Subscribe'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {editOpen && channel && (
        <EditChannelModal
          channel={channel}
          onClose={() => setEditOpen(false)}
          onSaved={async () => {
            setEditOpen(false);
            await refreshUser();
            loadChannel();
          }}
        />
      )}
    </div>
  );
}

function EditChannelModal({
  channel,
  onClose,
  onSaved,
}: {
  channel: ChannelSummary;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(channel.name);
  const [handle, setHandle] = useState(channel.handle);
  const [description, setDescription] = useState(channel.description);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('name', name);
      fd.append('handle', handle);
      fd.append('description', description);
      if (avatarFile) fd.append('avatar', avatarFile);
      if (coverFile) fd.append('cover', coverFile);

      await apiFetch('/api/channels/me', {
        method: 'PUT',
        body: fd,
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update channel.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6">
        <h3 className="text-base font-bold mb-4">Edit Channel</h3>
        {error && <p className="text-xs text-rose-500 mb-3">{error}</p>}
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-zinc-500 mb-1">Channel Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-500 mb-1">Handle</label>
              <input
                type="text"
                required
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs text-zinc-500 mb-1">Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-zinc-500 mb-1">Profile Picture</label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setAvatarFile(e.target.files?.[0] || null)}
                className="w-full text-xs"
              />
            </div>
            <div>
              <label className="block text-zinc-500 mb-1">Cover Image</label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setCoverFile(e.target.files?.[0] || null)}
                className="w-full text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs rounded-xl border border-zinc-200 dark:border-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-semibold rounded-xl bg-rose-600 text-white"
            >
              {busy ? 'Saving...' : 'Save Channel'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
