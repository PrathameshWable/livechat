import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { MemberRole, User, WorkspaceMember } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CurrentMember } from './decorators/current-member.decorator';
import { RequireRole } from './decorators/require-role.decorator';
import { WorkspaceMemberGuard } from './guards/workspace-member.guard';
import { WorkspaceRoleGuard } from './guards/workspace-role.guard';
import { CreateWorkspaceDto } from './dto/create-workspace.dto';
import { UpdateWorkspaceDto } from './dto/update-workspace.dto';
import { UpdateMemberRoleDto } from './dto/update-member-role.dto';
import { WorkspacesService } from './workspaces.service';

@ApiTags('Workspaces')
@ApiBearerAuth()
@Controller('workspaces')
export class WorkspacesController {
  constructor(private readonly workspacesService: WorkspacesService) {}

  @Post()
  @ApiOperation({ summary: 'Create a workspace (caller becomes owner)' })
  create(@CurrentUser() user: User, @Body() dto: CreateWorkspaceDto) {
    return this.workspacesService.create(user.id, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List workspaces the current user belongs to' })
  list(@CurrentUser() user: User) {
    return this.workspacesService.listForUser(user.id);
  }

  @Get(':workspaceId')
  @UseGuards(WorkspaceMemberGuard)
  @ApiOperation({ summary: 'Get workspace detail with channels and categories' })
  getDetail(@Param('workspaceId') workspaceId: string, @CurrentUser() user: User) {
    return this.workspacesService.getDetail(workspaceId, user.id);
  }

  @Patch(':workspaceId')
  @UseGuards(WorkspaceMemberGuard, WorkspaceRoleGuard)
  @RequireRole(MemberRole.ADMIN)
  @ApiOperation({ summary: 'Update workspace name/description (admin+)' })
  update(@Param('workspaceId') workspaceId: string, @Body() dto: UpdateWorkspaceDto) {
    return this.workspacesService.update(workspaceId, dto);
  }

  @Delete(':workspaceId')
  @UseGuards(WorkspaceMemberGuard, WorkspaceRoleGuard)
  @RequireRole(MemberRole.OWNER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete workspace (owner only)' })
  delete(@Param('workspaceId') workspaceId: string) {
    return this.workspacesService.delete(workspaceId);
  }

  @Get(':workspaceId/members')
  @UseGuards(WorkspaceMemberGuard)
  @ApiOperation({ summary: 'List workspace members' })
  listMembers(@Param('workspaceId') workspaceId: string) {
    return this.workspacesService.listMembers(workspaceId);
  }

  @Patch(':workspaceId/members/:userId/role')
  @UseGuards(WorkspaceMemberGuard, WorkspaceRoleGuard)
  @RequireRole(MemberRole.ADMIN)
  @ApiOperation({ summary: 'Change a member role (admin+)' })
  updateMemberRole(
    @Param('workspaceId') workspaceId: string,
    @Param('userId') userId: string,
    @CurrentMember() member: WorkspaceMember,
    @Body() dto: UpdateMemberRoleDto,
  ) {
    return this.workspacesService.updateMemberRole(workspaceId, member.role, userId, dto.role);
  }

  @Delete(':workspaceId/members/:userId')
  @UseGuards(WorkspaceMemberGuard, WorkspaceRoleGuard)
  @RequireRole(MemberRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Kick a member (admin+)' })
  kickMember(
    @Param('workspaceId') workspaceId: string,
    @Param('userId') userId: string,
    @CurrentMember() member: WorkspaceMember,
  ) {
    return this.workspacesService.kickMember(workspaceId, member.role, userId);
  }

  @Post(':workspaceId/leave')
  @UseGuards(WorkspaceMemberGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Leave the workspace' })
  leave(@Param('workspaceId') workspaceId: string, @CurrentUser() user: User) {
    return this.workspacesService.leave(workspaceId, user.id);
  }
}
