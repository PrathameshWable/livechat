import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';

export class SetPrefDto {
  @ApiPropertyOptional({ enum: ['workspace', 'channel'] })
  @IsOptional()
  @IsIn(['workspace', 'channel'])
  scopeType?: 'workspace' | 'channel';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  scopeId?: string;

  @ApiPropertyOptional({ enum: ['all', 'mentions', 'nothing'] })
  @IsOptional()
  @IsIn(['all', 'mentions', 'nothing'])
  level?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  muted?: boolean;
}

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

export class SetDndDto {
  @ApiPropertyOptional({ example: '22:00' })
  @IsOptional()
  @Matches(HHMM, { message: 'dndStart must be HH:MM' })
  dndStart?: string;

  @ApiPropertyOptional({ example: '08:00' })
  @IsOptional()
  @Matches(HHMM, { message: 'dndEnd must be HH:MM' })
  dndEnd?: string;
}

export class PushSubscribeDto {
  @ApiProperty()
  @IsString()
  endpoint: string;

  @ApiProperty()
  @IsObject()
  keys: { p256dh: string; auth: string };

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  userAgent?: string;
}
