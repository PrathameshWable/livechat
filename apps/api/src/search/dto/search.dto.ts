import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsObject, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class SearchQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  workspaceId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  channelId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  authorId?: string;

  @ApiPropertyOptional({ description: "'true' to only return messages with attachments" })
  @IsOptional()
  @IsString()
  hasFile?: string;

  @ApiPropertyOptional({ description: 'ISO date — messages before this' })
  @IsOptional()
  @IsString()
  before?: string;

  @ApiPropertyOptional({ description: 'ISO date — messages after this' })
  @IsOptional()
  @IsString()
  after?: string;

  @ApiPropertyOptional({ default: 25, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

export class CreateSavedSearchDto {
  @IsString()
  @MaxLength(80)
  name: string;

  @IsString()
  @MaxLength(500)
  query: string;

  @IsOptional()
  @IsObject()
  filters?: Record<string, unknown>;
}
