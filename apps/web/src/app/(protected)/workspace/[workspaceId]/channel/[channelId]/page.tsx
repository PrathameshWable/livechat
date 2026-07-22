'use client';

import { Suspense } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { useWorkspaceStore } from '@/store/workspace.store';
import { ChannelView } from '@/components/channel/channel-view';
import { VoiceRoom } from '@/components/voice/voice-room';

export default function ChannelPage() {
  return (
    <Suspense fallback={null}>
      <ChannelPageContent />
    </Suspense>
  );
}

function ChannelPageContent() {
  const params = useParams<{ workspaceId: string; channelId: string }>();
  const searchParams = useSearchParams();
  const channels = useWorkspaceStore((s) => s.channels[params.workspaceId] ?? []);
  const workspaces = useWorkspaceStore((s) => s.workspaces);

  const channel = channels.find((c) => c.id === params.channelId);
  const myRole = workspaces.find((w) => w.id === params.workspaceId)?.myRole;
  const canDelete = myRole === 'OWNER' || myRole === 'ADMIN';
  const canPin = myRole === 'OWNER' || myRole === 'ADMIN' || myRole === 'MODERATOR';
  const jumpTo = searchParams.get('jump');

  if (!channel) {
    return (
      <div className="flex flex-1 items-center justify-center text-muted-foreground">
        Channel not found
      </div>
    );
  }

  if (channel.type === 'VOICE') {
    return <VoiceRoom key={channel.id} channel={channel} />;
  }

  return (
    <ChannelView
      key={channel.id}
      channel={channel}
      canDelete={canDelete}
      canPin={canPin}
      jumpTo={jumpTo}
    />
  );
}
