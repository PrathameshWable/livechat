import { ApiPropertyOptional, PartialType, PickType } from '@nestjs/swagger';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { CreateChannelDto } from './create-channel.dto';

export class UpdateChannelDto extends PartialType(
  PickType(CreateChannelDto, ['name', 'topic', 'categoryId', 'isPrivate'] as const),
) {
  @ApiPropertyOptional({ description: 'Slow mode delay in seconds (0 = off, max 21600)' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(21600)
  slowModeSeconds?: number;

  @ApiPropertyOptional({ description: 'Voice channels: max participants (0 = unlimited, max 99)' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(99)
  userLimit?: number;
}
