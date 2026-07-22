import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { MemberRole, User } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { RequireRole } from '../workspaces/decorators/require-role.decorator';
import { WorkspaceMemberGuard } from '../workspaces/guards/workspace-member.guard';
import { WorkspaceRoleGuard } from '../workspaces/guards/workspace-role.guard';
import { CreateInviteDto } from './dto/create-invite.dto';
import { InvitesService } from './invites.service';

@ApiTags('Invites')
@Controller()
export class InvitesController {
  constructor(private readonly invitesService: InvitesService) {}

  @Post('workspaces/:workspaceId/invites')
  @ApiBearerAuth()
  @UseGuards(WorkspaceMemberGuard, WorkspaceRoleGuard)
  @RequireRole(MemberRole.ADMIN)
  @ApiOperation({ summary: 'Create an invite link (admin+)' })
  create(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() user: User,
    @Body() dto: CreateInviteDto,
  ) {
    return this.invitesService.create(workspaceId, user.id, dto);
  }

  @Get('workspaces/:workspaceId/invites')
  @ApiBearerAuth()
  @UseGuards(WorkspaceMemberGuard, WorkspaceRoleGuard)
  @RequireRole(MemberRole.ADMIN)
  @ApiOperation({ summary: 'List workspace invites (admin+)' })
  list(@Param('workspaceId') workspaceId: string) {
    return this.invitesService.listForWorkspace(workspaceId);
  }

  @Delete('workspaces/:workspaceId/invites/:inviteId')
  @ApiBearerAuth()
  @UseGuards(WorkspaceMemberGuard, WorkspaceRoleGuard)
  @RequireRole(MemberRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke an invite (admin+)' })
  delete(@Param('workspaceId') workspaceId: string, @Param('inviteId') inviteId: string) {
    return this.invitesService.delete(workspaceId, inviteId);
  }

  @Public()
  @Get('invites/:code')
  @ApiOperation({ summary: 'Preview the workspace behind an invite code' })
  preview(@Param('code') code: string) {
    return this.invitesService.preview(code);
  }

  @Post('invites/:code/join')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Join a workspace using an invite code' })
  join(@Param('code') code: string, @CurrentUser() user: User) {
    return this.invitesService.join(code, user.id);
  }
}
