import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { MemberRole, ModerationActionType, Prisma, ReportStatus } from '@prisma/client';
import { ALL_PERMISSIONS, IPermissionSummary } from '@livechat/shared';
import { PrismaService } from '../prisma/prisma.service';
import { PermissionsService } from '../permissions/permissions.service';
import { NotificationsService } from '../notifications/notifications.service';

const PUBLIC_USER_SELECT = {
  id: true,
  username: true,
  displayName: true,
  avatarUrl: true,
  bio: true,
  status: true,
  createdAt: true,
} as const;

@Injectable()
export class ModerationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
    private readonly notifications: NotificationsService,
  ) {}

  // ── My permissions ──────────────────────────────────────────────────────────

  async myPermissions(workspaceId: string, userId: string): Promise<IPermissionSummary> {
    const bits = await this.permissions.computePermissions(workspaceId, userId);
    return { permissions: bits.toString(), names: this.permissions.namesFor(bits) };
  }

  // ── Custom roles ────────────────────────────────────────────────────────────

  listRoles(workspaceId: string) {
    return this.prisma.workspaceRole.findMany({
      where: { workspaceId },
      orderBy: { position: 'asc' },
    });
  }

  async createRole(
    workspaceId: string,
    userId: string,
    input: { name: string; color?: string; permissions: string },
  ) {
    await this.permissions.assert(workspaceId, userId, 'MANAGE_ROLES');
    this.assertPermissionMask(input.permissions);

    const max = await this.prisma.workspaceRole.aggregate({
      where: { workspaceId },
      _max: { position: true },
    });
    const role = await this.prisma.workspaceRole.create({
      data: {
        workspaceId,
        name: input.name,
        color: input.color,
        permissions: input.permissions,
        position: (max._max.position ?? -1) + 1,
      },
    });
    await this.audit(workspaceId, userId, 'role.create', 'role', role.id, { name: input.name });
    return role;
  }

  async updateRole(
    workspaceId: string,
    userId: string,
    roleId: string,
    input: { name?: string; color?: string; permissions?: string },
  ) {
    await this.permissions.assert(workspaceId, userId, 'MANAGE_ROLES');
    if (input.permissions) this.assertPermissionMask(input.permissions);

    const role = await this.prisma.workspaceRole.findFirst({ where: { id: roleId, workspaceId } });
    if (!role) throw new NotFoundException('Role not found');

    const updated = await this.prisma.workspaceRole.update({
      where: { id: roleId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
        ...(input.permissions !== undefined ? { permissions: input.permissions } : {}),
      },
    });
    await this.audit(workspaceId, userId, 'role.update', 'role', roleId, {});
    return updated;
  }

  async deleteRole(workspaceId: string, userId: string, roleId: string) {
    await this.permissions.assert(workspaceId, userId, 'MANAGE_ROLES');
    const role = await this.prisma.workspaceRole.findFirst({ where: { id: roleId, workspaceId } });
    if (!role) throw new NotFoundException('Role not found');
    await this.prisma.workspaceRole.delete({ where: { id: roleId } });
    await this.audit(workspaceId, userId, 'role.delete', 'role', roleId, { name: role.name });
    return { deleted: true };
  }

  async assignRole(workspaceId: string, actorId: string, targetUserId: string, roleId: string) {
    await this.permissions.assert(workspaceId, actorId, 'MANAGE_ROLES');
    const member = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
    });
    if (!member) throw new NotFoundException('Member not found');
    const role = await this.prisma.workspaceRole.findFirst({ where: { id: roleId, workspaceId } });
    if (!role) throw new NotFoundException('Role not found');

    await this.prisma.workspaceMemberRole.upsert({
      where: { memberId_roleId: { memberId: member.id, roleId } },
      create: { memberId: member.id, roleId, userId: targetUserId },
      update: {},
    });
    await this.audit(workspaceId, actorId, 'role.assign', 'member', targetUserId, { roleId });
    return { assigned: true };
  }

  async unassignRole(workspaceId: string, actorId: string, targetUserId: string, roleId: string) {
    await this.permissions.assert(workspaceId, actorId, 'MANAGE_ROLES');
    const member = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
    });
    if (!member) throw new NotFoundException('Member not found');
    await this.prisma.workspaceMemberRole.deleteMany({ where: { memberId: member.id, roleId } });
    await this.audit(workspaceId, actorId, 'role.unassign', 'member', targetUserId, { roleId });
    return { unassigned: true };
  }

  // ── Word filters ──────────────────────────────────────────────────────────

  async listWordFilters(workspaceId: string, userId: string) {
    await this.permissions.assert(workspaceId, userId, 'MANAGE_WORD_FILTER');
    return this.prisma.wordFilter.findMany({ where: { workspaceId }, orderBy: { createdAt: 'desc' } });
  }

  async createWordFilter(
    workspaceId: string,
    userId: string,
    input: { pattern: string; isRegex?: boolean; action?: 'FLAG' | 'BLOCK' },
  ) {
    await this.permissions.assert(workspaceId, userId, 'MANAGE_WORD_FILTER');
    if (input.isRegex) {
      try {
        new RegExp(input.pattern);
      } catch {
        throw new BadRequestException('Invalid regular expression');
      }
    }
    const filter = await this.prisma.wordFilter.create({
      data: {
        workspaceId,
        pattern: input.pattern,
        isRegex: input.isRegex ?? false,
        action: input.action ?? 'BLOCK',
      },
    });
    await this.audit(workspaceId, userId, 'wordfilter.create', 'workspace', workspaceId, {
      pattern: input.pattern,
    });
    return filter;
  }

  async deleteWordFilter(workspaceId: string, userId: string, filterId: string) {
    await this.permissions.assert(workspaceId, userId, 'MANAGE_WORD_FILTER');
    await this.prisma.wordFilter.deleteMany({ where: { id: filterId, workspaceId } });
    return { deleted: true };
  }

  // ── Reports ─────────────────────────────────────────────────────────────────

  async createReport(
    workspaceId: string,
    reporterId: string,
    input: { messageId?: string; reportedUserId?: string; reason: string },
  ) {
    await this.assertMembership(workspaceId, reporterId);
    let snapshot: string | null = null;
    let reportedUserId = input.reportedUserId ?? null;
    if (input.messageId) {
      const msg = await this.prisma.message.findUnique({ where: { id: input.messageId } });
      if (msg) {
        snapshot = msg.content;
        reportedUserId = reportedUserId ?? msg.authorId;
      }
    }
    const report = await this.prisma.report.create({
      data: {
        workspaceId,
        reporterId,
        messageId: input.messageId,
        reportedUserId,
        reason: input.reason,
        contentSnapshot: snapshot,
      },
    });

    // Notify moderators
    void this.notifyModerators(workspaceId, reporterId);
    return report;
  }

  async listReports(workspaceId: string, userId: string, status?: ReportStatus) {
    await this.permissions.assert(workspaceId, userId, 'RESOLVE_REPORTS');
    const reports = await this.prisma.report.findMany({
      where: { workspaceId, ...(status ? { status } : {}) },
      include: {
        reporter: { select: PUBLIC_USER_SELECT },
        resolvedBy: { select: PUBLIC_USER_SELECT },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    const reportedIds = [...new Set(reports.map((r) => r.reportedUserId).filter(Boolean) as string[])];
    const reported = reportedIds.length
      ? await this.prisma.user.findMany({ where: { id: { in: reportedIds } }, select: PUBLIC_USER_SELECT })
      : [];
    const map = new Map(reported.map((u) => [u.id, u]));

    return reports.map((r) => ({
      ...r,
      reportedUser: r.reportedUserId ? map.get(r.reportedUserId) ?? null : null,
    }));
  }

  async resolveReport(
    workspaceId: string,
    userId: string,
    reportId: string,
    input: { status: 'RESOLVED' | 'DISMISSED'; note?: string },
  ) {
    await this.permissions.assert(workspaceId, userId, 'RESOLVE_REPORTS');
    const report = await this.prisma.report.findFirst({ where: { id: reportId, workspaceId } });
    if (!report) throw new NotFoundException('Report not found');

    const updated = await this.prisma.report.update({
      where: { id: reportId },
      data: {
        status: input.status as ReportStatus,
        resolvedById: userId,
        resolutionNote: input.note,
        resolvedAt: new Date(),
      },
    });
    await this.audit(workspaceId, userId, 'report.resolve', 'report', reportId, {
      status: input.status,
    });
    return updated;
  }

  // ── Moderation actions ──────────────────────────────────────────────────────

  async timeout(
    workspaceId: string,
    actorId: string,
    targetUserId: string,
    minutes: number,
    reason?: string,
  ) {
    await this.permissions.assert(workspaceId, actorId, 'TIMEOUT_MEMBERS');
    await this.assertCanActOn(workspaceId, actorId, targetUserId);
    const expiresAt = new Date(Date.now() + minutes * 60_000);
    const action = await this.prisma.moderationAction.create({
      data: {
        workspaceId,
        targetId: targetUserId,
        issuerId: actorId,
        type: ModerationActionType.TIMEOUT,
        reason,
        expiresAt,
      },
    });
    await this.audit(workspaceId, actorId, 'member.timeout', 'member', targetUserId, { minutes });
    void this.notifyTarget(workspaceId, targetUserId, `You were timed out for ${minutes} minutes.`);
    return action;
  }

  async ban(workspaceId: string, actorId: string, targetUserId: string, reason?: string) {
    await this.permissions.assert(workspaceId, actorId, 'BAN_MEMBERS');
    await this.assertCanActOn(workspaceId, actorId, targetUserId);

    await this.prisma.$transaction([
      this.prisma.moderationAction.create({
        data: {
          workspaceId,
          targetId: targetUserId,
          issuerId: actorId,
          type: ModerationActionType.BAN,
          reason,
        },
      }),
      // Ban = removal from the workspace
      this.prisma.workspaceMember.deleteMany({
        where: { workspaceId, userId: targetUserId },
      }),
    ]);
    await this.audit(workspaceId, actorId, 'member.ban', 'member', targetUserId, { reason });
    return { banned: true };
  }

  async unban(workspaceId: string, actorId: string, targetUserId: string) {
    await this.permissions.assert(workspaceId, actorId, 'BAN_MEMBERS');
    await this.prisma.moderationAction.create({
      data: {
        workspaceId,
        targetId: targetUserId,
        issuerId: actorId,
        type: ModerationActionType.UNBAN,
      },
    });
    await this.audit(workspaceId, actorId, 'member.unban', 'member', targetUserId, {});
    return { unbanned: true };
  }

  /** Active-timeout check consulted by the message send path. */
  async isTimedOut(workspaceId: string, userId: string): Promise<boolean> {
    const latest = await this.prisma.moderationAction.findFirst({
      where: {
        workspaceId,
        targetId: userId,
        type: ModerationActionType.TIMEOUT,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });
    return !!latest;
  }

  async isBanned(workspaceId: string, userId: string): Promise<boolean> {
    const actions = await this.prisma.moderationAction.findMany({
      where: { workspaceId, targetId: userId, type: { in: ['BAN', 'UNBAN'] } },
      orderBy: { createdAt: 'desc' },
      take: 1,
    });
    return actions[0]?.type === 'BAN';
  }

  // ── Audit log ─────────────────────────────────────────────────────────────

  async audit(
    workspaceId: string,
    actorId: string,
    action: string,
    targetType?: string,
    targetId?: string,
    metadata?: Record<string, unknown>,
  ) {
    await this.prisma.auditLog.create({
      data: {
        workspaceId,
        actorId,
        action,
        targetType,
        targetId,
        metadata: (metadata ?? undefined) as Prisma.InputJsonValue | undefined,
      },
    });
  }

  async listAuditLog(workspaceId: string, userId: string, cursor?: string) {
    await this.permissions.assert(workspaceId, userId, 'VIEW_AUDIT_LOG');
    const rows = await this.prisma.auditLog.findMany({
      where: { workspaceId },
      include: { actor: { select: PUBLIC_USER_SELECT } },
      orderBy: { createdAt: 'desc' },
      take: 51,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    });
    const hasMore = rows.length > 50;
    const page = hasMore ? rows.slice(0, 50) : rows;
    return { data: page, cursor: hasMore ? page[page.length - 1].id : null, hasMore };
  }

  // ── Helpers ─────────────────────────────────────────────────────────────────

  private assertPermissionMask(mask: string) {
    let bits: bigint;
    try {
      bits = BigInt(mask);
    } catch {
      throw new BadRequestException('Invalid permission mask');
    }
    if (bits < 0n || (bits & ~ALL_PERMISSIONS) !== 0n) {
      throw new BadRequestException('Permission mask contains unknown bits');
    }
  }

  private async assertMembership(workspaceId: string, userId: string) {
    const member = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
    });
    if (!member) throw new ForbiddenException('Not a member of this workspace');
    return member;
  }

  /** Prevent acting on someone at an equal-or-higher base role. */
  private async assertCanActOn(workspaceId: string, actorId: string, targetId: string) {
    if (actorId === targetId) throw new BadRequestException('You cannot moderate yourself');
    const [actor, target] = await Promise.all([
      this.prisma.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId: actorId } },
      }),
      this.prisma.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId: targetId } },
      }),
    ]);
    if (!target) throw new NotFoundException('Target is not a member');
    if (target.role === MemberRole.OWNER) throw new ForbiddenException('Cannot moderate the owner');
    if (actor && this.permissions.roleWeight(actor.role) <= this.permissions.roleWeight(target.role)) {
      throw new ForbiddenException('You cannot moderate a member of equal or higher rank');
    }
  }

  private async notifyModerators(workspaceId: string, reporterId: string) {
    const members = await this.prisma.workspaceMember.findMany({
      where: { workspaceId, role: { in: ['OWNER', 'ADMIN', 'MODERATOR'] } },
      select: { userId: true },
    });
    for (const { userId } of members) {
      if (userId === reporterId) continue;
      void this.notifications.create({
        userId,
        type: 'MODERATION',
        title: 'New report',
        body: 'A message was reported for review.',
        actorId: reporterId,
        data: { workspaceId },
      });
    }
  }

  private notifyTarget(workspaceId: string, targetUserId: string, body: string) {
    return this.notifications.create({
      userId: targetUserId,
      type: 'MODERATION',
      title: 'Moderation action',
      body,
      data: { workspaceId },
    });
  }
}
