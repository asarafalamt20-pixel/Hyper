import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCheck,
  ImagePlus,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Reply,
  Search,
  Send,
  Square,
  Trash2,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch, formatRelativeTime } from '../lib/api';
import type { ChatMessage, ChatUser, ConversationItem } from '../types';

export function ChatView() {
  const { user, openAuthModal, onlineUserIds, sendWsEvent, subscribeWs } = useAuth();
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [searchResults, setSearchResults] = useState<ChatUser[]>([]);
  const [userQuery, setUserQuery] = useState('');
  const [activePeer, setActivePeer] = useState<ChatUser | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [textInput, setTextInput] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [typingFromPeer, setTypingFromPeer] = useState(false);
  const [recording, setRecording] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [error, setError] = useState('');

  // Call state
  const [callState, setCallState] = useState<{
    status: 'idle' | 'calling' | 'ringing' | 'connected';
    callId: string | null;
    callType: 'audio' | 'video';
    peerId: string;
    peerName: string;
    muted: boolean;
    camOff: boolean;
  } | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceChunksRef = useRef<Blob[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const typingTimerRef = useRef<number | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const pendingOfferRef = useRef<RTCSessionDescriptionInit | null>(null);

  const loadConversations = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{ conversations: ConversationItem[] }>('/api/chat/conversations');
      setConversations(res.conversations);
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (!user) return;
    const timer = window.setTimeout(async () => {
      try {
        const res = await apiFetch<{ users: ChatUser[] }>(
          `/api/chat/users?q=${encodeURIComponent(userQuery)}`
        );
        setSearchResults(res.users);
      } catch {
        // ignore
      }
    }, 200);
    return () => window.clearTimeout(timer);
  }, [userQuery, user]);

  const loadMessages = useCallback(
    async (peerId: string) => {
      try {
        const res = await apiFetch<{ messages: ChatMessage[] }>(
          `/api/chat/messages/${encodeURIComponent(peerId)}`
        );
        setMessages(res.messages);
        loadConversations();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load messages.');
      }
    },
    [loadConversations]
  );

  useEffect(() => {
    if (activePeer) {
      loadMessages(activePeer.id);
      setTypingFromPeer(false);
    }
  }, [activePeer?.id, loadMessages]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const cleanupCall = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    pendingOfferRef.current = null;
    setCallState(null);
  }, []);

  const createPeerConnection = useCallback(
    (peerId: string) => {
      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });
      pc.onicecandidate = (evt) => {
        if (evt.candidate) {
          sendWsEvent('call:ice', { targetUserId: peerId, candidate: evt.candidate });
        }
      };
      pc.ontrack = (evt) => {
        if (remoteVideoRef.current && evt.streams[0]) {
          remoteVideoRef.current.srcObject = evt.streams[0];
        }
      };
      pcRef.current = pc;
      return pc;
    },
    [sendWsEvent]
  );

  // WebSocket real-time listeners
  useEffect(() => {
    if (!user) return;
    return subscribeWs(async (event, payload) => {
      if (event === 'chat:message') {
        const incoming = payload as unknown as ChatMessage;
        if (activePeer && incoming.senderId === activePeer.id) {
          setMessages((prev) =>
            prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]
          );
          apiFetch(`/api/chat/messages/${encodeURIComponent(activePeer.id)}`).catch(() => {});
        }
        loadConversations();
      } else if (event === 'chat:read') {
        const ids = Array.isArray(payload.messageIds) ? payload.messageIds.map(String) : [];
        setMessages((prev) =>
          prev.map((m) => (ids.includes(m.id) ? { ...m, isRead: true } : m))
        );
      } else if (event === 'chat:deleted') {
        const id = String(payload.id || '');
        setMessages((prev) =>
          prev.map((m) =>
            m.id === id ? { ...m, deletedForAll: true, content: '', mediaUrl: '' } : m
          )
        );
      } else if (event === 'typing:start' && activePeer && payload.fromUserId === activePeer.id) {
        setTypingFromPeer(true);
      } else if (event === 'typing:stop' && activePeer && payload.fromUserId === activePeer.id) {
        setTypingFromPeer(false);
      } else if (event === 'call:offer') {
        pendingOfferRef.current = payload.sdp as RTCSessionDescriptionInit;
        setCallState({
          status: 'ringing',
          callId: String(payload.callId || ''),
          callType: payload.callType === 'video' ? 'video' : 'audio',
          peerId: String(payload.fromUserId || ''),
          peerName: String(payload.fromName || 'Caller'),
          muted: false,
          camOff: false,
        });
      } else if (event === 'call:answer' && pcRef.current && payload.sdp) {
        await pcRef.current.setRemoteDescription(
          new RTCSessionDescription(payload.sdp as RTCSessionDescriptionInit)
        );
        setCallState((prev) => (prev ? { ...prev, status: 'connected' } : prev));
      } else if (event === 'call:ice' && pcRef.current && payload.candidate) {
        try {
          await pcRef.current.addIceCandidate(
            new RTCIceCandidate(payload.candidate as RTCIceCandidateInit)
          );
        } catch {
          // ignore
        }
      } else if (event === 'call:hangup' || event === 'call:reject') {
        cleanupCall();
      }
    });
  }, [user, activePeer, subscribeWs, loadConversations, cleanupCall]);

  if (!user) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center space-y-4">
        <h2 className="text-xl font-bold">Sign in to Chat & Call</h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Message creators, send voice notes, images, and videos, or start audio and video calls.
        </p>
        <button
          onClick={() => openAuthModal('login')}
          className="px-5 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700"
        >
          Sign In
        </button>
      </div>
    );
  }

  const sendMessage = async (
    messageType: 'text' | 'image' | 'video' | 'voice',
    content: string,
    mediaUrl = ''
  ) => {
    if (!activePeer) return;
    setError('');
    try {
      const res = await apiFetch<{ message: ChatMessage }>('/api/chat/messages', {
        method: 'POST',
        body: JSON.stringify({
          recipientId: activePeer.id,
          messageType,
          content,
          mediaUrl,
          replyToId: replyTo?.id || null,
        }),
      });
      setMessages((prev) => [...prev, res.message]);
      setReplyTo(null);
      loadConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message.');
    }
  };

  const handleTextSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim() || !activePeer) return;
    const msg = textInput;
    setTextInput('');
    sendWsEvent('typing:stop', { targetUserId: activePeer.id });
    await sendMessage('text', msg);
  };

  const handleTyping = (val: string) => {
    setTextInput(val);
    if (!activePeer) return;
    sendWsEvent('typing:start', { targetUserId: activePeer.id });
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => {
      sendWsEvent('typing:stop', { targetUserId: activePeer.id });
    }, 1500);
  };

  const handleMediaUpload = async (file: File) => {
    if (!activePeer) return;
    setUploadingMedia(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const data = await apiFetch<{ mediaUrl?: string }>('/api/chat/upload', {
        method: 'POST',
        body: fd,
      });
      if (!data.mediaUrl) throw new Error('Upload failed');

      const type = file.type.startsWith('video/') ? 'video' : 'image';
      await sendMessage(type, '', data.mediaUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Attachment failed.');
    } finally {
      setUploadingMedia(false);
    }
  };

  const toggleVoiceRecord = async () => {
    if (!activePeer) return;
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      voiceChunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) voiceChunksRef.current.push(e.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(voiceChunksRef.current, { type: 'audio/webm' });
        const file = new File([blob], `voice-${Date.now()}.webm`, { type: 'audio/webm' });
        setUploadingMedia(true);
        try {
          const fd = new FormData();
          fd.append('file', file);
          const data = await apiFetch<{ mediaUrl?: string }>('/api/chat/upload', {
            method: 'POST',
            body: fd,
          });
          if (data.mediaUrl) {
            await sendMessage('voice', 'Voice message', data.mediaUrl);
          }
        } finally {
          setUploadingMedia(false);
        }
      };
      rec.start();
      mediaRecorderRef.current = rec;
      setRecording(true);
    } catch {
      setError('Microphone permission denied or unavailable.');
    }
  };

  const startCall = async (type: 'audio' | 'video') => {
    if (!activePeer) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: type === 'video',
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;

      const { callId } = await apiFetch<{ callId: string }>('/api/calls', {
        method: 'POST',
        body: JSON.stringify({ calleeId: activePeer.id, callType: type }),
      });

      const pc = createPeerConnection(activePeer.id);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      setCallState({
        status: 'calling',
        callId,
        callType: type,
        peerId: activePeer.id,
        peerName: activePeer.displayName,
        muted: false,
        camOff: false,
      });

      sendWsEvent('call:offer', {
        targetUserId: activePeer.id,
        callId,
        callType: type,
        sdp: offer,
      });
    } catch {
      setError('Camera/microphone access is needed to start a call.');
    }
  };

  const acceptIncomingCall = async () => {
    if (!callState || !pendingOfferRef.current) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: callState.callType === 'video',
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;

      const pc = createPeerConnection(callState.peerId);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      await pc.setRemoteDescription(new RTCSessionDescription(pendingOfferRef.current));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      if (callState.callId) {
        apiFetch(`/api/calls/${encodeURIComponent(callState.callId)}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'accepted' }),
        }).catch(() => {});
      }

      sendWsEvent('call:answer', {
        targetUserId: callState.peerId,
        callId: callState.callId,
        sdp: answer,
      });
      setCallState((prev) => (prev ? { ...prev, status: 'connected' } : prev));
    } catch {
      setError('Could not access media devices for call.');
      cleanupCall();
    }
  };

  const endOrRejectCall = (isReject = false) => {
    if (!callState) return;
    if (callState.callId) {
      apiFetch(`/api/calls/${encodeURIComponent(callState.callId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: isReject ? 'rejected' : 'ended' }),
      }).catch(() => {});
    }
    sendWsEvent(isReject ? 'call:reject' : 'call:hangup', {
      targetUserId: callState.peerId,
    });
    cleanupCall();
  };

  const peerIsOnline = activePeer
    ? user.showOnlineStatus && (onlineUserIds.has(activePeer.id) || activePeer.online)
    : false;

  return (
    <div className="h-[calc(100vh-140px)] min-h-[520px] grid grid-cols-1 md:grid-cols-3 rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
      {/* Left Sidebar: Search + Conversations */}
      <aside
        className={`border-r border-zinc-200 dark:border-zinc-800 flex flex-col ${
          activePeer ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="p-3 border-b border-zinc-200 dark:border-zinc-800 space-y-2">
          <h2 className="text-sm font-bold px-1">Messages</h2>
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={userQuery}
              onChange={(e) => setUserQuery(e.target.value)}
              placeholder="Search users by name or ID..."
              className="w-full h-9 pl-9 pr-3 rounded-xl bg-zinc-100 dark:bg-zinc-950 text-xs focus:outline-none"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800/70">
          {userQuery ? (
            searchResults.length === 0 ? (
              <p className="p-4 text-xs text-zinc-500">No users match "{userQuery}".</p>
            ) : (
              searchResults.map((u) => {
                const online = user.showOnlineStatus && (onlineUserIds.has(u.id) || u.online);
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      setActivePeer(u);
                      setUserQuery('');
                    }}
                    className="w-full p-3 flex items-center gap-3 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 text-left"
                  >
                    <div className="relative w-10 h-10 rounded-full bg-zinc-200 dark:bg-zinc-800 shrink-0 flex items-center justify-center text-xs font-bold overflow-hidden">
                      {u.avatarUrl ? (
                        <img
                          src={u.avatarUrl}
                          alt={u.displayName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        u.displayName.slice(0, 2).toUpperCase()
                      )}
                      {online && (
                        <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-zinc-900" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold truncate">{u.displayName}</div>
                      <div className="text-[11px] text-zinc-500 truncate font-mono">
                        @{u.username} · {u.id}
                      </div>
                    </div>
                  </button>
                );
              })
            )
          ) : conversations.length === 0 ? (
            <div className="p-6 text-center space-y-2">
              <p className="text-xs text-zinc-500">No conversations yet.</p>
              <p className="text-[11px] text-zinc-400">
                Search for a registered user above to start messaging.
              </p>
              {searchResults.length > 0 && (
                <div className="pt-3 text-left space-y-1">
                  <p className="text-[11px] font-semibold text-zinc-500 px-1">People on HYPER</p>
                  {searchResults.slice(0, 5).map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => setActivePeer(u)}
                      className="w-full p-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2.5 text-left"
                    >
                      <span className="w-8 h-8 rounded-full bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center text-[11px] font-bold">
                        {u.displayName.slice(0, 2).toUpperCase()}
                      </span>
                      <span className="text-xs font-medium truncate">{u.displayName}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            conversations.map((conv) => {
              const online =
                user.showOnlineStatus && (onlineUserIds.has(conv.peer.id) || conv.peer.online);
              const selected = activePeer?.id === conv.peer.id;
              return (
                <button
                  key={conv.peer.id}
                  type="button"
                  onClick={() => setActivePeer(conv.peer)}
                  className={`w-full p-3.5 flex items-center gap-3 text-left transition-colors ${
                    selected
                      ? 'bg-zinc-100 dark:bg-zinc-800'
                      : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/40'
                  }`}
                >
                  <div className="relative w-11 h-11 rounded-full bg-zinc-200 dark:bg-zinc-800 shrink-0 flex items-center justify-center text-xs font-bold overflow-hidden">
                    {conv.peer.avatarUrl ? (
                      <img
                        src={conv.peer.avatarUrl}
                        alt={conv.peer.displayName}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      conv.peer.displayName.slice(0, 2).toUpperCase()
                    )}
                    {online && (
                      <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-zinc-900" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold truncate">{conv.peer.displayName}</span>
                      {conv.lastMessage && (
                        <span className="text-[11px] text-zinc-500 shrink-0">
                          {formatRelativeTime(conv.lastMessage.createdAt)}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <span className="text-xs text-zinc-500 truncate">
                        {conv.lastMessage?.content || `@${conv.peer.username}`}
                      </span>
                      {conv.unreadCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold tabular-nums">
                          {conv.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Pane: Active Thread */}
      <section
        className={`md:col-span-2 flex flex-col ${!activePeer ? 'hidden md:flex' : 'flex'}`}
      >
        {!activePeer ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-zinc-500">
            <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
              Select a conversation
            </p>
            <p className="text-xs mt-1">
              Real-time messaging, media sharing, voice notes, and WebRTC calls.
            </p>
          </div>
        ) : (
          <>
            <header className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setActivePeer(null)}
                  className="md:hidden p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs"
                >
                  Back
                </button>
                <div className="w-10 h-10 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden shrink-0 flex items-center justify-center text-xs font-bold">
                  {activePeer.avatarUrl ? (
                    <img
                      src={activePeer.avatarUrl}
                      alt={activePeer.displayName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    activePeer.displayName.slice(0, 2).toUpperCase()
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold truncate">{activePeer.displayName}</div>
                  <div className="text-[11px] text-zinc-500 truncate">
                    {typingFromPeer
                      ? 'Typing...'
                      : peerIsOnline
                        ? 'Online'
                        : activePeer.lastSeenAt
                          ? `Last seen ${formatRelativeTime(activePeer.lastSeenAt)}`
                          : `@${activePeer.username}`}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => startCall('audio')}
                  className="w-10 h-10 rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  aria-label="Audio call"
                >
                  <Phone className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => startCall('video')}
                  className="w-10 h-10 rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  aria-label="Video call"
                >
                  <Video className="w-4 h-4" />
                </button>
              </div>
            </header>

            {error && (
              <div className="px-4 py-2 bg-rose-500/10 text-rose-500 text-xs">{error}</div>
            )}

            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-zinc-50/70 dark:bg-zinc-950/60">
              {messages.map((m) => {
                const mine = m.senderId === user.id;
                return (
                  <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`group max-w-[78%] rounded-2xl px-3.5 py-2.5 text-sm ${
                        mine
                          ? 'bg-rose-600 text-white rounded-br-sm'
                          : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-bl-sm'
                      }`}
                    >
                      {m.replyPreview && (
                        <div
                          className={`mb-2 pl-2.5 py-1 text-xs rounded bg-black/10 dark:bg-white/5`}
                        >
                          <div className="opacity-80 truncate">
                            {m.replyPreview.content || m.replyPreview.messageType}
                          </div>
                        </div>
                      )}

                      {m.deletedForAll ? (
                        <span className="italic text-xs opacity-70">This message was deleted</span>
                      ) : (
                        <>
                          {m.messageType === 'image' && m.mediaUrl && (
                            <img
                              src={m.mediaUrl}
                              alt="Attachment"
                              className="max-h-64 rounded-xl mb-1.5 object-cover"
                            />
                          )}
                          {m.messageType === 'video' && m.mediaUrl && (
                            <video
                              src={m.mediaUrl}
                              controls
                              className="max-h-64 rounded-xl mb-1.5"
                            />
                          )}
                          {m.messageType === 'voice' && m.mediaUrl && (
                            <audio src={m.mediaUrl} controls className="max-w-full h-9 mb-1" />
                          )}
                          {m.content && m.messageType !== 'voice' && (
                            <p className="whitespace-pre-wrap break-words">{m.content}</p>
                          )}
                        </>
                      )}

                      <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px] opacity-80">
                        <span>{formatRelativeTime(m.createdAt)}</span>
                        {mine &&
                          !m.deletedForAll &&
                          (m.isRead ? (
                            <CheckCheck className="w-3.5 h-3.5 text-sky-200" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          ))}
                        {!m.deletedForAll && (
                          <button
                            type="button"
                            onClick={() => setReplyTo(m)}
                            className="opacity-0 group-hover:opacity-100 ml-1"
                            aria-label="Reply"
                          >
                            <Reply className="w-3 h-3" />
                          </button>
                        )}
                        {mine && !m.deletedForAll && (
                          <button
                            type="button"
                            onClick={() =>
                              apiFetch(`/api/chat/messages/${encodeURIComponent(m.id)}`, {
                                method: 'DELETE',
                              }).then(() =>
                                setMessages((prev) =>
                                  prev.map((x) =>
                                    x.id === m.id
                                      ? { ...x, deletedForAll: true, content: '', mediaUrl: '' }
                                      : x
                                  )
                                )
                              )
                            }
                            className="opacity-0 group-hover:opacity-100"
                            aria-label="Delete message"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>

            {replyTo && (
              <div className="px-4 py-2 bg-zinc-100 dark:bg-zinc-900 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-xs">
                <span className="truncate">
                  Replying to: {replyTo.content || replyTo.messageType}
                </span>
                <button type="button" onClick={() => setReplyTo(null)}>
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <form
              onSubmit={handleTextSend}
              className="p-3 border-t border-zinc-200 dark:border-zinc-800 flex items-center gap-2"
            >
              <label className="w-10 h-10 rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-center cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-800 shrink-0">
                <ImagePlus className="w-4 h-4" />
                <input
                  type="file"
                  accept="image/*,video/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleMediaUpload(f);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={toggleVoiceRecord}
                className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                  recording
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
                aria-label="Record voice message"
              >
                {recording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              <input
                type="text"
                value={textInput}
                onChange={(e) => handleTyping(e.target.value)}
                placeholder={
                  recording
                    ? 'Recording voice note... click stop to send'
                    : uploadingMedia
                      ? 'Uploading attachment...'
                      : 'Type a message...'
                }
                disabled={recording}
                className="flex-1 h-10 px-3.5 rounded-xl bg-zinc-100 dark:bg-zinc-950 text-sm focus:outline-none"
              />

              <button
                type="submit"
                disabled={!textInput.trim() || uploadingMedia}
                className="w-10 h-10 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white flex items-center justify-center shrink-0"
                aria-label="Send message"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </>
        )}
      </section>

      {/* Active Call Overlay */}
      {callState && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-zinc-900 border border-zinc-800 p-6 text-white space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold">{callState.peerName}</h3>
                <p className="text-xs text-zinc-400">
                  {callState.callType === 'video' ? 'Video Call' : 'Audio Call'} · {callState.status}
                </p>
              </div>
            </div>

            <div className="relative aspect-video rounded-xl overflow-hidden bg-zinc-950 flex items-center justify-center">
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className="w-full h-full object-cover"
              />
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className="absolute bottom-3 right-3 w-32 aspect-video rounded-lg object-cover border border-zinc-700 bg-black"
              />
            </div>

            <div className="flex items-center justify-center gap-3">
              {callState.status === 'ringing' ? (
                <>
                  <button
                    type="button"
                    onClick={acceptIncomingCall}
                    className="px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold flex items-center gap-2"
                  >
                    <Phone className="w-4 h-4" />
                    Accept
                  </button>
                  <button
                    type="button"
                    onClick={() => endOrRejectCall(true)}
                    className="px-5 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-xs font-semibold flex items-center gap-2"
                  >
                    <PhoneOff className="w-4 h-4" />
                    Decline
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      localStreamRef.current
                        ?.getAudioTracks()
                        .forEach((t) => (t.enabled = callState.muted));
                      setCallState((p) => (p ? { ...p, muted: !p.muted } : p));
                    }}
                    className="w-11 h-11 rounded-full bg-zinc-800 flex items-center justify-center"
                    aria-label="Toggle mute"
                  >
                    {callState.muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                  </button>
                  {callState.callType === 'video' && (
                    <button
                      type="button"
                      onClick={() => {
                        localStreamRef.current
                          ?.getVideoTracks()
                          .forEach((t) => (t.enabled = callState.camOff));
                        setCallState((p) => (p ? { ...p, camOff: !p.camOff } : p));
                      }}
                      className="w-11 h-11 rounded-full bg-zinc-800 flex items-center justify-center"
                      aria-label="Toggle camera"
                    >
                      {callState.camOff ? (
                        <VideoOff className="w-5 h-5" />
                      ) : (
                        <Video className="w-5 h-5" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => endOrRejectCall(false)}
                    className="px-5 py-3 rounded-full bg-rose-600 hover:bg-rose-700 text-xs font-semibold flex items-center gap-2"
                  >
                    <PhoneOff className="w-4 h-4" />
                    End Call
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
