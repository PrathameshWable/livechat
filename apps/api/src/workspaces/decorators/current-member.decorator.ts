import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { WorkspaceMember } from '@prisma/client';

/**
 * Injects the WorkspaceMember record attached by WorkspaceMemberGuard.
 */
export const CurrentMember = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): WorkspaceMember => {
    const request = ctx.switchToHttp().getRequest();
    return request.workspaceMember;
  },
);
