import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.module';
import { RedisModule } from './redis/redis.module';
import { MailModule } from './mail/mail.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { UploadsModule } from './uploads/uploads.module';
import { WsEmitterModule } from './gateway/ws-emitter.module';
import { FilesModule } from './files/files.module';
import { LinkPreviewModule } from './link-preview/link-preview.module';
import { PermissionsModule } from './permissions/permissions.module';
import { SearchModule } from './search/search.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ModerationModule } from './moderation/moderation.module';
import { WorkspacesModule } from './workspaces/workspaces.module';
import { InvitesModule } from './invites/invites.module';
import { ChannelsModule } from './channels/channels.module';
import { MessagesModule } from './messages/messages.module';
import { DirectMessagesModule } from './direct-messages/direct-messages.module';
import { GatewayModule } from './gateway/gateway.module';
import { VoiceModule } from './voice/voice.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    ThrottlerModule.forRoot([
      {
        name: 'short',
        ttl: 1000,
        limit: 10,
      },
      {
        name: 'medium',
        ttl: 10000,
        limit: 50,
      },
      {
        name: 'long',
        ttl: 60000,
        limit: 200,
      },
    ]),
    PrismaModule,
    RedisModule,
    MailModule,
    AuthModule,
    UsersModule,
    UploadsModule,
    WsEmitterModule,
    FilesModule,
    LinkPreviewModule,
    PermissionsModule,
    SearchModule,
    NotificationsModule,
    ModerationModule,
    WorkspacesModule,
    InvitesModule,
    ChannelsModule,
    MessagesModule,
    DirectMessagesModule,
    GatewayModule,
    VoiceModule,
  ],
})
export class AppModule {}
