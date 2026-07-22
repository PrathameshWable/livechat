import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as mediasoup from 'mediasoup';
import type {
  Router,
  RtpCodecCapability,
  WebRtcTransport,
  Worker,
} from 'mediasoup/node/lib/types';

const MEDIA_CODECS: RtpCodecCapability[] = [
  {
    kind: 'audio',
    mimeType: 'audio/opus',
    preferredPayloadType: 111,
    clockRate: 48000,
    channels: 2,
  },
  {
    kind: 'video',
    mimeType: 'video/VP8',
    preferredPayloadType: 96,
    clockRate: 90000,
    parameters: { 'x-google-start-bitrate': 1000 },
  },
];

/**
 * Owns the mediasoup worker pool and per-channel routers.
 * Routers are created lazily on first join and closed when a room empties.
 */
@Injectable()
export class MediasoupService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MediasoupService.name);
  private worker: Worker | null = null;
  private readonly routers = new Map<string, Router>(); // keyed by channelId

  private readonly listenIp: string;
  private readonly announcedIp: string | undefined;

  constructor(configService: ConfigService) {
    this.listenIp = configService.get<string>('MEDIASOUP_LISTEN_IP', '127.0.0.1');
    this.announcedIp = configService.get<string>('MEDIASOUP_ANNOUNCED_IP') || undefined;
  }

  async onModuleInit() {
    this.worker = await mediasoup.createWorker({
      logLevel: 'warn',
      rtcMinPort: 40000,
      rtcMaxPort: 40100,
    });
    this.worker.on('died', () => {
      this.logger.error('mediasoup worker died; exiting so the supervisor restarts us');
      setTimeout(() => process.exit(1), 1000);
    });
    this.logger.log(`mediasoup worker started (pid ${this.worker.pid})`);
  }

  onModuleDestroy() {
    this.worker?.close();
  }

  async getOrCreateRouter(channelId: string): Promise<Router> {
    const existing = this.routers.get(channelId);
    if (existing && !existing.closed) return existing;

    if (!this.worker) throw new Error('mediasoup worker not ready');
    const router = await this.worker.createRouter({ mediaCodecs: MEDIA_CODECS });
    this.routers.set(channelId, router);
    this.logger.debug(`Router created for channel ${channelId}`);
    return router;
  }

  getRouter(channelId: string): Router | undefined {
    const router = this.routers.get(channelId);
    return router && !router.closed ? router : undefined;
  }

  closeRouter(channelId: string) {
    const router = this.routers.get(channelId);
    if (router && !router.closed) router.close();
    this.routers.delete(channelId);
    this.logger.debug(`Router closed for channel ${channelId}`);
  }

  async createWebRtcTransport(channelId: string): Promise<WebRtcTransport> {
    const router = await this.getOrCreateRouter(channelId);
    return router.createWebRtcTransport({
      listenInfos: [
        {
          protocol: 'udp',
          ip: this.listenIp,
          announcedAddress: this.announcedIp,
        },
        {
          protocol: 'tcp',
          ip: this.listenIp,
          announcedAddress: this.announcedIp,
        },
      ],
      enableUdp: true,
      enableTcp: true,
      preferUdp: true,
      initialAvailableOutgoingBitrate: 1_000_000,
    });
  }
}
