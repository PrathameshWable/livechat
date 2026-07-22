import { Global, Module } from '@nestjs/common';
import { SearchService } from './search.service';
import { SavedSearchService } from './saved-search.service';
import { SearchController } from './search.controller';

// Global: MessagesService indexes into search on create/edit/delete.
@Global()
@Module({
  controllers: [SearchController],
  providers: [SearchService, SavedSearchService],
  exports: [SearchService],
})
export class SearchModule {}
