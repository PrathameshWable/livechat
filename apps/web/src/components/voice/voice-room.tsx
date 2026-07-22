'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Headphones,
  VolumeX,
  Loader2,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  PhoneOff,
  Radio,
  Settings,
  Video,
  VideoOff,
  Volume2,
} from 'lucide-react';
import { IChannel, IVoiceParticipant } from '@livechat/shared';
import { cn } from '@/lib/utils';
import { voiceClient } from '@/lib/voice-client';
import { useAuthStore } from '@/store/auth.store';
import { useSocketStore } from '@/store/socket.store';
import { useVoiceStore } from '@/store/voice.store';
import { UserAvatar } from '@/components/workspace/user-avatar';
import { Button } from '@/components/ui/button';

/** Plays a remote participant's audio; respects deafen + speaker selection. */
function RemoteAudio({ userId }: { userId: string }) {
  const ref = useRef<HTMLAudioElement>(null);
  const deafened = useVoiceStore((s) => s.deafened);
  const streamVersion = useVoiceStore((s) => s.streamVersion);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const stream = voiceClient.getRemoteStream(userId, 'mic');
    if (el.srcObject !== stream) el.srcObject = stream;
    el.muted = deafened;
    if (voiceClient.sinkId && 'setSinkId' in el) {
      (el as HTMLAudioElement & { setSinkId: (id: string) => Promise<void> })
        .setSinkId(voiceClient.sinkId)
        .catch(() => {});
    }
    void el.play().catch(() => {});
  }, [userId, deafened, streamVersion]);

  return <audio ref={ref} autoPlay hidden />;
}

function VideoSurface({
  stream,
  mirrored,
  contain,
}: {
  stream: MediaStream | null;
  mirrored?: boolean;
  contain?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (el && el.srcObject !== stream) {
      el.srcObject = stream;
      void el.play().catch(() => {});
    }
  }, [stream]);

  if (!stream) return null;
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted
      className={cn(
        'h-full w-full',
        contain ? 'object-contain' : 'object-cover',
        mirrored && 'scale-x-[-1]',
      )}
    />
  );
}

function ParticipantTile({
  participant,
  isLocal,
}: {
  participant: IVoiceParticipant;
  isLocal: boolean;
}) {
  const streamVersion = useVoiceStore((s) => s.streamVersion);
  void streamVersion; // re-render when streams change

  const cameraStream = isLocal
    ? voiceClient.getLocalStream('camera')
    : voiceClient.getRemoteStream(participant.userId, 'camera');
  const screenStream = isLocal
    ? voiceClient.getLocalStream('screen')
    : voiceClient.getRemoteStream(participant.userId, 'screen');

  const name = participant.displayName ?? participant.username;
  const showVideo = participant.screenSharing && screenStream ? screenStream : cameraStream;

  return (
    <div
      className={cn(
        'relative flex aspect-video items-center justify-center overflow-hidden rounded-lg border bg-zinc-900',
        participant.speaking && 'ring-2 ring-green-500',
      )}
    >
      {showVideo && (participant.cameraOn || participant.screenSharing) ? (
        <VideoSurface
          stream={showVideo}
          mirrored={isLocal && showVideo === cameraStream}
          contain={showVideo === screenStream}
        />
      ) : (
        <UserAvatar
          username={participant.username}
          displayName={participant.displayName}
          avatarUrl={participant.avatarUrl}
          size="lg"
          className={cn(participant.speaking && 'rounded-full ring-2 ring-green-500')}
        />
      )}

      {/* Small camera PiP while screen sharing */}
      {participant.screenSharing && participant.cameraOn && cameraStream && (
        <div className="absolute bottom-2 right-2 h-20 w-32 overflow-hidden rounded border border-zinc-700">
          <VideoSurface stream={cameraStream} mirrored={isLocal} />
        </div>
      )}

      <div className="absolute bottom-2 left-2 flex items-center gap-1.5 rounded bg-black/60 px-2 py-0.5 text-xs text-white">
        {participant.muted ? (
          <MicOff className="h-3 w-3 text-red-400" />
        ) : (
          <Mic className={cn('h-3 w-3', participant.speaking && 'text-green-400')} />
        )}
        {participant.deafened && <VolumeX className="h-3 w-3 text-red-400" />}
        {participant.screenSharing && <Monitor className="h-3 w-3 text-blue-400" />}
        <span>
          {name}
          {isLocal && ' (you)'}
        </span>
      </div>

      {!isLocal && <RemoteAudio userId={participant.userId} />}
    </div>
  );
}

