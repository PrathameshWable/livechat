'use client';

import { Device } from 'mediasoup-client';
import type { Consumer, Producer, Transport } from 'mediasoup-client/types';
import type { Socket } from 'socket.io-client';
import { WS_VOICE_EVENTS } from '@livechat/shared';
import { useVoiceStore } from '@/store/voice.store';

type StreamSource = 'mic' | 'camera' | 'screen';

interface RemoteProducerInfo {
  userId: string;
  producerId: string;
  kind: 'audio' | 'video';
  source: string;
}

const SPEAKING_THRESHOLD = 0.02;
const SPEAKING_INTERVAL_MS = 200;

function emitAck<T = Record<string, unknown>>(socket: Socket, event: string, payload?: unknown) {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} timed out`)), 10000);
    socket.emit(event, payload ?? {}, (res: T & { error?: string }) => {
      clearTimeout(timer);
      if (res && typeof res === 'object' && 'error' in res && res.error) {
        reject(new Error(res.error));
      } else {
        resolve(res);
      }
    });
  });
}

/**
 * Singleton owning all WebRTC state (mediasoup Device, transports,
 * producers/consumers, MediaStreams). React reads via useVoiceStore +
 * getRemoteStream/getLocalStream; `streamVersion` bumps trigger re-renders.
 */
class VoiceClient {
  private socket: Socket | null = null;
  private device: Device | null = null;
  private sendTransport: Transport | null = null;
  private recvTransport: Transport | null = null;
  private channelId: string | null = null;

  private micProducer: Producer | null = null;
  private cameraProducer: Producer | null = null;
  private screenProducer: Producer | null = null;

  private micStream: MediaStream | null = null;
  private cameraStream: MediaStream | null = null;
  private screenStream: MediaStream | null = null;

  /** userId → source → stream */
  private remoteStreams = new Map<string, Map<string, MediaStream>>();
  private consumers = new Map<string, Consumer>(); // producerId → consumer

  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private speakingTimer: ReturnType<typeof setInterval> | null = null;
  private wasSpeaking = false;

  private pttKeyDown = false;
  private pttHandlersBound = false;

  private micDeviceId: string | undefined;
  private cameraDeviceId: string | undefined;
  sinkId: string | undefined; // speaker; applied by <audio> elements

  // ── Join / leave ─────────────────────────────────────────────────────────────

  async join(socket: Socket, channelId: string) {
    const store = useVoiceStore.getState();
    if (store.activeChannelId === channelId) return;
    if (store.activeChannelId) await this.leave();

    store.setConnection(channelId, true);
    store.setError(null);
    this.socket = socket;
    this.channelId = channelId;

    try {
      const res = await emitAck<{
        routerRtpCapabilities: Parameters<Device['load']>[0]['routerRtpCapabilities'];
        participants: Parameters<typeof store.setParticipants>[0];
        producers: RemoteProducerInfo[];
      }>(socket, WS_VOICE_EVENTS.JOIN, { channelId });

      this.device = new Device();
      await this.device.load({ routerRtpCapabilities: res.routerRtpCapabilities });

      this.sendTransport = await this.createTransport('send');
      this.recvTransport = await this.createTransport('recv');

      this.bindSocketListeners(socket);

      // Mic first — voice channels default to talking
      await this.startMic();

      // Consume everyone already producing
      for (const producer of res.producers) {
        await this.consumeRemote(producer).catch(() => {});
      }

      useVoiceStore.getState().setParticipants(res.participants);
      useVoiceStore.getState().setConnection(channelId, false);
    } catch (err) {
      useVoiceStore.getState().setError((err as Error).message);
      useVoiceStore.getState().setConnection(null, false);
      await this.cleanup();
    }
  }

  async leave() {
    if (this.socket && this.channelId) {
      try {
        await emitAck(this.socket, WS_VOICE_EVENTS.LEAVE);
      } catch {
        /* server also cleans up on disconnect */
      }
    }
    await this.cleanup();
    useVoiceStore.getState().reset();
  }

  private async cleanup() {
    if (this.speakingTimer) clearInterval(this.speakingTimer);
    this.speakingTimer = null;
    this.wasSpeaking = false;

    this.micProducer?.close();
    this.cameraProducer?.close();
    this.screenProducer?.close();
    this.micProducer = this.cameraProducer = this.screenProducer = null;

    for (const stream of [this.micStream, this.cameraStream, this.screenStream]) {
      stream?.getTracks().forEach((t) => t.stop());
    }
    this.micStream = this.cameraStream = this.screenStream = null;

    this.sendTransport?.close();
    this.recvTransport?.close();
    this.sendTransport = this.recvTransport = null;

    for (const consumer of this.consumers.values()) consumer.close();
    this.consumers.clear();
    this.remoteStreams.clear();

    await this.audioCtx?.close().catch(() => {});
    this.audioCtx = null;
    this.analyser = null;

    if (this.socket) {
      for (const event of Object.values(WS_VOICE_EVENTS)) this.socket.off(event);
      this.socket.off('disconnect');
    }
    this.device = null;
    this.channelId = null;
  }

  // ── Transports ───────────────────────────────────────────────────────────────

  private async createTransport(direction: 'send' | 'recv'): Promise<Transport> {
    if (!this.socket || !this.device) throw new Error('Not connected');

    const params = await emitAck<{
      id: string;
      iceParameters: never;
      iceCandidates: never;
      dtlsParameters: never;
    }>(this.socket, WS_VOICE_EVENTS.CREATE_TRANSPORT);

    const transport =
      direction === 'send'
        ? this.device.createSendTransport(params)
        : this.device.createRecvTransport(params);

    transport.on('connect', ({ dtlsParameters }, callback, errback) => {
      emitAck(this.socket!, WS_VOICE_EVENTS.CONNECT_TRANSPORT, {
        transportId: transport.id,
        dtlsParameters,
      })
        .then(() => callback())
        .catch(errback);
    });

    if (direction === 'send') {
      transport.on('produce', ({ kind, rtpParameters, appData }, callback, errback) => {
        emitAck<{ producerId: string }>(this.socket!, WS_VOICE_EVENTS.PRODUCE, {
          transportId: transport.id,
          kind,
          rtpParameters,
          source: (appData as { source?: string }).source ?? 'mic',
        })
          .then(({ producerId }) => callback({ id: producerId }))
          .catch(errback);
      });
    }

    return transport;
  }

  // ── Local media ──────────────────────────────────────────────────────────────

  private async startMic() {
    this.micStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: this.micDeviceId ? { exact: this.micDeviceId } : undefined,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    const track = this.micStream.getAudioTracks()[0];
    this.micProducer = await this.sendTransport!.produce({
      track,
      appData: { source: 'mic' },
      codecOptions: { opusStereo: false, opusDtx: true },
    });
    this.startSpeakingDetection();

    // Respect current flags (mute persisted across rejoin, PTT idle state)
    const { muted, pushToTalk } = useVoiceStore.getState();
    if (muted || (pushToTalk && !this.pttKeyDown)) this.micProducer.pause();
  }

  private startSpeakingDetection() {
    if (!this.micStream) return;
    this.audioCtx = new AudioContext();
    const source = this.audioCtx.createMediaStreamSource(this.micStream);
    this.analyser = this.audioCtx.createAnalyser();
    this.analyser.fftSize = 512;
    source.connect(this.analyser);
    const data = new Uint8Array(this.analyser.frequencyBinCount);

    this.speakingTimer = setInterval(() => {
      if (!this.analyser) return;
      this.analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (const v of data) {
        const norm = (v - 128) / 128;
        sum += norm * norm;
      }
      const rms = Math.sqrt(sum / data.length);
      const { muted } = useVoiceStore.getState();
      const speaking = !muted && !this.micProducer?.paused && rms > SPEAKING_THRESHOLD;

      if (speaking !== this.wasSpeaking) {
        this.wasSpeaking = speaking;
        this.setState({ speaking });
        const me = this.myUserId();
        if (me) useVoiceStore.getState().patchParticipant(me, { speaking });
      }
    }, SPEAKING_INTERVAL_MS);
  }

  private myUserId(): string | null {
    // The auth store import is avoided here to keep this module UI-free;
    // participants include the local user, identified by matching producer state.
    return this.localUserId;
  }

  localUserId: string | null = null;

  // ── Controls ─────────────────────────────────────────────────────────────────

  toggleMute() {
    const store = useVoiceStore.getState();
    const muted = !store.muted;
    store.setLocalFlags({ muted });
    if (muted) this.micProducer?.pause();
    else if (!store.pushToTalk || this.pttKeyDown) this.micProducer?.resume();
    this.setState({ muted });
    if (this.localUserId) store.patchParticipant(this.localUserId, { muted });
  }

  toggleDeafen() {
    const store = useVoiceStore.getState();
    const deafened = !store.deafened;
    // Deafening also mutes (Discord convention)
    store.setLocalFlags({ deafened, muted: deafened ? true : store.muted });
    if (deafened) this.micProducer?.pause();
    this.setState({ deafened, muted: deafened ? true : store.muted });
    if (this.localUserId) {
      store.patchParticipant(this.localUserId, { deafened, muted: deafened ? true : store.muted });
    }
    store.bumpStreams(); // audio elements re-read the deafened flag
  }

  setPushToTalk(enabled: boolean) {
    const store = useVoiceStore.getState();
    store.setLocalFlags({ pushToTalk: enabled });
    if (enabled) {
      this.bindPttHandlers();
      if (!this.pttKeyDown && !store.muted) this.micProducer?.pause();
    } else if (!store.muted) {
      this.micProducer?.resume();
    }
  }

  private bindPttHandlers() {
    if (this.pttHandlersBound) return;
    this.pttHandlersBound = true;

    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Control') return;
      const { pushToTalk, muted, activeChannelId } = useVoiceStore.getState();
      if (!pushToTalk || muted || !activeChannelId || this.pttKeyDown) return;
      this.pttKeyDown = true;
      this.micProducer?.resume();
    });
    window.addEventListener('keyup', (e) => {
      if (e.key !== 'Control') return;
      this.pttKeyDown = false;
      const { pushToTalk, activeChannelId } = useVoiceStore.getState();
      if (pushToTalk && activeChannelId) this.micProducer?.pause();
    });
  }

  async toggleCamera() {
    const store = useVoiceStore.getState();
    if (store.cameraOn) {
      if (this.cameraProducer) {
        await emitAck(this.socket!, WS_VOICE_EVENTS.CLOSE_PRODUCER, {
          producerId: this.cameraProducer.id,
        }).catch(() => {});
        this.cameraProducer.close();
        this.cameraProducer = null;
      }
      this.cameraStream?.getTracks().forEach((t) => t.stop());
      this.cameraStream = null;
      store.setLocalFlags({ cameraOn: false });
      this.setState({ cameraOn: false });
      if (this.localUserId) store.patchParticipant(this.localUserId, { cameraOn: false });
      store.bumpStreams();
      return;
    }

    this.cameraStream = await navigator.mediaDevices.getUserMedia({
      video: {
        deviceId: this.cameraDeviceId ? { exact: this.cameraDeviceId } : undefined,
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
    });
    const track = this.cameraStream.getVideoTracks()[0];
    track.onended = () => void this.toggleCamera();
    this.cameraProducer = await this.sendTransport!.produce({
      track,
      appData: { source: 'camera' },
    });
    store.setLocalFlags({ cameraOn: true });
    this.setState({ cameraOn: true });
    if (this.localUserId) store.patchParticipant(this.localUserId, { cameraOn: true });
    store.bumpStreams();
  }

  async toggleScreenShare() {
    const store = useVoiceStore.getState();
    if (store.screenSharing) {
      if (this.screenProducer) {
        await emitAck(this.socket!, WS_VOICE_EVENTS.CLOSE_PRODUCER, {
          producerId: this.screenProducer.id,
        }).catch(() => {});
        this.screenProducer.close();
        this.screenProducer = null;
      }
      this.screenStream?.getTracks().forEach((t) => t.stop());
      this.screenStream = null;
      store.setLocalFlags({ screenSharing: false });
      this.setState({ screenSharing: false });
      if (this.localUserId) store.patchParticipant(this.localUserId, { screenSharing: false });
      store.bumpStreams();
      return;
    }

    this.screenStream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 30 } },
      audio: false,
    });
    const track = this.screenStream.getVideoTracks()[0];
    track.onended = () => void this.toggleScreenShare(); // browser "stop sharing" button
    this.screenProducer = await this.sendTransport!.produce({
      track,
      appData: { source: 'screen' },
    });
    store.setLocalFlags({ screenSharing: true });
    this.setState({ screenSharing: true });
    if (this.localUserId) store.patchParticipant(this.localUserId, { screenSharing: true });
    store.bumpStreams();
  }

  // ── Device selection ─────────────────────────────────────────────────────────

  async listDevices() {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return {
      mics: devices.filter((d) => d.kind === 'audioinput'),
      speakers: devices.filter((d) => d.kind === 'audiooutput'),
      cameras: devices.filter((d) => d.kind === 'videoinput'),
    };
  }

  async setMic(deviceId: string) {
    this.micDeviceId = deviceId;
    if (!this.micProducer) return;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { deviceId: { exact: deviceId }, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    const track = stream.getAudioTracks()[0];
    await this.micProducer.replaceTrack({ track });
    this.micStream?.getTracks().forEach((t) => t.stop());
    this.micStream = stream;
  }

  async setCamera(deviceId: string) {
    this.cameraDeviceId = deviceId;
    if (!this.cameraProducer) return;
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
    const track = stream.getVideoTracks()[0];
    await this.cameraProducer.replaceTrack({ track });
    this.cameraStream?.getTracks().forEach((t) => t.stop());
    this.cameraStream = stream;
    useVoiceStore.getState().bumpStreams();
  }

  setSpeaker(deviceId: string) {
    this.sinkId = deviceId;
    useVoiceStore.getState().bumpStreams();
  }

  // ── Remote consumption ───────────────────────────────────────────────────────

  private bindSocketListeners(socket: Socket) {
    // A dropped voice socket means the SFU room is gone (server restart) —
    // reset to the "Join Voice" state instead of showing a dead room.
    socket.on('disconnect', () => {
      void this.cleanup();
      useVoiceStore.getState().reset();
    });

    socket.on(WS_VOICE_EVENTS.NEW_PRODUCER, (p: RemoteProducerInfo & { channelId: string }) => {
      if (p.channelId !== this.channelId) return;
      void this.consumeRemote(p).catch(() => {});
    });

    socket.on(
      WS_VOICE_EVENTS.PRODUCER_CLOSED,
      (p: { channelId: string; userId: string; producerId: string }) => {
        const consumer = this.consumers.get(p.producerId);
        if (consumer) {
          consumer.close();
          this.consumers.delete(p.producerId);
        }
        // Drop whichever stream held this producer's track
        const bySource = this.remoteStreams.get(p.userId);
        if (bySource) {
          for (const [source, stream] of bySource) {
            if (stream.getTracks().every((t) => t.readyState === 'ended') || consumer) {
              if (consumer && stream.getTracks().includes(consumer.track)) {
                bySource.delete(source);
              }
            }
          }
          // Simplest reliable cleanup: rebuild map without ended tracks
          for (const [source, stream] of [...bySource]) {
            if (stream.getTracks().every((t) => t.readyState === 'ended')) bySource.delete(source);
          }
        }
        useVoiceStore.getState().bumpStreams();
      },
    );

    socket.on(
      WS_VOICE_EVENTS.PEER_JOINED,
      (p: { channelId: string; participant: Parameters<ReturnType<typeof useVoiceStore.getState>['upsertParticipant']>[0] }) => {
        if (p.channelId !== this.channelId || !p.participant) return;
        useVoiceStore.getState().upsertParticipant(p.participant);
      },
    );

    socket.on(WS_VOICE_EVENTS.PEER_LEFT, (p: { channelId: string; userId: string }) => {
      if (p.channelId !== this.channelId) return;
      useVoiceStore.getState().removeParticipant(p.userId);
      this.remoteStreams.delete(p.userId);
      useVoiceStore.getState().bumpStreams();
    });

    socket.on(
      WS_VOICE_EVENTS.PEER_STATE,
      (p: { channelId: string; userId: string } & Record<string, boolean>) => {
        if (p.channelId !== this.channelId) return;
        const patch = { ...p } as Partial<Record<string, boolean>> & { userId?: string; channelId?: string };
        delete patch.channelId;
        delete patch.userId;
        useVoiceStore.getState().patchParticipant(p.userId, patch as Record<string, boolean>);
      },
    );
  }

  private async consumeRemote(info: RemoteProducerInfo) {
    if (!this.socket || !this.device || !this.recvTransport) return;

    const params = await emitAck<{
      consumerId: string;
      producerId: string;
      kind: 'audio' | 'video';
      rtpParameters: never;
    }>(this.socket, WS_VOICE_EVENTS.CONSUME, {
      transportId: this.recvTransport.id,
      producerId: info.producerId,
      rtpCapabilities: this.device.rtpCapabilities,
    });

    const consumer = await this.recvTransport.consume({
      id: params.consumerId,
      producerId: params.producerId,
      kind: params.kind,
      rtpParameters: params.rtpParameters,
      appData: { userId: info.userId, source: info.source },
    });
    this.consumers.set(info.producerId, consumer);

    let bySource = this.remoteStreams.get(info.userId);
    if (!bySource) {
      bySource = new Map();
      this.remoteStreams.set(info.userId, bySource);
    }
    bySource.set(info.source, new MediaStream([consumer.track]));

    await emitAck(this.socket, WS_VOICE_EVENTS.RESUME_CONSUMER, { consumerId: params.consumerId });
    useVoiceStore.getState().bumpStreams();
  }

  // ── Accessors for React ──────────────────────────────────────────────────────

  getRemoteStream(userId: string, source: StreamSource): MediaStream | null {
    return this.remoteStreams.get(userId)?.get(source) ?? null;
  }

  getLocalStream(source: StreamSource): MediaStream | null {
    if (source === 'camera') return this.cameraStream;
    if (source === 'screen') return this.screenStream;
    return this.micStream;
  }

  private setState(patch: Record<string, boolean>) {
    if (this.socket && this.channelId) {
      this.socket.emit(WS_VOICE_EVENTS.SET_STATE, patch);
    }
  }
}

export const voiceClient = new VoiceClient();
