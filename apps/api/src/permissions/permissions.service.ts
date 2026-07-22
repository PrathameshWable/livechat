import { ForbiddenException, Injectable } from '@nestjs/common';
import { MemberRole } from '@prisma/client';
import { ALL_PERMISSIONS, PERMISSIONS, PermissionName } from '@livechat/shared';
import { PrismaService } from '../prisma/prisma.service';

const ROLE_WEIGHT: Record<MemberRole, number> = {
  OWNER: 4,
  ADMIN: 3,
  MODERATOR: 2,
  MEMBER: 1,
};

// Base permissions implied by the built-in MemberRole hierarchy. Custom roles
// grant additional bits on top of these.
const BASE_ROLE_PERMISSIONS: Record<MemberRole, bigint> = {
  MEMBER: PERMISSIONS.VIEW_CHANNELS | PERMISSIONS.SEND_MESSAGES,
  MODERATOR:
    PERMISSIONS.VIEW_CHANNELS |
    PERMISSIONS.SEND_MESSAGES |
    PERMISSIONS.MANAGE_MESSAGES |
    PERMISSIONS.TIMEOUT_MEMBERS |
    PERMISSIONS.KICK_MEMBERS |
    PERMISSIONS.RESOLVE_REPORTS |
    PERMISSIONS.MANAGE_WORD_FILTER |
    PERMISSIONS.VIEW_AUDIT_LOG,
  ADMIN: ALL_PERMISSIONS & ~PERMISSIONS.MANAGE_WORKSPACE,
  OWNER: ALL_PERMISSIONS,
};

@Injectable()
export class PermissionsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Compute a member's effective permission bitmask (base role + custom roles). */
  async computePermissions(workspaceId: string, userId: string): Promise<bigint> {
    const member = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
      include: { customRoles: { include: { role: true } } },
    });
    if (!member) return 0n;

    let bits = BASE_ROLE_PERMISSIONS[member.role];
    for (const assignment of member.customRoles) {
      bits |= BigInt(assignment.role.permissions);
    }
    return bits;
  }

  async has(workspaceId: string, userId: string, permission: PermissionName): Promise<boolean> {
    const bits = await this.computePermissions(workspaceId, userId);
    return (bits & PERMISSIONS[permission]) !== 0n;
  }

  async assert(workspaceId: string, userId: string, permission: PermissionName): Promise<void> {
    if (!(await this.has(workspaceId, userId, permission))) {
      throw new ForbiddenException(`Missing permission: ${permission}`);
    }
  }

  /** Resolve the bitmask into the list of permission names it grants. */
  namesFor(bits: bigint): PermissionName[] {
    return (Object.keys(PERMISSIONS) as PermissionName[]).filter(
      (name) => (bits & PERMISSIONS[name]) !== 0n,
    );
  }

  roleWeight(role: MemberRole): number {
    return ROLE_WEIGHT[role];
  }
}
