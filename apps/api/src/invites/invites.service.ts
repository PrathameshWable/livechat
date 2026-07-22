import {
  ConflictException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { WS_EVENTS } from '@livechat/shared';
import { PrismaService } from '../prisma/prisma.service';
import { WsEmitterService } from '../gateway/ws-emitter.service';
import { CreateInviteDto } from './dto/create-invite.dto';

const INVITE_CODE_LENGTH = 8;
const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';

@Injectable()
export class InvitesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly wsEmitter: WsEmitterService,
  ) {}

  async create(workspaceId: string, createdById: string, dto: CreateInviteDto) {
    const expiresAt = dto.expiresInDays
      ? new Date(Date.now() + dto.expiresInDays * 24 * 60 * 60 * 1000)
      : null;

    return this.prisma.workspaceInvite.create({
      data: {
        workspaceId,
        createdById,
        code: this.generateCode(),
        maxUses: dto.maxUses ?? null,
        expiresAt,
      },
    });
  }

  async listForWorkspace(workspaceId: string) {
    return this.prisma.workspaceInvite.findMany({
      where: { workspaceId },
      orderBy: { createdAt: 'desc' },
      include: {
        createdBy: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
      },
    });
  }

  async delete(workspaceId: string, inviteId: string) {
    const invite = await this.prisma.workspaceInvite.findUnique({ where: { id: inviteId } });
    if (!invite || invite.workspaceId !== workspaceId) {
      throw new NotFoundException('Invite not found');
    }
    await this.prisma.workspaceInvite.delete({ where: { id: inviteId } });
    return { deleted: true };
  }

  /** Public preview of the workspace behind an invite code. */
  async preview(code: string) {
    const invite = await this.getValidInvite(code);

    const memberCount = await this.prisma.workspaceMember.count({
      where: { workspaceId: invite.workspaceId },
    });

    return {
      code: invite.code,
      workspace: {
        id: invite.workspace.id,
        name: invite.workspace.name,
        slug: invite.workspace.slug,
        description: invite.workspace.description,
        iconUrl: invite.workspace.iconUrl,
        memberCount,
      },
    };
  }

  async join(code: string, userId: string) {
    const invite = await this.getValidInvite(code);

    const existing = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: invite.workspaceId, userId } },
    });
    if (existing) {
      throw new ConflictException('You are already a member of this workspace');
    }

    const [member] = await this.prisma.$transaction([
      this.prisma.workspaceMember.create({
        data: { workspaceId: invite.workspaceId, userId },
        include: {
          user: {
            select: {
              id: true,
              username: true,
              displayName: true,
              avatarUrl: true,
              bio: true,
              status: true,
              createdAt: true,
            },
          },
        },
      }),
      this.prisma.workspaceInvite.update({
        where: { id: invite.id },
        data: { useCount: { increment: 1 } },
      }),
    ]);

    this.wsEmitter.toWorkspace(invite.workspaceId, WS_EVENTS.MEMBER_JOINED, {
      workspaceId: invite.workspaceId,
      member,
    });

    return { workspaceId: invite.workspaceId, member };
  }

  // ── Helpers ──────────────────────────────────────────────────────────────────

  private async getValidInvite(code: string) {
    const invite = await this.prisma.workspaceInvite.findUnique({
      where: { code },
      include: { workspace: true },
    });

    if (!invite) throw new NotFoundException('Invite not found');
    if (invite.expiresAt && invite.expiresAt < new Date()) {
      throw new GoneException('This invite has expired');
    }
    if (invite.maxUses !== null && invite.useCount >= invite.maxUses) {
      throw new GoneException('This invite has reached its maximum uses');
    }

    return invite;
  }

  private generateCode(): string {
    const bytes = randomBytes(INVITE_CODE_LENGTH);
    let code = '';
    for (let i = 0; i < INVITE_CODE_LENGTH; i++) {
      code += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
    }
    return code;
  }
}
