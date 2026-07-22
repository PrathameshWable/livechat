import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { MemberRole } from '@prisma/client';
import { REQUIRE_ROLE_KEY } from '../decorators/require-role.decorator';

const ROLE_WEIGHT: Record<MemberRole, number> = {
  OWNER: 4,
  ADMIN: 3,
  MODERATOR: 2,
  MEMBER: 1,
};

/**
 * Enforces the minimum role set via @RequireRole().
 * Must run AFTER WorkspaceMemberGuard (relies on request.workspaceMember).
 */
@Injectable()
export class WorkspaceRoleGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<MemberRole | undefined>(REQUIRE_ROLE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!required) return true;

    const request = context.switchToHttp().getRequest();
    const member = request.workspaceMember;

    if (!member || ROLE_WEIGHT[member.role as MemberRole] < ROLE_WEIGHT[required]) {
      throw new ForbiddenException('Insufficient workspace permissions');
    }

    return true;
  }
}
