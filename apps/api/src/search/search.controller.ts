import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { User } from '@prisma/client';
import { ISearchFilters } from '@livechat/shared';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { SearchService } from './search.service';
import { SavedSearchService } from './saved-search.service';
import { CreateSavedSearchDto, SearchQueryDto } from './dto/search.dto';

@ApiTags('Search')
@ApiBearerAuth()
@Controller('search')
export class SearchController {
  constructor(
    private readonly searchService: SearchService,
    private readonly savedSearchService: SavedSearchService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Full-text message search with filters' })
  search(@CurrentUser() user: User, @Query() dto: SearchQueryDto) {
    const filters: ISearchFilters = {
      workspaceId: dto.workspaceId,
      channelId: dto.channelId,
      authorId: dto.authorId,
      hasFile: dto.hasFile === 'true' ? true : undefined,
      before: dto.before,
      after: dto.after,
    };
    return this.searchService.search(user.id, dto.q ?? '', filters, dto.limit ?? 25);
  }

  // ── Saved searches ─────────────────────────────────────────────────────────

  @Get('saved')
  @ApiOperation({ summary: 'List saved searches' })
  listSaved(@CurrentUser() user: User) {
    return this.savedSearchService.list(user.id);
  }

  @Post('saved')
  @ApiOperation({ summary: 'Save a search' })
  createSaved(@CurrentUser() user: User, @Body() dto: CreateSavedSearchDto) {
    return this.savedSearchService.create(user.id, dto);
  }

  @Delete('saved/:id')
  @ApiOperation({ summary: 'Delete a saved search' })
  deleteSaved(@CurrentUser() user: User, @Param('id') id: string) {
    return this.savedSearchService.remove(user.id, id);
  }
}
