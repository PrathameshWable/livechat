import { SetMetadata } from '@nestjs/common';
import { MemberRole } from '@prisma/client';

export const REQUIRE_ROLE_KEY = 'requireRole';

/**
 * Minimum workspace role required to access the route.
 * Must be used together with WorkspaceMemberGuard + WorkspaceRoleGuard.
 */
export const RequireRole = (role: MemberRole) => SetMetadata(REQUIRE_ROLE_KEY, role);
