import { Injectable } from '@nestjs/common';
import { IVoiceParticipant } from '@livechat/shared';
import type { Consumer, Producer, WebRtcTransport } from 'mediasoup/node/lib/types';

export interface VoicePeer {
  userId: string;
  socketId: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  muted: boolean;
  deafened: boolean;
  cameraOn: boolean;
  screenSharing: boolean;
  speaking: boolean;
  transports: Map<string, WebRtcTransport>;
  producers: Map<string, { producer: Producer; source: string }>;
  consumers: Map<string, Consumer>;
}

/**
 * In-memory voice room state: channelId → userId → peer.
 * Single-instance only (matches the single mediasoup worker); multi-node
 * would need sticky routing of a channel to one instance.
 */
@Injectable()
export class VoiceStateService {
  private readonly rooms = new Map<string, Map<string, VoicePeer>>();
  /** socketId → channelId for O(1) disconnect cleanup */
  private readonly socketChannel = new Map<string, string>();

  addPeer(channelId: string, peer: VoicePeer) {
    let room = this.rooms.get(channelId);
    if (!room) {
      room = new Map();
      this.rooms.set(channelId, room);
    }
    room.set(peer.userId, peer);
    this.socketChannel.set(peer.socketId, channelId);
  }

  getPeer(channelId: string, userId: string): VoicePeer | undefined {
    return this.rooms.get(channelId)?.get(userId);
  }

  getPeers(channelId: string): VoicePeer[] {
    return [...(this.rooms.get(channelId)?.values() ?? [])];
  }

  getChannelBySocket(socketId: string): string | undefined {
    return this.socketChannel.get(socketId);
  }

  /** Remove a peer and tear down all their mediasoup objects. Returns true if the room is now empty. */
  removePeer(channelId: string, userId: string): boolean {
    const room = this.rooms.get(channelId);
    const peer = room?.get(userId);
    if (!room || !peer) return false;

    for (const consumer of peer.consumers.values()) consumer.close();
    for (const { producer } of peer.producers.values()) producer.close();
    for (const transport of peer.transports.values()) transport.close();

    room.delete(userId);
    this.socketChannel.delete(peer.socketId);

    if (room.size === 0) {
      this.rooms.delete(channelId);
      return true;
    }
    return false;
  }

  participantCount(channelId: string): number {
    return this.rooms.get(channelId)?.size ?? 0;
  }

  serializeParticipants(channelId: string): IVoiceParticipant[] {
    return this.getPeers(channelId).map((p) => ({
      userId: p.userId,
      username: p.username,
      displayName: p.displayName,
      avatarUrl: p.avatarUrl,
      muted: p.muted,
      deafened: p.deafened,
      cameraOn: p.cameraOn,
      screenSharing: p.screenSharing,
      speaking: p.speaking,
    }));
  }

  /** All rooms with at least one participant (used for initial sidebar hydration). */
  activeChannelIds(): string[] {
    return [...this.rooms.keys()];
  }
}
