import { Module } from '@nestjs/common';
import { GatewayModule } from '../gateway/gateway.module';
import { MediasoupService } from './mediasoup.service';
import { VoiceStateService } from './voice-state.service';
import { VoiceGateway } from './voice.gateway';
import { VoiceController } from './voice.controller';

@Module({
  imports: [GatewayModule],
  controllers: [VoiceController],
  providers: [MediasoupService, VoiceStateService, VoiceGateway],
  exports: [VoiceStateService],
})
export class VoiceModule {}
