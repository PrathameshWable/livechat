import { Global, Module } from '@nestjs/common';
import { WsEmitterService } from './ws-emitter.service';

@Global()
@Module({
  providers: [WsEmitterService],
  exports: [WsEmitterService],
})
export class WsEmitterModule {}
