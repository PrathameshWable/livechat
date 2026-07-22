import { create } from 'zustand';
import { io, Socket } from 'socket.io-client';
import { refreshAccessToken } from '@/lib/api';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

interface SocketState {
  socket: Socket | null;
  dmSocket: Socket | null;
  voiceSocket: Socket | null;
  isConnected: boolean;

  connect: () => void;
  disconnect: () => void;
}

/**
 * Auth is a callback so every (re)connection attempt reads the CURRENT token.
 * Access tokens rotate every 15 minutes — a static `auth: { token }` goes
 * stale and every reconnect after that is silently rejected.
 */
function socketOptions() {
  return {
    auth: (cb: (data: { token: string | null }) => void) =>
      cb({ token: localStorage.getItem('access_token') }),
    transports: ['websocket'] as string[],
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
  };
}

/**
 * socket.io does NOT auto-retry when the server middleware rejects the
 * handshake (e.g. expired token). Refresh the token and reconnect manually.
 */
function recoverOnAuthError(socket: Socket) {
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  socket.on('connect_error', (err) => {
    if (socket.active) return; // transport-level error: socket.io retries on its own
    if (retryTimer) return;

    const isAuthError = /unauthorized/i.test(err.message);
    retryTimer = setTimeout(
      async () => {
        retryTimer = null;
        try {
          if (isAuthError) await refreshAccessToken();
        } catch {
          return; // refresh failed → session is gone; interceptor handles logout
        }
        if (!socket.connected) socket.connect();
      },
      isAuthError ? 500 : 3000,
    );
  });
}

export const useSocketStore = create<SocketState>((set, get) => ({
  socket: null,
  dmSocket: null,
  voiceSocket: null,
  isConnected: false,

  connect: () => {
    // Sockets already exist — they manage their own reconnection
    if (get().socket) return;

    const socket = io(API_URL, socketOptions());
    const dmSocket = io(`${API_URL}/dm`, socketOptions());
    const voiceSocket = io(`${API_URL}/voice`, socketOptions());

    recoverOnAuthError(socket);
    recoverOnAuthError(dmSocket);
    recoverOnAuthError(voiceSocket);

    socket.on('connect', () => set({ isConnected: true }));
    socket.on('disconnect', () => set({ isConnected: false }));

    set({ socket, dmSocket, voiceSocket });
  },

  disconnect: () => {
    const { socket, dmSocket, voiceSocket } = get();
    socket?.disconnect();
    dmSocket?.disconnect();
    voiceSocket?.disconnect();
    set({ socket: null, dmSocket: null, voiceSocket: null, isConnected: false });
  },
}));