function DeviceSettings({ onClose }: { onClose: () => void }) {
  const [devices, setDevices] = useState<{
    mics: MediaDeviceInfo[];
    speakers: MediaDeviceInfo[];
    cameras: MediaDeviceInfo[];
  } | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void voiceClient.listDevices().then(setDevices);
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [onClose]);

  const select = (
    label: string,
    list: MediaDeviceInfo[] | undefined,
    onChange: (id: string) => void,
  ) => (
    <div className="space-y-1">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <select
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded border bg-background px-2 py-1.5 text-xs focus:outline-none"
      >
        {(list ?? []).map((d) => (
          <option key={d.deviceId} value={d.deviceId}>
            {d.label || `${label} ${d.deviceId.slice(0, 6)}`}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <div
      ref={ref}
      className="absolute bottom-14 right-0 z-50 w-72 space-y-3 rounded-lg border bg-popover p-3 shadow-lg"
    >
      <p className="text-sm font-semibold">Audio & Video</p>
      {select('Microphone', devices?.mics, (id) => void voiceClient.setMic(id))}
      {select('Speaker', devices?.speakers, (id) => voiceClient.setSpeaker(id))}
      {select('Camera', devices?.cameras, (id) => void voiceClient.setCamera(id))}
      <PttToggle />
    </div>
  );
}

function PttToggle() {
  const pushToTalk = useVoiceStore((s) => s.pushToTalk);
  return (
    <label className="flex cursor-pointer items-center justify-between rounded border px-2 py-1.5">
      <span className="flex items-center gap-1.5 text-xs">
        <Radio className="h-3.5 w-3.5 text-muted-foreground" />
        Push to talk <span className="text-muted-foreground">(hold Ctrl)</span>
      </span>
      <input
        type="checkbox"
        checked={pushToTalk}
        onChange={(e) => voiceClient.setPushToTalk(e.target.checked)}
      />
    </label>
  );
}

export function VoiceRoom({ channel }: { channel: IChannel }) {
  const me = useAuthStore((s) => s.user);
  const voiceSocket = useSocketStore((s) => s.voiceSocket);
  const activeChannelId = useVoiceStore((s) => s.activeChannelId);
  const connecting = useVoiceStore((s) => s.connecting);
  const error = useVoiceStore((s) => s.error);
  const participants = useVoiceStore((s) => s.participants);
  const { muted, deafened, cameraOn, screenSharing } = useVoiceStore((s) => ({
    muted: s.muted,
    deafened: s.deafened,
    cameraOn: s.cameraOn,
    screenSharing: s.screenSharing,
  }));
  const [settingsOpen, setSettingsOpen] = useState(false);

  const joined = activeChannelId === channel.id;

  useEffect(() => {
    if (me) voiceClient.localUserId = me.id;
  }, [me]);

  const gridCols =
    participants.length <= 1
      ? 'grid-cols-1'
      : participants.length <= 4
        ? 'grid-cols-2'
        : participants.length <= 9
          ? 'grid-cols-3'
          : 'grid-cols-4';

  return (
    <div className="flex h-full flex-col bg-zinc-950 text-white">
      {/* Header */}
      <div className="flex items-center gap-2 border-b border-zinc-800 px-4 py-3">
        <Volume2 className="h-5 w-5 text-zinc-400" />
        <h1 className="font-semibold">{channel.name}</h1>
        <span className="text-xs text-zinc-500">
          {participants.length} {participants.length === 1 ? 'person' : 'people'} connected
        </span>
      </div>

      {/* Body */}
      <div className="flex flex-1 items-center justify-center overflow-y-auto p-4">
        {!joined ? (
          <div className="text-center">
            <Volume2 className="mx-auto mb-3 h-12 w-12 text-zinc-600" />
            <p className="mb-1 text-lg font-semibold">{channel.name}</p>
            <p className="mb-4 text-sm text-zinc-400">
              {participants.length
                ? `${participants.length} ${participants.length === 1 ? 'person is' : 'people are'} here`
                : 'No one is here yet'}
            </p>
            {error && <p className="mb-3 text-sm text-red-400">{error}</p>}
            <Button
              onClick={() => voiceSocket && void voiceClient.join(voiceSocket, channel.id)}
              disabled={!voiceSocket || connecting}
            >
              {connecting && <Loader2 className="h-4 w-4 animate-spin" />}
              Join Voice
            </Button>
          </div>
        ) : (
          <div className={cn('grid w-full max-w-5xl gap-3', gridCols)}>
            {participants.map((p) => (
              <ParticipantTile key={p.userId} participant={p} isLocal={p.userId === me?.id} />
            ))}
          </div>
        )}
      </div>

      {/* Controls */}
      {joined && (
        <div className="relative flex items-center justify-center gap-2 border-t border-zinc-800 px-4 py-3">
          <ControlButton
            active={!muted}
            danger={muted}
            onClick={() => voiceClient.toggleMute()}
            title={muted ? 'Unmute' : 'Mute'}
          >
            {muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          </ControlButton>

          <ControlButton
            active={!deafened}
            danger={deafened}
            onClick={() => voiceClient.toggleDeafen()}
            title={deafened ? 'Undeafen' : 'Deafen'}
          >
            {deafened ? <VolumeX className="h-5 w-5" /> : <Headphones className="h-5 w-5" />}
          </ControlButton>

          <ControlButton
            active={cameraOn}
            onClick={() => void voiceClient.toggleCamera().catch(() => {})}
            title={cameraOn ? 'Turn off camera' : 'Turn on camera'}
          >
            {cameraOn ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
          </ControlButton>

          <ControlButton
            active={screenSharing}
            onClick={() => void voiceClient.toggleScreenShare().catch(() => {})}
            title={screenSharing ? 'Stop sharing' : 'Share screen'}
          >
            {screenSharing ? <MonitorOff className="h-5 w-5" /> : <Monitor className="h-5 w-5" />}
          </ControlButton>

          <div className="relative">
            <ControlButton onClick={() => setSettingsOpen((v) => !v)} title="Audio & video settings">
              <Settings className="h-5 w-5" />
            </ControlButton>
            {settingsOpen && <DeviceSettings onClose={() => setSettingsOpen(false)} />}
          </div>

          <button
            onClick={() => void voiceClient.leave()}
            title="Disconnect"
            className="ml-2 rounded-full bg-red-600 p-3 text-white transition-colors hover:bg-red-700"
          >
            <PhoneOff className="h-5 w-5" />
          </button>
        </div>
      )}
    </div>
  );
}

function ControlButton({
  active,
  danger,
  onClick,
  title,
  children,
}: {
  active?: boolean;
  danger?: boolean;
  onClick: () => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={cn(
        'rounded-full p-3 transition-colors',
        danger
          ? 'bg-red-600/20 text-red-400 hover:bg-red-600/30'
          : active
            ? 'bg-zinc-700 text-white hover:bg-zinc-600'
            : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700',
      )}
    >
      {children}
    </button>
  );
}
