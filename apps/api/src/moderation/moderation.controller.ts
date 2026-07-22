import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ReportStatus, User } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { WorkspaceMemberGuard } from '../workspaces/guards/workspace-member.guard';
import { UseGuards } from '@nestjs/common';
import { ModerationService } from './moderation.service';
import {
  AssignRoleDto,
  BanDto,
  CreateReportDto,
  CreateRoleDto,
  CreateWordFilterDto,
  ResolveReportDto,
  TimeoutDto,
  UpdateRoleDto,
} from './dto/moderation.dto';

@ApiTags('Moderation')
@ApiBearerAuth()
@UseGuards(WorkspaceMemberGuard)
@Controller('workspaces/:workspaceId')
export class ModerationController {
  constructor(private readonly mod: ModerationService) {}

  // ── My permissions ──────────────────────────────────────────────────────────

  @Get('my-permissions')
  @ApiOperation({ summary: 'Resolve my effective permissions in this workspace' })
  myPermissions(@Param('workspaceId') workspaceId: string, @CurrentUser() user: User) {
    return this.mod.myPermissions(workspaceId, user.id);
  }

  // ── Roles ─────────────────────────────────────────────────────────────────

  @Get('roles')
  @ApiOperation({ summary: 'List custom roles' })
  listRoles(@Param('workspaceId') workspaceId: string) {
    return this.mod.listRoles(workspaceId);
  }

  @Post('roles')
  @ApiOperation({ summary: 'Create a custom role' })
  createRole(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() user: User,
    @Body() dto: CreateRoleDto,
  ) {
    return this.mod.createRole(workspaceId, user.id, dto);
  }

  @Patch('roles/:roleId')
  @ApiOperation({ summary: 'Update a custom role' })
  updateRole(
    @Param('workspaceId') workspaceId: string,
    @Param('roleId') roleId: string,
    @CurrentUser() user: User,
    @Body() dto: UpdateRoleDto,
  ) {
    return this.mod.updateRole(workspaceId, user.id, roleId, dto);
  }

  @Delete('roles/:roleId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a custom role' })
  deleteRole(
    @Param('workspaceId') workspaceId: string,
    @Param('roleId') roleId: string,
    @CurrentUser() user: User,
  ) {
    return this.mod.deleteRole(workspaceId, user.id, roleId);
  }

  @Post('members/:userId/roles')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Assign a custom role to a member' })
  assignRole(
    @Param('workspaceId') workspaceId: string,
    @Param('userId') targetUserId: string,
    @CurrentUser() user: User,
    @Body() dto: AssignRoleDto,
  ) {
    return this.mod.assignRole(workspaceId, user.id, targetUserId, dto.roleId);
  }

  @Delete('members/:userId/roles/:roleId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove a custom role from a member' })
  unassignRole(
    @Param('workspaceId') workspaceId: string,
    @Param('userId') targetUserId: string,
    @Param('roleId') roleId: string,
    @CurrentUser() user: User,
  ) {
    return this.mod.unassignRole(workspaceId, user.id, targetUserId, roleId);
  }

  // ── Word filters ────────────────────────────────────────────────────────────

  @Get('word-filters')
  @ApiOperation({ summary: 'List word filters' })
  listFilters(@Param('workspaceId') workspaceId: string, @CurrentUser() user: User) {
    return this.mod.listWordFilters(workspaceId, user.id);
  }

  @Post('word-filters')
  @ApiOperation({ summary: 'Create a word filter' })
  createFilter(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() user: User,
    @Body() dto: CreateWordFilterDto,
  ) {
    return this.mod.createWordFilter(workspaceId, user.id, dto);
  }

  @Delete('word-filters/:filterId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a word filter' })
  deleteFilter(
    @Param('workspaceId') workspaceId: string,
    @Param('filterId') filterId: string,
    @CurrentUser() user: User,
  ) {
    return this.mod.deleteWordFilter(workspaceId, user.id, filterId);
  }

  // ── Reports ─────────────────────────────────────────────────────────────────

  @Post('reports')
  @ApiOperation({ summary: 'Report a message or user' })
  createReport(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() user: User,
    @Body() dto: CreateReportDto,
  ) {
    return this.mod.createReport(workspaceId, user.id, dto);
  }

  @Get('reports')
  @ApiOperation({ summary: 'List reports (moderator queue)' })
  listReports(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() user: User,
    @Query('status') status?: ReportStatus,
  ) {
    return this.mod.listReports(workspaceId, user.id, status);
  }

  @Post('reports/:reportId/resolve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Resolve or dismiss a report' })
  resolveReport(
    @Param('workspaceId') workspaceId: string,
    @Param('reportId') reportId: string,
    @CurrentUser() user: User,
    @Body() dto: ResolveReportDto,
  ) {
    return this.mod.resolveReport(workspaceId, user.id, reportId, dto);
  }

  // ── Moderation actions ──────────────────────────────────────────────────────

  @Post('members/:userId/timeout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Timeout a member' })
  timeout(
    @Param('workspaceId') workspaceId: string,
    @Param('userId') targetUserId: string,
    @CurrentUser() user: User,
    @Body() dto: TimeoutDto,
  ) {
    return this.mod.timeout(workspaceId, user.id, targetUserId, dto.minutes, dto.reason);
  }

  @Post('members/:userId/ban')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Ban a member' })
  ban(
    @Param('workspaceId') workspaceId: string,
    @Param('userId') targetUserId: string,
    @CurrentUser() user: User,
    @Body() dto: BanDto,
  ) {
    return this.mod.ban(workspaceId, user.id, targetUserId, dto.reason);
  }

  @Post('members/:userId/unban')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Unban a member' })
  unban(
    @Param('workspaceId') workspaceId: string,
    @Param('userId') targetUserId: string,
    @CurrentUser() user: User,
  ) {
    return this.mod.unban(workspaceId, user.id, targetUserId);
  }

  // ── Audit log ─────────────────────────────────────────────────────────────

  @Get('audit-log')
  @ApiOperation({ summary: 'Workspace audit log' })
  auditLog(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() user: User,
    @Query('cursor') cursor?: string,
  ) {
    return this.mod.listAuditLog(workspaceId, user.id, cursor);
  }
}
