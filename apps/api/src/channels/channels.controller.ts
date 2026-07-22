import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { MemberRole } from '@prisma/client';
import { RequireRole } from '../workspaces/decorators/require-role.decorator';
import { WorkspaceMemberGuard } from '../workspaces/guards/workspace-member.guard';
import { WorkspaceRoleGuard } from '../workspaces/guards/workspace-role.guard';
import { ChannelsService } from './channels.service';
import { CreateCategoryDto, UpdateCategoryDto } from './dto/category.dto';
import { CreateChannelDto } from './dto/create-channel.dto';
import { ReorderDto } from './dto/reorder.dto';
import { UpdateChannelDto } from './dto/update-channel.dto';

@ApiTags('Channels')
@ApiBearerAuth()
@Controller('workspaces/:workspaceId')
@UseGuards(WorkspaceMemberGuard, WorkspaceRoleGuard)
@RequireRole(MemberRole.ADMIN)
export class ChannelsController {
  constructor(private readonly channelsService: ChannelsService) {}

  // ── Categories ───────────────────────────────────────────────────────────────

  @Post('categories')
  @ApiOperation({ summary: 'Create channel category (admin+)' })
  createCategory(@Param('workspaceId') workspaceId: string, @Body() dto: CreateCategoryDto) {
    return this.channelsService.createCategory(workspaceId, dto);
  }

  @Patch('categories/reorder')
  @ApiOperation({ summary: 'Reorder categories (admin+)' })
  reorderCategories(@Param('workspaceId') workspaceId: string, @Body() dto: ReorderDto) {
    return this.channelsService.reorderCategories(workspaceId, dto);
  }

  @Patch('categories/:categoryId')
  @ApiOperation({ summary: 'Rename category (admin+)' })
  updateCategory(
    @Param('workspaceId') workspaceId: string,
    @Param('categoryId') categoryId: string,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.channelsService.updateCategory(workspaceId, categoryId, dto);
  }

  @Delete('categories/:categoryId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete category — its channels become uncategorized (admin+)' })
  deleteCategory(
    @Param('workspaceId') workspaceId: string,
    @Param('categoryId') categoryId: string,
  ) {
    return this.channelsService.deleteCategory(workspaceId, categoryId);
  }

  // ── Channels ─────────────────────────────────────────────────────────────────

  @Post('channels')
  @ApiOperation({ summary: 'Create channel (admin+)' })
  createChannel(@Param('workspaceId') workspaceId: string, @Body() dto: CreateChannelDto) {
    return this.channelsService.createChannel(workspaceId, dto);
  }

  @Patch('channels/reorder')
  @ApiOperation({ summary: 'Reorder channels (admin+)' })
  reorderChannels(@Param('workspaceId') workspaceId: string, @Body() dto: ReorderDto) {
    return this.channelsService.reorderChannels(workspaceId, dto);
  }

  @Patch('channels/:channelId')
  @ApiOperation({ summary: 'Update channel name/topic/category (admin+)' })
  updateChannel(
    @Param('workspaceId') workspaceId: string,
    @Param('channelId') channelId: string,
    @Body() dto: UpdateChannelDto,
  ) {
    return this.channelsService.updateChannel(workspaceId, channelId, dto);
  }

  @Delete('channels/:channelId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete channel (admin+)' })
  deleteChannel(
    @Param('workspaceId') workspaceId: string,
    @Param('channelId') channelId: string,
  ) {
    return this.channelsService.deleteChannel(workspaceId, channelId);
  }
}
