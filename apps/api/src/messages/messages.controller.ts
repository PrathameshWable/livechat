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
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { User } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { WorkspaceMemberGuard } from '../workspaces/guards/workspace-member.guard';
import {
  EditMessageDto,
  ForwardMessageDto,
  GetMessagesDto,
  MarkReadDto,
  ReactionDto,
  SendMessageDto,
} from './dto/message.dto';
import { MessagesService } from './messages.service';

@ApiTags('Messages')
@ApiBearerAuth()
@Controller()
export class MessagesController {
  constructor(private readonly messagesService: MessagesService) {}

  @Get('channels/:channelId/messages')
  @ApiOperation({ summary: 'Get channel message history (cursor pagination)' })
  getMessages(
    @Param('channelId') channelId: string,
    @CurrentUser() user: User,
    @Query() dto: GetMessagesDto,
  ) {
    return this.messagesService.getMessages(channelId, user.id, dto);
  }

  @Post('channels/:channelId/messages')
  @ApiOperation({ summary: 'Send a message (REST fallback; primary path is WebSocket)' })
  sendMessage(
    @Param('channelId') channelId: string,
    @CurrentUser() user: User,
    @Body() dto: SendMessageDto,
  ) {
    return this.messagesService.create(channelId, user.id, dto.content, {
      nonce: dto.nonce,
      attachmentIds: dto.attachmentIds,
      parentId: dto.parentId,
    });
  }

  @Get('messages/:messageId/thread')
  @ApiOperation({ summary: 'Get a thread (root message + replies)' })
  getThread(@Param('messageId') messageId: string, @CurrentUser() user: User) {
    return this.messagesService.getThread(messageId, user.id);
  }

  @Get('messages/:messageId/context')
  @ApiOperation({ summary: 'Messages around a target message (jump to message)' })
  getContext(@Param('messageId') messageId: string, @CurrentUser() user: User) {
    return this.messagesService.getContext(messageId, user.id);
  }

  @Post('messages/:messageId/reactions')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Add an emoji reaction' })
  addReaction(
    @Param('messageId') messageId: string,
    @CurrentUser() user: User,
    @Body() dto: ReactionDto,
  ) {
    return this.messagesService.addReaction(messageId, user.id, dto.emoji);
  }

  @Delete('messages/:messageId/reactions/:emoji')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove own emoji reaction' })
  removeReaction(
    @Param('messageId') messageId: string,
    @Param('emoji') emoji: string,
    @CurrentUser() user: User,
  ) {
    return this.messagesService.removeReaction(messageId, user.id, decodeURIComponent(emoji));
  }

  @Post('messages/:messageId/pin')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Pin a message (moderator+)' })
  pin(@Param('messageId') messageId: string, @CurrentUser() user: User) {
    return this.messagesService.pin(messageId, user.id);
  }

  @Delete('messages/:messageId/pin')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Unpin a message (moderator+)' })
  unpin(@Param('messageId') messageId: string, @CurrentUser() user: User) {
    return this.messagesService.unpin(messageId, user.id);
  }

  @Get('channels/:channelId/pins')
  @ApiOperation({ summary: 'List pinned messages in a channel' })
  getPins(@Param('channelId') channelId: string, @CurrentUser() user: User) {
    return this.messagesService.getPins(channelId, user.id);
  }

  @Post('messages/:messageId/forward')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Forward a message to another channel' })
  forward(
    @Param('messageId') messageId: string,
    @CurrentUser() user: User,
    @Body() dto: ForwardMessageDto,
  ) {
    return this.messagesService.forward(messageId, user.id, dto.targetChannelId, dto.comment);
  }

  @Patch('channels/:channelId/messages/:messageId')
  @ApiOperation({ summary: 'Edit own message' })
  editMessage(
    @Param('messageId') messageId: string,
    @CurrentUser() user: User,
    @Body() dto: EditMessageDto,
  ) {
    return this.messagesService.edit(messageId, user.id, dto.content);
  }

  @Delete('channels/:channelId/messages/:messageId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a message (author or admin+)' })
  deleteMessage(@Param('messageId') messageId: string, @CurrentUser() user: User) {
    return this.messagesService.delete(messageId, user.id);
  }

  @Post('channels/:channelId/read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark channel as read' })
  markRead(
    @Param('channelId') channelId: string,
    @CurrentUser() user: User,
    @Body() dto: MarkReadDto,
  ) {
    return this.messagesService.markRead(channelId, user.id, dto.messageId);
  }

  @Get('workspaces/:workspaceId/unreads')
  @UseGuards(WorkspaceMemberGuard)
  @ApiOperation({ summary: 'Unread summary for all channels in a workspace' })
  getUnreadSummary(@Param('workspaceId') workspaceId: string, @CurrentUser() user: User) {
    return this.messagesService.getUnreadSummary(workspaceId, user.id);
  }
}
