import { create } from 'zustand';
import { IVoiceParticipant } from '@livechat/shared';

interface VoiceState {
  /** channel the local user is connected to (null = not in voice) */
  activeChannelId: string | null;
  connecting: boolean;
  error: string | null;
  participants: IVoiceParticipant[];

  // Local AV state
  muted: boolean;
  deafened: boolean;
  cameraOn: boolean;
  screenSharing: boolean;
  pushToTalk: boolean;
  /** bumped whenever a MediaStream is added/removed in the VoiceClient */
  streamVersion: number;

  // Sidebar rosters for every voice channel in the workspace
  rosters: Record<string, IVoiceParticipant[]>;

  setConnection: (channelId: string | null, connecting?: boolean) => void;
  setError: (error: string | null) => void;
  setParticipants: (participants: IVoiceParticipant[]) => void;
  upsertParticipant: (participant: IVoiceParticipant) => void;
  removeParticipant: (userId: string) => void;
  patchParticipant: (userId: string, patch: Partial<IVoiceParticipant>) => void;
  setLocalFlags: (
    patch: Partial<Pick<VoiceState, 'muted' | 'deafened' | 'cameraOn' | 'screenSharing' | 'pushToTalk'>>,
  ) => void;
  bumpStreams: () => void;
  setRoster: (channelId: string, participants: IVoiceParticipant[]) => void;
  reset: () => void;
}

export const useVoiceStore = create<VoiceState>((set) => ({
  activeChannelId: null,
  connecting: false,
  error: null,
  participants: [],
  muted: false,
  deafened: false,
  cameraOn: false,
  screenSharing: false,
  pushToTalk: false,
  streamVersion: 0,
  rosters: {},

  setConnection: (activeChannelId, connecting = false) => set({ activeChannelId, connecting }),
  setError: (error) => set({ error }),
  setParticipants: (participants) => set({ participants }),

  upsertParticipant: (participant) =>
    set((s) => {
      const idx = s.participants.findIndex((p) => p.userId === participant.userId);
      if (idx === -1) return { participants: [...s.participants, participant] };
      const next = [...s.participants];
      next[idx] = participant;
      return { participants: next };
    }),

  removeParticipant: (userId) =>
    set((s) => ({ participants: s.participants.filter((p) => p.userId !== userId) })),

  patchParticipant: (userId, patch) =>
    set((s) => ({
      participants: s.participants.map((p) => (p.userId === userId ? { ...p, ...patch } : p)),
    })),

  setLocalFlags: (patch) => set(patch),
  bumpStreams: () => set((s) => ({ streamVersion: s.streamVersion + 1 })),

  setRoster: (channelId, participants) =>
    set((s) => ({ rosters: { ...s.rosters, [channelId]: participants } })),

  reset: () =>
    set({
      activeChannelId: null,
      connecting: false,
      error: null,
      participants: [],
      muted: false,
      deafened: false,
      cameraOn: false,
      screenSharing: false,
      streamVersion: 0,
    }),
}));
