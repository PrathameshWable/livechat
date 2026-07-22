'use client';

import { useEffect } from 'react';
import {
  IWsDmMessageDeleted,
  IWsDmMessageUpdated,
  IWsDmPreviewsResolved,
  IWsDmRead,
  IWsDmTypingUpdate,
  WS_DM_EVENTS,
} from '@livechat/shared';
import { useSocketStore } from '@/store/socket.store';
import { useDmStore } from '@/store/dm.store';

/** Registers conversation-scoped listeners for the currently open DM. */
export function useDmSocket(conversationId: string | null) {
  const dmSocket = useSocketStore((s) => s.dmSocket);

  useEffect(() => {
    if (!dmSocket || !conversationId) return;

    const onUpdated = (p: IWsDmMessageUpdated) => {
      if (p.conversationId !== conversationId) return;
      useDmStore.getState().updateMessage(conversationId, p.messageId, {
        content: p.content,
        isEdited: p.isEdited,
        updatedAt: p.updatedAt,
      });
    };

    const onDeleted = (p: IWsDmMessageDeleted) => {
      if (p.conversationId !== conversationId) return;
      useDmStore.getState().updateMessage(conversationId, p.messageId, {
        isDeleted: true,
        content: '',
      });
    };

    const onTyping = (p: IWsDmTypingUpdate) => {
      if (p.conversationId !== conversationId) return;
      useDmStore.getState().setTyping(conversationId, p.users);
    };

    const onRead = (p: IWsDmRead) => {
      if (p.conversationId !== conversationId) return;
      useDmStore
        .getState()
        .updateReadState(conversationId, p.userId, p.lastReadMsgId, p.lastReadAt);
    };

    const onPreviews = (p: IWsDmPreviewsResolved) => {
      if (p.conversationId !== conversationId) return;
      useDmStore.getState().updateMessage(conversationId, p.messageId, {
        linkPreviews: p.linkPreviews,
      });
    };

    dmSocket.on(WS_DM_EVENTS.DM_MESSAGE_UPDATED, onUpdated);
    dmSocket.on(WS_DM_EVENTS.DM_MESSAGE_DELETED, onDeleted);
    dmSocket.on(WS_DM_EVENTS.DM_TYPING_UPDATE, onTyping);
    dmSocket.on(WS_DM_EVENTS.DM_READ, onRead);
    dmSocket.on(WS_DM_EVENTS.DM_PREVIEWS_RESOLVED, onPreviews);

    return () => {
      dmSocket.off(WS_DM_EVENTS.DM_MESSAGE_UPDATED, onUpdated);
      dmSocket.off(WS_DM_EVENTS.DM_MESSAGE_DELETED, onDeleted);
      dmSocket.off(WS_DM_EVENTS.DM_TYPING_UPDATE, onTyping);
      dmSocket.off(WS_DM_EVENTS.DM_READ, onRead);
      dmSocket.off(WS_DM_EVENTS.DM_PREVIEWS_RESOLVED, onPreviews);
    };
  }, [dmSocket, conversationId]);
}
