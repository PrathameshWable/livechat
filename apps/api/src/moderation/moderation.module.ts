import { Global, Module } from '@nestjs/common';
import { ModerationService } from './moderation.service';
import { ContentFilterService } from './content-filter.service';
import { ModerationController } from './moderation.controller';
import { WorkspaceMemberGuard } from '../workspaces/guards/workspace-member.guard';

// Global: message send path consults ContentFilterService + ModerationService.
@Global()
@Module({
  controllers: [ModerationController],
  providers: [ModerationService, ContentFilterService, WorkspaceMemberGuard],
  exports: [ModerationService, ContentFilterService],
})
export class ModerationModule {}
