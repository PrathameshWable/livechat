import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { User } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { NotificationsService } from './notifications.service';
import { PushService } from './push.service';
import { PushSubscribeDto, SetDndDto, SetPrefDto } from './dto/notifications.dto';

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notificationsService: NotificationsService,
    private readonly pushService: PushService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List notifications (cursor paginated)' })
  list(
    @CurrentUser() user: User,
    @Query('cursor') cursor?: string,
  ) {
    return this.notificationsService.list(user.id, 30, cursor);
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Unread notification count' })
  async unreadCount(@CurrentUser() user: User) {
    return { count: await this.notificationsService.unreadCount(user.id) };
  }

  @Patch(':id/read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark a notification read' })
  markRead(@CurrentUser() user: User, @Param('id') id: string) {
    return this.notificationsService.markRead(user.id, id);
  }

  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark all notifications read' })
  markAllRead(@CurrentUser() user: User) {
    return this.notificationsService.markAllRead(user.id);
  }

  // ── Preferences ─────────────────────────────────────────────────────────────

  @Get('preferences')
  @ApiOperation({ summary: 'List notification preferences' })
  listPrefs(@CurrentUser() user: User) {
    return this.notificationsService.listPrefs(user.id);
  }

  @Post('preferences')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Set a notification preference for a scope' })
  setPref(@CurrentUser() user: User, @Body() dto: SetPrefDto) {
    return this.notificationsService.setPref(user.id, {
      scopeType: dto.scopeType ?? null,
      scopeId: dto.scopeId ?? null,
      level: dto.level,
      muted: dto.muted,
    });
  }

  @Get('dnd')
  @ApiOperation({ summary: 'Get Do Not Disturb schedule' })
  getDnd(@CurrentUser() user: User) {
    return this.notificationsService.getDnd(user.id);
  }

  @Post('dnd')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Set Do Not Disturb schedule' })
  setDnd(@CurrentUser() user: User, @Body() dto: SetDndDto) {
    return this.notificationsService.setDnd(user.id, dto.dndStart ?? null, dto.dndEnd ?? null);
  }

  // ── Web push ──────────────────────────────────────────────────────────────

  @Get('push/public-key')
  @ApiOperation({ summary: 'VAPID public key for push subscription' })
  publicKey() {
    return { publicKey: this.pushService.publicKey };
  }

  @Post('push/subscribe')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Register a web push subscription' })
  subscribe(@CurrentUser() user: User, @Body() dto: PushSubscribeDto) {
    return this.pushService.subscribe(
      user.id,
      { endpoint: dto.endpoint, keys: dto.keys },
      dto.userAgent,
    );
  }

  @Post('push/unsubscribe')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove a web push subscription' })
  unsubscribe(@CurrentUser() user: User, @Body() dto: { endpoint: string }) {
    return this.pushService.unsubscribe(user.id, dto.endpoint);
  }
}
