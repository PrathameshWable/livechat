import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { ChannelType, User } from '@prisma/client';
import { Namespace, Socket } from 'socket.io';
import { WS_EVENTS, WS_VOICE_EVENTS } from '@livechat/shared';
import type { DtlsParameters, MediaKind, RtpCapabilities, RtpParameters } from 'mediasoup/node/lib/types';
import { PrismaService } from '../prisma/prisma.service';
import { WsAuthService } from '../gateway/ws-auth.service';
import { WsEmitterService } from '../gateway/ws-emitter.service';
import { MediasoupService } from './mediasoup.service';
import { VoiceStateService } from './voice-state.service';

type AuthedSocket = Socket & { data: { user: User } };

const room = (channelId: string) => `voice:${channelId}`;

@WebSocketGateway({
  namespace: '/voice',
  cors: {
    origin: process.env.WEB_URL ?? 'http://localhost:3000',
    credentials: true,
  },
})
export class VoiceGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Namespace;

  private readonly logger = new Logger(VoiceGateway.name);

  constructor(
    private readonly wsAuth: WsAuthService,
    private readonly wsEmitter: WsEmitterService,
    private readonly prisma: PrismaService,
    private readonly mediasoup: MediasoupService,
    private readonly state: VoiceStateService,
  ) {}

  afterInit(server: Namespace) {
    // Authenticate in middleware so no event can arrive before auth completes
    server.use(async (socket, next) => {
      const user = await this.wsAuth.authenticate(socket as Socket);
      if (!user) return next(new Error('Unauthorized'));
      socket.data.user = user;
      next();
    });
    this.logger.log('Voice gateway initialized');
  }

  handleConnection(socket: Socket) {
    if (!socket.data.user) socket.disconnect(true);
  }

  async handleDisconnect(socket: Socket) {
    const channelId = this.state.getChannelBySocket(socket.id);
    const user: User | undefined = socket.data.user;
    if (channelId && user) {
      await this.leaveChannel(socket, channelId, user);
    }
  }

  // ── Join / leave ─────────────────────────────────────────────────────────────

  @SubscribeMessage(WS_VOICE_EVENTS.JOIN)
  async onJoin(
    @ConnectedSocket() socket: AuthedSocket,
    @MessageBody() body: { channelId: string },
  ) {
    const user = socket.data.user;
    const channel = await this.prisma.channel.findUnique({ where: { id: body.channelId } });
    if (!channel || channel.type !== ChannelType.VOICE) {
      return { error: 'Voice channel not found' };
    }

    const member = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: channel.workspaceId, userId: user.id } },
    });
    if (!member) return { error: 'Not a member of this workspace' };

    if (
      channel.userLimit > 0 &&
      this.state.participantCount(channel.id) >= channel.userLimit &&
      !this.state.getPeer(channel.id, user.id)
    ) {
      return { error: 'This voice channel is full' };
    }

    // One voice channel at a time: leave any previous one first
    const previous = this.state.getChannelBySocket(socket.id);
    if (previous && previous !== channel.id) {
      await this.leaveChannel(socket, previous, user);
    }
    // Rejoin from another tab/device: drop the stale peer
    if (this.state.getPeer(channel.id, user.id)) {
      this.state.removePeer(channel.id, user.id);
    }

    const router = await this.mediasoup.getOrCreateRouter(channel.id);

    this.state.addPeer(channel.id, {
      userId: user.id,
      socketId: socket.id,
      username: user.username,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      muted: false,
      deafened: false,
      cameraOn: false,
      screenSharing: false,
      speaking: false,
      transports: new Map(),
      producers: new Map(),
      consumers: new Map(),
    });

    await socket.join(room(channel.id));

    // Existing producers the newcomer should consume
    const producers = this.state
      .getPeers(channel.id)
      .filter((p) => p.userId !== user.id)
      .flatMap((p) =>
        [...p.producers.values()].map(({ producer, source }) => ({
          userId: p.userId,
          producerId: producer.id,
          kind: producer.kind,
          source,
        })),
      );

    socket.to(room(channel.id)).emit(WS_VOICE_EVENTS.PEER_JOINED, {
      channelId: channel.id,
      participant: this.state.serializeParticipants(channel.id).find((p) => p.userId === user.id),
    });
    this.broadcastRoster(channel.id, channel.workspaceId);

    return {
      routerRtpCapabilities: router.rtpCapabilities,
      participants: this.state.serializeParticipants(channel.id),
      producers,
    };
  }

  @SubscribeMessage(WS_VOICE_EVENTS.LEAVE)
  async onLeave(@ConnectedSocket() socket: AuthedSocket) {
    const channelId = this.state.getChannelBySocket(socket.id);
    if (!channelId) return { left: false };
    await this.leaveChannel(socket, channelId, socket.data.user);
    return { left: true };
  }

  private async leaveChannel(socket: Socket, channelId: string, user: User) {
    const roomEmpty = this.state.removePeer(channelId, user.id);
    await socket.leave(room(channelId));

    socket.to(room(channelId)).emit(WS_VOICE_EVENTS.PEER_LEFT, {
      channelId,
      userId: user.id,
    });

    if (roomEmpty) this.mediasoup.closeRouter(channelId);

    const channel = await this.prisma.channel.findUnique({ where: { id: channelId } });
    if (channel) this.broadcastRoster(channelId, channel.workspaceId);
  }

  // ── Transports ───────────────────────────────────────────────────────────────

  @SubscribeMessage(WS_VOICE_EVENTS.CREATE_TRANSPORT)
  async onCreateTransport(@ConnectedSocket() socket: AuthedSocket) {
    const peer = this.peerOf(socket);
    if (!peer) return { error: 'Not in a voice channel' };
    const { channelId } = peer;

    try {
      const transport = await this.mediasoup.createWebRtcTransport(channelId);
      peer.peer.transports.set(transport.id, transport);
      transport.on('dtlsstatechange', (state: string) => {
        if (state === 'closed') peer.peer.transports.delete(transport.id);
      });

      return {
        id: transport.id,
        iceParameters: transport.iceParameters,
        iceCandidates: transport.iceCandidates,
        dtlsParameters: transport.dtlsParameters,
      };
    } catch (err) {
      this.logger.error(`createWebRtcTransport failed: ${(err as Error).message}`);
      return { error: 'Failed to create transport' };
    }
  }

  @SubscribeMessage(WS_VOICE_EVENTS.CONNECT_TRANSPORT)
  async onConnectTransport(
    @ConnectedSocket() socket: AuthedSocket,
    @MessageBody() body: { transportId: string; dtlsParameters: DtlsParameters },
  ) {
    const peer = this.peerOf(socket);
    const transport = peer?.peer.transports.get(body.transportId);
    if (!transport) return { error: 'Transport not found' };

    await transport.connect({ dtlsParameters: body.dtlsParameters });
    return { connected: true };
  }

  // ── Produce / consume ────────────────────────────────────────────────────────

  @SubscribeMessage(WS_VOICE_EVENTS.PRODUCE)
  async onProduce(
    @ConnectedSocket() socket: AuthedSocket,
    @MessageBody()
    body: {
      transportId: string;
      kind: MediaKind;
      rtpParameters: RtpParameters;
      source: string; // 'mic' | 'camera' | 'screen'
    },
  ) {
    const found = this.peerOf(socket);
    const transport = found?.peer.transports.get(body.transportId);
    if (!found || !transport) return { error: 'Transport not found' };

    const producer = await transport.produce({
      kind: body.kind,
      rtpParameters: body.rtpParameters,
      appData: { userId: found.peer.userId, source: body.source },
    });
    found.peer.producers.set(producer.id, { producer, source: body.source });

    producer.on('transportclose', () => found.peer.producers.delete(producer.id));

    socket.to(room(found.channelId)).emit(WS_VOICE_EVENTS.NEW_PRODUCER, {
      channelId: found.channelId,
      userId: found.peer.userId,
      producerId: producer.id,
      kind: producer.kind,
      source: body.source,
    });

    return { producerId: producer.id };
  }

  @SubscribeMessage(WS_VOICE_EVENTS.CLOSE_PRODUCER)
  async onCloseProducer(
    @ConnectedSocket() socket: AuthedSocket,
    @MessageBody() body: { producerId: string },
  ) {
    const found = this.peerOf(socket);
    const entry = found?.peer.producers.get(body.producerId);
    if (!found || !entry) return { closed: false };

    entry.producer.close();
    found.peer.producers.delete(body.producerId);

    socket.to(room(found.channelId)).emit(WS_VOICE_EVENTS.PRODUCER_CLOSED, {
      channelId: found.channelId,
      userId: found.peer.userId,
      producerId: body.producerId,
    });
    return { closed: true };
  }

  @SubscribeMessage(WS_VOICE_EVENTS.CONSUME)
  async onConsume(
    @ConnectedSocket() socket: AuthedSocket,
    @MessageBody()
    body: { transportId: string; producerId: string; rtpCapabilities: RtpCapabilities },
  ) {
    const found = this.peerOf(socket);
    const transport = found?.peer.transports.get(body.transportId);
    if (!found || !transport) return { error: 'Transport not found' };

    const router = this.mediasoup.getRouter(found.channelId);
    if (!router || !router.canConsume({ producerId: body.producerId, rtpCapabilities: body.rtpCapabilities })) {
      return { error: 'Cannot consume this producer' };
    }

    const consumer = await transport.consume({
      producerId: body.producerId,
      rtpCapabilities: body.rtpCapabilities,
      paused: true, // resumed by the client once wired to an element
    });
    found.peer.consumers.set(consumer.id, consumer);

    consumer.on('transportclose', () => found.peer.consumers.delete(consumer.id));
    consumer.on('producerclose', () => {
      found.peer.consumers.delete(consumer.id);
      socket.emit(WS_VOICE_EVENTS.PRODUCER_CLOSED, {
        channelId: found.channelId,
        userId: (consumer.appData as { userId?: string }).userId ?? '',
        producerId: body.producerId,
      });
    });

    return {
      consumerId: consumer.id,
      producerId: body.producerId,
      kind: consumer.kind,
      rtpParameters: consumer.rtpParameters,
    };
  }

  @SubscribeMessage(WS_VOICE_EVENTS.RESUME_CONSUMER)
  async onResumeConsumer(
    @ConnectedSocket() socket: AuthedSocket,
    @MessageBody() body: { consumerId: string },
  ) {
    const found = this.peerOf(socket);
    const consumer = found?.peer.consumers.get(body.consumerId);
    if (!consumer) return { error: 'Consumer not found' };
    await consumer.resume();
    return { resumed: true };
  }

  // ── AV state (mute/deafen/camera/screen/speaking) ────────────────────────────

  @SubscribeMessage(WS_VOICE_EVENTS.SET_STATE)
  async onSetState(
    @ConnectedSocket() socket: AuthedSocket,
    @MessageBody()
    body: {
      muted?: boolean;
      deafened?: boolean;
      cameraOn?: boolean;
      screenSharing?: boolean;
      speaking?: boolean;
    },
  ) {
    const found = this.peerOf(socket);
    if (!found) return { error: 'Not in a voice channel' };
    const { peer, channelId } = found;

    if (body.muted !== undefined) peer.muted = body.muted;
    if (body.deafened !== undefined) peer.deafened = body.deafened;
    if (body.cameraOn !== undefined) peer.cameraOn = body.cameraOn;
    if (body.screenSharing !== undefined) peer.screenSharing = body.screenSharing;
    if (body.speaking !== undefined) peer.speaking = body.speaking;

    socket.to(room(channelId)).emit(WS_VOICE_EVENTS.PEER_STATE, {
      channelId,
      userId: peer.userId,
      ...body,
    });

    // Speaking flickers too fast to spam the whole workspace; roster only on real changes
    if (body.speaking === undefined) {
      const channel = await this.prisma.channel.findUnique({ where: { id: channelId } });
      if (channel) this.broadcastRoster(channelId, channel.workspaceId);
    }
    return { ok: true };
  }

  // ── Helpers ──────────────────────────────────────────────────────────────────

  private peerOf(socket: AuthedSocket) {
    const channelId = this.state.getChannelBySocket(socket.id);
    if (!channelId) return null;
    const peer = this.state.getPeer(channelId, socket.data.user.id);
    if (!peer) return null;
    return { channelId, peer };
  }

  /** Sidebar roster: broadcast on the MAIN namespace to the workspace room. */
  private broadcastRoster(channelId: string, workspaceId: string) {
    this.wsEmitter.toWorkspace(workspaceId, WS_EVENTS.VOICE_STATE, {
      channelId,
      workspaceId,
      participants: this.state.serializeParticipants(channelId),
    });
  }
}
