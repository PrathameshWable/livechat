import { Global, Module } from '@nestjs/common';
import { PermissionsService } from './permissions.service';

// Global: moderation, channels, and messages all consult permissions.
@Global()
@Module({
  providers: [PermissionsService],
  exports: [PermissionsService],
})
export class PermissionsModule {}
