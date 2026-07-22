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
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { User } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import {
  CreateDmDto,
  CreateGroupDmDto,
  DmMarkReadDto,
  EditDmDto,
  GetDmMessagesDto,
  SendDmDto,
} from './dto/dm.dto';
import { DirectMessagesService } from './direct-messages.service';

@ApiTags('Direct Messages')
@ApiBearerAuth()
@Controller('dm')
export class DirectMessagesController {
  constructor(private readonly dmService: DirectMessagesService) {}

  // ── Conversations ────────────────────────────────────────────────────────────

  @Post('conversations')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Create or find a 1-on-1 DM (may return a pending request)' })
  createDirect(@CurrentUser() user: User, @Body() dto: CreateDmDto) {
    return this.dmService.createOrGetDirect(user.id, dto.userId);
  }

  @Post('conversations/group')
  @ApiOperation({ summary: 'Create a group DM (max 10 participants)' })
  createGroup(@CurrentUser() user: User, @Body() dto: CreateGroupDmDto) {
    return this.dmService.createGroup(user.id, dto.userIds, dto.name);
  }

  @Get('conversations')
  @ApiOperation({ summary: 'List DM conversations' })
  list(@CurrentUser() user: User) {
    return this.dmService.listForUser(user.id);
  }

  @Get('conversations/:conversationId')
  @ApiOperation({ summary: 'Get conversation detail' })
  getDetail(@Param('conversationId') conversationId: string, @CurrentUser() user: User) {
    return this.dmService.getDetail(conversationId, user.id);
  }

  @Delete('conversations/:conversationId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Hide conversation from sidebar' })
  hide(@Param('conversationId') conversationId: string, @CurrentUser() user: User) {
    return this.dmService.hide(conversationId, user.id);
  }

  // ── Messages ─────────────────────────────────────────────────────────────────

  @Get('conversations/:conversationId/messages')
  @ApiOperation({ summary: 'Get DM history (cursor pagination)' })
  getMessages(
    @Param('conversationId') conversationId: string,
    @CurrentUser() user: User,
    @Query() dto: GetDmMessagesDto,
  ) {
    return this.dmService.getMessages(conversationId, user.id, dto);
  }

  @Post('conversations/:conversationId/messages')
  @ApiOperation({ summary: 'Send DM (REST fallback; primary path is WebSocket)' })
  sendMessage(
    @Param('conversationId') conversationId: string,
    @CurrentUser() user: User,
    @Body() dto: SendDmDto,
  ) {
    return this.dmService.sendMessage(conversationId, user.id, dto.content, {
      nonce: dto.nonce,
      attachmentIds: dto.attachmentIds,
    });
  }

  @Patch('conversations/:conversationId/messages/:messageId')
  @ApiOperation({ summary: 'Edit own DM' })
  editMessage(
    @Param('messageId') messageId: string,
    @CurrentUser() user: User,
    @Body() dto: EditDmDto,
  ) {
    return this.dmService.editMessage(messageId, user.id, dto.content);
  }

  @Delete('conversations/:conversationId/messages/:messageId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete own DM' })
  deleteMessage(@Param('messageId') messageId: string, @CurrentUser() user: User) {
    return this.dmService.deleteMessage(messageId, user.id);
  }

  @Post('conversations/:conversationId/read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark conversation as read' })
  markRead(
    @Param('conversationId') conversationId: string,
    @CurrentUser() user: User,
    @Body() dto: DmMarkReadDto,
  ) {
    return this.dmService.markRead(conversationId, user.id, dto.messageId);
  }

  // ── Requests ─────────────────────────────────────────────────────────────────

  @Get('requests')
  @ApiOperation({ summary: 'List pending incoming DM requests' })
  listRequests(@CurrentUser() user: User) {
    return this.dmService.listRequests(user.id);
  }

  @Post('requests/:requestId/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Accept a DM request (creates the conversation)' })
  acceptRequest(@Param('requestId') requestId: string, @CurrentUser() user: User) {
    return this.dmService.acceptRequest(requestId, user.id);
  }

  @Post('requests/:requestId/reject')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reject a DM request' })
  rejectRequest(@Param('requestId') requestId: string, @CurrentUser() user: User) {
    return this.dmService.rejectRequest(requestId, user.id);
  }

  // ── Blocks ───────────────────────────────────────────────────────────────────

  @Get('blocks')
  @ApiOperation({ summary: 'List blocked users' })
  listBlocked(@CurrentUser() user: User) {
    return this.dmService.listBlocked(user.id);
  }

  @Post('blocks/:userId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Block a user' })
  block(@Param('userId') userId: string, @CurrentUser() user: User) {
    return this.dmService.blockUser(user.id, userId);
  }

  @Delete('blocks/:userId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Unblock a user' })
  unblock(@Param('userId') userId: string, @CurrentUser() user: User) {
    return this.dmService.unblockUser(user.id, userId);
  }
}
