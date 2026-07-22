'use client';

import { useEffect } from 'react';
import {
  IDmConversation,
  IWsChannelCreated,
  IWsChannelDeleted,
  IWsChannelUpdated,
  IWsDmMessageNew,
  IWsMemberJoined,
  IWsMemberLeft,
  IWsMessageNew,
  IWsNotificationNew,
  IWsPresenceUpdate,
  IWsVoiceStateUpdate,
  WS_DM_EVENTS,
  WS_EVENTS,
} from '@livechat/shared';
import { useAuthStore } from '@/store/auth.store';
import { useSocketStore } from '@/store/socket.store';
import { useWorkspaceStore } from '@/store/workspace.store';
import { useDmStore } from '@/store/dm.store';
import { useVoiceStore } from '@/store/voice.store';
import { useNotificationStore } from '@/store/notification.store';

/**
 * Initializes both socket connections and registers app-wide listeners.
 * Mount once in the protected layout.
 */
export function useSocket() {
  const accessToken = useAuthStore((s) => s.accessToken);
  const user = useAuthStore((s) => s.user);
  const { connect, disconnect } = useSocketStore();
  const hasToken = !!accessToken;

  // Connect once per login session. Token rotation does NOT reconnect the
  // sockets — the handshake reads the current token from localStorage.
  useEffect(() => {
    if (!hasToken) return;
    connect();
    return () => disconnect();
  }, [hasToken, connect, disconnect]);

  // Keep the auth store's token in sync when the axios interceptor refreshes it
  useEffect(() => {
    const onRefreshed = (e: Event) => {
      const token = (e as CustomEvent<string>).detail;
      const store = useAuthStore.getState();
      if (store.user) useAuthStore.setState({ accessToken: token });
    };
    window.addEventListener('auth:token-refreshed', onRefreshed);
    return () => window.removeEventListener('auth:token-refreshed', onRefreshed);
  }, []);

  const socket = useSocketStore((s) => s.socket);
  const dmSocket = useSocketStore((s) => s.dmSocket);

  useEffect(() => {
    if (!socket) return;

    const onPresence = (p: IWsPresenceUpdate) => {
      useWorkspaceStore.getState().setPresence(p.userId, p.status);
    };

    const onMessageNew = (p: IWsMessageNew) => {
      // Global unread bookkeeping: increment if the message isn't ours.
      // Thread replies live in their panel and don't count toward channel unreads.
      if (p.message.author.id !== user?.id && !p.message.parentId) {
        const mentioned = p.message.mentions.some(
          (m) => m.userId === user?.id || m.type === 'HERE' || m.type === 'EVERYONE',
        );
        useWorkspaceStore.getState().incrementUnread(p.channelId, mentioned);
      }
    };

    const onChannelCreated = (p: IWsChannelCreated) => {
      useWorkspaceStore.getState().addChannel(p.workspaceId, p.channel);
      // Join the new channel's room so we receive its messages immediately
      socket.emit(WS_EVENTS.CHANNEL_JOIN, { channelId: p.channel.id });
    };
    const onChannelUpdated = (p: IWsChannelUpdated) => {
      useWorkspaceStore.getState().updateChannel(p.workspaceId, p.channel);
    };
    const onChannelDeleted = (p: IWsChannelDeleted) => {
      useWorkspaceStore.getState().removeChannel(p.workspaceId, p.channelId);
    };
    const onMemberJoined = (p: IWsMemberJoined) => {
      useWorkspaceStore.getState().addMember(p.workspaceId, p.member);
    };
    const onMemberLeft = (p: IWsMemberLeft) => {
      useWorkspaceStore.getState().removeMember(p.workspaceId, p.userId);
    };
    const onVoiceState = (p: IWsVoiceStateUpdate) => {
      useVoiceStore.getState().setRoster(p.channelId, p.participants);
    };
    const onNotification = (p: IWsNotificationNew) => {
      useNotificationStore.getState().prepend(p.notification, p.unreadCount);
    };

    socket.on(WS_EVENTS.VOICE_STATE, onVoiceState);
    socket.on(WS_EVENTS.NOTIFICATION_NEW, onNotification);
    socket.on(WS_EVENTS.PRESENCE_UPDATE, onPresence);
    socket.on(WS_EVENTS.MESSAGE_NEW, onMessageNew);
    socket.on(WS_EVENTS.CHANNEL_CREATED, onChannelCreated);
    socket.on(WS_EVENTS.CHANNEL_UPDATED, onChannelUpdated);
    socket.on(WS_EVENTS.CHANNEL_DELETED, onChannelDeleted);
    socket.on(WS_EVENTS.MEMBER_JOINED, onMemberJoined);
    socket.on(WS_EVENTS.MEMBER_LEFT, onMemberLeft);

    return () => {
      socket.off(WS_EVENTS.VOICE_STATE, onVoiceState);
      socket.off(WS_EVENTS.NOTIFICATION_NEW, onNotification);
      socket.off(WS_EVENTS.PRESENCE_UPDATE, onPresence);
      socket.off(WS_EVENTS.MESSAGE_NEW, onMessageNew);
      socket.off(WS_EVENTS.CHANNEL_CREATED, onChannelCreated);
      socket.off(WS_EVENTS.CHANNEL_UPDATED, onChannelUpdated);
      socket.off(WS_EVENTS.CHANNEL_DELETED, onChannelDeleted);
      socket.off(WS_EVENTS.MEMBER_JOINED, onMemberJoined);
      socket.off(WS_EVENTS.MEMBER_LEFT, onMemberLeft);
    };
  }, [socket, user?.id]);

  useEffect(() => {
    if (!dmSocket) return;

    const onDmMessage = (p: IWsDmMessageNew) => {
      useDmStore.getState().addMessage(p.conversationId, p.message);
    };
    const onDmConversation = (p: { conversation: IDmConversation }) => {
      useDmStore.getState().upsertConversation(p.conversation);
    };

    dmSocket.on(WS_DM_EVENTS.DM_MESSAGE_NEW, onDmMessage);
    dmSocket.on(WS_DM_EVENTS.DM_CONVERSATION_NEW, onDmConversation);

    return () => {
      dmSocket.off(WS_DM_EVENTS.DM_MESSAGE_NEW, onDmMessage);
      dmSocket.off(WS_DM_EVENTS.DM_CONVERSATION_NEW, onDmConversation);
    };
  }, [dmSocket]);

  return { socket, dmSocket };
}
