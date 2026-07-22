'use client';

import { useCallback, useEffect, useState } from 'react';
import { Users } from 'lucide-react';
import { IDirectMessage, IDmConversation, WS_DM_EVENTS } from '@livechat/shared';
import { dmApi } from '@/lib/chat-api';
import { useDmSocket } from '@/hooks/use-dm-socket';
import { useUpload } from '@/hooks/use-upload';
import { useAuthStore } from '@/store/auth.store';
import { useDmStore } from '@/store/dm.store';
import { useSocketStore } from '@/store/socket.store';
import { useWorkspaceStore } from '@/store/workspace.store';
import { RichComposer } from '@/components/chat/rich-composer';
import { TypingIndicator } from '@/components/channel/typing-indicator';
import { UserAvatar } from '@/components/workspace/user-avatar';
import { MessageList } from '@/components/channel/message-list';
import { LocalMessage } from '@/store/message.store';

export function DmView({ conversation }: { conversation: IDmConversation }) {
  const me = useAuthStore((s) => s.user);
  const dmSocket = useSocketStore((s) => s.dmSocket);
  const presence = useWorkspaceStore((s) => s.presence);
  const messages = useDmStore((s) => s.messages[conversation.id] ?? []);
  const hasMore = useDmStore((s) => s.hasMore[conversation.id] ?? false);
  const cursor = useDmStore((s) => s.cursors[conversation.id] ?? null);
  const typingUsers = useDmStore((s) => s.typingUsers[conversation.id] ?? []);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const upload = useUpload();

  useDmSocket(conversation.id);

  const others = conversation.participants.filter((p) => p.id !== me?.id);
  const title = conversation.isGroup
    ? (conversation.name ?? others.map((o) => o.displayName ?? o.username).join(', '))
    : (others[0]?.displayName ?? others[0]?.username ?? 'Unknown');

  useEffect(() => {
    let cancelled = false;
    setInitialLoaded(false);

    dmApi
      .messages(conversation.id)
      .then((page) => {
        if (cancelled) return;
        useDmStore
          .getState()
          .setMessages(conversation.id, [...page.data].reverse(), page.cursor, page.hasMore);
        setInitialLoaded(true);
      })
      .catch(() => setInitialLoaded(true));

    return () => {
      cancelled = true;
    };
  }, [conversation.id]);

  // Mark as read while viewing
  useEffect(() => {
    if (!initialLoaded || !dmSocket) return;
    const last = messages[messages.length - 1];
    useDmStore.getState().clearConversationUnread(conversation.id);
    dmSocket.emit(WS_DM_EVENTS.DM_MARK_READ, {
      conversationId: conversation.id,
      messageId: last?.id,
    });
  }, [initialLoaded, messages.length, conversation.id, dmSocket]);

  const loadMore = useCallback(async () => {
    if (!cursor || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const page = await dmApi.messages(conversation.id, cursor);
      useDmStore
        .getState()
        .prependMessages(conversation.id, [...page.data].reverse(), page.cursor, page.hasMore);
    } finally {
      setIsLoadingMore(false);
    }
  }, [conversation.id, cursor, isLoadingMore]);

  const sendMessage = useCallback(
    (content: string) => {
      if (!me) return false;
      const attachmentIds = upload.readyAttachmentIds;
      if (!content && !attachmentIds.length) return false;
      const nonce = crypto.randomUUID();

      const optimistic: IDirectMessage & { pending: boolean } = {
        id: `local-${nonce}`,
        conversationId: conversation.id,
        author: {
          id: me.id,
          username: me.username,
          displayName: me.displayName,
          avatarUrl: me.avatarUrl,
          bio: me.bio,
          status: me.status,
          createdAt: me.createdAt,
        },
        content,
        isEdited: false,
        isDeleted: false,
        nonce,
        createdAt: new Date(),
        updatedAt: new Date(),
        attachments: [],
        linkPreviews: null,
        pending: true,
      };
      useDmStore.getState().addMessage(conversation.id, optimistic);

      if (dmSocket?.connected) {
        dmSocket.emit(WS_DM_EVENTS.DM_SEND, {
          conversationId: conversation.id,
          content,
          nonce,
          attachmentIds,
        });
      } else {
        // REST fallback when the socket is down
        dmApi.send(conversation.id, content, nonce, attachmentIds).then((message) => {
          useDmStore.getState().addMessage(conversation.id, message);
        });
      }
      upload.clear();
    },
    [conversation.id, me, dmSocket, upload],
  );

  const editMessage = useCallback(
    (messageId: string, content: string) => {
      dmSocket?.emit(WS_DM_EVENTS.DM_EDIT, { messageId, content });
    },
    [dmSocket],
  );

  const deleteMessage = useCallback(
    (messageId: string) => {
      dmSocket?.emit(WS_DM_EVENTS.DM_DELETE, { messageId });
    },
    [dmSocket],
  );

  // DM messages have no channelId/mentions/threads; adapt to the shared MessageList shape
  const adapted: LocalMessage[] = messages.map((m) => ({
    ...m,
    channelId: conversation.id,
    deletedAt: null,
    mentions: [],
    attachments: m.attachments ?? [],
    reactions: [],
    parentId: null,
    replyCount: 0,
    lastReplyAt: null,
    pinnedAt: null,
    pinnedById: null,
    linkPreviews: m.linkPreviews ?? null,
    forwardOf: null,
  }));

  // Read receipts: participants (except me) who have read up to the last message
  const lastMessage = messages[messages.length - 1];
  const seenBy = lastMessage
    ? (conversation.participantStates ?? [])
        .filter(
          (p) =>
            p.userId !== me?.id &&
            (p.lastReadMsgId === lastMessage.id ||
              +new Date(p.lastReadAt) >= +new Date(lastMessage.createdAt)),
        )
        .map((p) => conversation.participants.find((u) => u.id === p.userId))
        .filter((u): u is NonNullable<typeof u> => !!u)
    : [];

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b px-4 py-3">
        {conversation.isGroup ? (
          <div className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/20">
            <Users className="h-3.5 w-3.5 text-primary" />
          </div>
        ) : (
          others[0] && (
            <UserAvatar
              username={others[0].username}
              displayName={others[0].displayName}
              avatarUrl={others[0].avatarUrl}
              status={presence[others[0].id] ?? others[0].status}
              size="sm"
            />
          )
        )}
        <h1 className="font-semibold">{title}</h1>
        {conversation.isGroup && (
          <span className="text-xs text-muted-foreground">
            {conversation.participants.length} members
          </span>
        )}
      </div>

      <MessageList
        messages={adapted}
        hasMore={hasMore}
        isLoadingMore={isLoadingMore}
        onLoadMore={loadMore}
        canDelete={false}
        onEdit={editMessage}
        onDelete={deleteMessage}
      />

      {/* Read receipts */}
      {seenBy.length > 0 && lastMessage?.author.id === me?.id && (
        <div className="flex items-center justify-end gap-1 px-4 pb-1">
          <span className="text-[10px] text-muted-foreground">Seen by</span>
          {seenBy.map((u) => (
            <UserAvatar
              key={u.id}
              username={u.username}
              displayName={u.displayName}
              avatarUrl={u.avatarUrl}
              size="sm"
              className="scale-75"
            />
          ))}
        </div>
      )}

      <TypingIndicator users={typingUsers} />

      <RichComposer
        placeholder={`Message ${title}`}
        onSend={sendMessage}
        onTypingStart={() =>
          dmSocket?.emit(WS_DM_EVENTS.DM_TYPING_START, { conversationId: conversation.id })
        }
        onTypingStop={() =>
          dmSocket?.emit(WS_DM_EVENTS.DM_TYPING_STOP, { conversationId: conversation.id })
        }
        onFiles={(files) => void upload.addFiles(files)}
        uploads={upload.uploads}
        onRemoveUpload={upload.remove}
        isUploading={upload.isUploading}
      />
    </div>
  );
}
