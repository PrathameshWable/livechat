import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { MemberRole } from '@prisma/client';
import { randomBytes } from 'crypto';
import { WS_EVENTS } from '@livechat/shared';
import { PrismaService } from '../prisma/prisma.service';
import { WsEmitterService } from '../gateway/ws-emitter.service';
import { CreateWorkspaceDto } from './dto/create-workspace.dto';
import { UpdateWorkspaceDto } from './dto/update-workspace.dto';

const PUBLIC_USER_SELECT = {
  id: true,
  username: true,
  displayName: true,
  avatarUrl: true,
  bio: true,
  status: true,
  createdAt: true,
} as const;

const ROLE_WEIGHT: Record<MemberRole, number> = {
  OWNER: 4,
  ADMIN: 3,
  MODERATOR: 2,
  MEMBER: 1,
};

@Injectable()
export class WorkspacesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly wsEmitter: WsEmitterService,
  ) {}

  // ── Workspace CRUD ───────────────────────────────────────────────────────────

  async create(userId: string, dto: CreateWorkspaceDto) {
    const slug = await this.generateUniqueSlug(dto.name);

    return this.prisma.$transaction(async (tx) => {
      const workspace = await tx.workspace.create({
        data: {
          name: dto.name,
          description: dto.description,
          slug,
          ownerId: userId,
          members: {
            create: { userId, role: MemberRole.OWNER },
          },
        },
      });

      // Every workspace starts with a #general channel
      await tx.channel.create({
        data: { workspaceId: workspace.id, name: 'general', position: 0 },
      });

      return workspace;
    });
  }

  async listForUser(userId: string) {
    const memberships = await this.prisma.workspaceMember.findMany({
      where: { userId },
      include: {
        workspace: {
          include: { _count: { select: { members: true } } },
        },
      },
      orderBy: { joinedAt: 'asc' },
    });

    return memberships.map((m) => ({
      ...m.workspace,
      _count: undefined,
      memberCount: m.workspace._count.members,
      myRole: m.role,
    }));
  }

  async getDetail(workspaceId: string, userId: string) {
    const workspace = await this.prisma.workspace.findUnique({
      where: { id: workspaceId },
      include: {
        categories: { orderBy: { position: 'asc' } },
        channels: { orderBy: { position: 'asc' } },
        _count: { select: { members: true } },
      },
    });

    if (!workspace) throw new NotFoundException('Workspace not found');

    const membership = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
    });

    const { _count, ...rest } = workspace;
    return { ...rest, memberCount: _count.members, myRole: membership?.role };
  }

  async update(workspaceId: string, dto: UpdateWorkspaceDto) {
    return this.prisma.workspace.update({
      where: { id: workspaceId },
      data: { name: dto.name, description: dto.description },
    });
  }

  async delete(workspaceId: string) {
    await this.prisma.workspace.delete({ where: { id: workspaceId } });
    return { deleted: true };
  }

  // ── Members ──────────────────────────────────────────────────────────────────

  async listMembers(workspaceId: string) {
    return this.prisma.workspaceMember.findMany({
      where: { workspaceId },
      include: { user: { select: PUBLIC_USER_SELECT } },
      orderBy: [{ role: 'asc' }, { joinedAt: 'asc' }],
    });
  }

  async updateMemberRole(
    workspaceId: string,
    actorRole: MemberRole,
    targetUserId: string,
    newRole: MemberRole,
  ) {
    const target = await this.getMemberOrThrow(workspaceId, targetUserId);

    if (target.role === MemberRole.OWNER) {
      throw new ForbiddenException('Cannot change the role of the workspace owner');
    }
    if (ROLE_WEIGHT[actorRole] <= ROLE_WEIGHT[target.role]) {
      throw new ForbiddenException('Cannot manage a member with an equal or higher role');
    }

    return this.prisma.workspaceMember.update({
      where: { id: target.id },
      data: { role: newRole },
      include: { user: { select: PUBLIC_USER_SELECT } },
    });
  }

  async kickMember(workspaceId: string, actorRole: MemberRole, targetUserId: string) {
    const target = await this.getMemberOrThrow(workspaceId, targetUserId);

    if (target.role === MemberRole.OWNER) {
      throw new ForbiddenException('Cannot kick the workspace owner');
    }
    if (ROLE_WEIGHT[actorRole] <= ROLE_WEIGHT[target.role]) {
      throw new ForbiddenException('Cannot kick a member with an equal or higher role');
    }

    await this.prisma.workspaceMember.delete({ where: { id: target.id } });

    this.wsEmitter.toWorkspace(workspaceId, WS_EVENTS.MEMBER_LEFT, {
      workspaceId,
      userId: targetUserId,
    });

    return { kicked: true };
  }

  async leave(workspaceId: string, userId: string) {
    const member = await this.getMemberOrThrow(workspaceId, userId);

    if (member.role === MemberRole.OWNER) {
      throw new BadRequestException(
        'The owner cannot leave. Transfer ownership or delete the workspace instead.',
      );
    }

    await this.prisma.workspaceMember.delete({ where: { id: member.id } });

    this.wsEmitter.toWorkspace(workspaceId, WS_EVENTS.MEMBER_LEFT, {
      workspaceId,
      userId,
    });

    return { left: true };
  }

  // ── Helpers ──────────────────────────────────────────────────────────────────

  private async getMemberOrThrow(workspaceId: string, userId: string) {
    const member = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
    });
    if (!member) throw new NotFoundException('Member not found in this workspace');
    return member;
  }

  private async generateUniqueSlug(name: string): Promise<string> {
    const base =
      name
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40) || 'workspace';

    const existing = await this.prisma.workspace.findUnique({ where: { slug: base } });
    if (!existing) return base;

    return `${base}-${randomBytes(3).toString('hex')}`;
  }
}
