'use client';

import { useParams } from 'next/navigation';
import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { dmApi } from '@/lib/chat-api';
import { useDmStore } from '@/store/dm.store';
import { DmView } from '@/components/dm/dm-view';

export default function DmPage() {
  const params = useParams<{ conversationId: string }>();
  const cached = useDmStore((s) =>
    s.conversations.find((c) => c.id === params.conversationId),
  );

  const { data, isLoading } = useQuery({
    queryKey: ['dm-conversation', params.conversationId],
    queryFn: () => dmApi.conversations().then((all) => all.find((c) => c.id === params.conversationId)),
    enabled: !cached,
  });

  useEffect(() => {
    if (data) useDmStore.getState().upsertConversation(data);
  }, [data]);

  const conversation = cached ?? data;

  if (isLoading && !conversation) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!conversation) {
    return (
      <div className="flex flex-1 items-center justify-center text-muted-foreground">
        Conversation not found
      </div>
    );
  }

  return <DmView key={conversation.id} conversation={conversation} />;
}
