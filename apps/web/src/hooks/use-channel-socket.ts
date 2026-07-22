'use client';

import { useEffect } from 'react';
import {
  IWsMessageDeleted,
  IWsMessageNew,
  IWsMessagePinned,
  IWsMessageUnpinned,
  IWsMessageUpdated,
  IWsPreviewsResolved,
  IWsReactionUpdate,
  IWsThreadUpdate,
  IWsTypingUpdate,
  WS_EVENTS,
} from '@livechat/shared';
import { useSocketStore } from '@/store/socket.store';
import { useMessageStore } from '@/store/message.store';

/** Registers channel-scoped listeners for the currently open channel. */
export function useChannelSocket(channelId: string | null) {
  const socket = useSocketStore((s) => s.socket);

  useEffect(() => {
    if (!socket || !channelId) return;

    const onNew = (p: IWsMessageNew) => {
      if (p.channelId !== channelId) return;
      const store = useMessageStore.getState();
      // Thread replies go to the thread panel, not the main feed
      if (p.message.parentId) {
        store.addThreadReply(p.message);
        return;
      }
      store.addMessage(channelId, p.message);
    };

    const onUpdated = (p: IWsMessageUpdated) => {
      if (p.channelId !== channelId) return;
      const patch = { content: p.content, isEdited: p.isEdited, updatedAt: p.updatedAt };
      useMessageStore.getState().updateMessage(channelId, p.messageId, patch);
      useMessageStore.getState().updateThreadMessage(p.messageId, patch);
    };

    const onDeleted = (p: IWsMessageDeleted) => {
      if (p.channelId !== channelId) return;
      const patch = { isDeleted: true, content: '', deletedAt: p.deletedAt };
      useMessageStore.getState().updateMessage(channelId, p.messageId, patch);
      useMessageStore.getState().updateThreadMessage(p.messageId, patch);
    };

    const onTyping = (p: IWsTypingUpdate) => {
      if (p.channelId !== channelId) return;
      useMessageStore.getState().setTyping(channelId, p.users);
    };

    const onReaction = (p: IWsReactionUpdate) => {
      if (p.channelId !== channelId) return;
      useMessageStore.getState().applyReaction(channelId, p.messageId, p.emoji, p.userId, p.action);
    };

    const onThreadUpdate = (p: IWsThreadUpdate) => {
      if (p.channelId !== channelId) return;
      useMessageStore.getState().updateMessage(channelId, p.rootMessageId, {
        replyCount: p.replyCount,
        lastReplyAt: p.lastReplyAt,
      });
    };

    const onPinned = (p: IWsMessagePinned) => {
      if (p.channelId !== channelId) return;
      useMessageStore.getState().updateMessage(channelId, p.message.id, {
        pinnedAt: p.message.pinnedAt,
        pinnedById: p.message.pinnedById,
      });
    };

    const onUnpinned = (p: IWsMessageUnpinned) => {
      if (p.channelId !== channelId) return;
      useMessageStore.getState().updateMessage(channelId, p.messageId, {
        pinnedAt: null,
        pinnedById: null,
      });
    };

    const onPreviews = (p: IWsPreviewsResolved) => {
      if (p.channelId !== channelId) return;
      useMessageStore.getState().updateMessage(channelId, p.messageId, {
        linkPreviews: p.linkPreviews,
      });
      useMessageStore.getState().updateThreadMessage(p.messageId, {
        linkPreviews: p.linkPreviews,
      });
    };

    socket.on(WS_EVENTS.MESSAGE_NEW, onNew);
    socket.on(WS_EVENTS.MESSAGE_UPDATED, onUpdated);
    socket.on(WS_EVENTS.MESSAGE_DELETED, onDeleted);
    socket.on(WS_EVENTS.TYPING_UPDATE, onTyping);
    socket.on(WS_EVENTS.REACTION_UPDATE, onReaction);
    socket.on(WS_EVENTS.THREAD_UPDATE, onThreadUpdate);
    socket.on(WS_EVENTS.MESSAGE_PINNED, onPinned);
    socket.on(WS_EVENTS.MESSAGE_UNPINNED, onUnpinned);
    socket.on(WS_EVENTS.PREVIEWS_RESOLVED, onPreviews);

    return () => {
      socket.off(WS_EVENTS.MESSAGE_NEW, onNew);
      socket.off(WS_EVENTS.MESSAGE_UPDATED, onUpdated);
      socket.off(WS_EVENTS.MESSAGE_DELETED, onDeleted);
      socket.off(WS_EVENTS.TYPING_UPDATE, onTyping);
      socket.off(WS_EVENTS.REACTION_UPDATE, onReaction);
      socket.off(WS_EVENTS.THREAD_UPDATE, onThreadUpdate);
      socket.off(WS_EVENTS.MESSAGE_PINNED, onPinned);
      socket.off(WS_EVENTS.MESSAGE_UNPINNED, onUnpinned);
      socket.off(WS_EVENTS.PREVIEWS_RESOLVED, onPreviews);
    };
  }, [socket, channelId]);
}
