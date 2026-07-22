import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateDmDto {
  @ApiProperty({ description: 'Target user id for a 1-on-1 conversation' })
  @IsString()
  @IsNotEmpty()
  userId: string;
}

export class CreateGroupDmDto {
  @ApiProperty({ description: 'User ids to include (2-9 others; max 10 incl. yourself)' })
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(9)
  @IsString({ each: true })
  userIds: string[];

  @ApiPropertyOptional({ example: 'Weekend plans' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;
}

export class SendDmDto {
  @ApiProperty()
  @IsString()
  @MaxLength(4000)
  content: string;

  @ApiPropertyOptional({ description: 'Client-generated idempotency key (UUID v4)' })
  @IsOptional()
  @IsUUID('4')
  nonce?: string;

  @ApiPropertyOptional({ description: 'Pre-uploaded attachment ids to link' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  attachmentIds?: string[];
}

export class EditDmDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  content: string;
}

export class GetDmMessagesDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional({ default: 50, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @ApiPropertyOptional({ enum: ['before', 'after'], default: 'before' })
  @IsOptional()
  @IsIn(['before', 'after'])
  direction?: 'before' | 'after';
}

export class DmMarkReadDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  messageId?: string;
}
