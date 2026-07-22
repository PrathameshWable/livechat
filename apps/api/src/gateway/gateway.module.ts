import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { MessagesModule } from '../messages/messages.module';
import { DirectMessagesModule } from '../direct-messages/direct-messages.module';
import { WsAuthService } from './ws-auth.service';
import { ChatGateway } from './chat.gateway';
import { DmGateway } from './dm.gateway';

@Module({
  imports: [JwtModule.register({}), MessagesModule, DirectMessagesModule],
  providers: [WsAuthService, ChatGateway, DmGateway],
  exports: [WsAuthService],
})
export class GatewayModule {}
