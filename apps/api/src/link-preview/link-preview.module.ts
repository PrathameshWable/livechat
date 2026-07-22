import { Global, Module } from '@nestjs/common';
import { LinkPreviewService } from './link-preview.service';

@Global()
@Module({
  providers: [LinkPreviewService],
  exports: [LinkPreviewService],
})
export class LinkPreviewModule {}
