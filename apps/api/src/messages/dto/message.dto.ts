import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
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

export class SendMessageDto {
  @ApiProperty({ example: 'Hello everyone!' })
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

  @ApiPropertyOptional({ description: 'Root message id when replying in a thread' })
  @IsOptional()
  @IsString()
  parentId?: string;
}

export class ReactionDto {
  @ApiProperty({ example: '👍' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  emoji: string;
}

export class ForwardMessageDto {
  @ApiProperty({ description: 'Channel to forward the message into' })
  @IsString()
  @IsNotEmpty()
  targetChannelId: string;

  @ApiPropertyOptional({ description: 'Optional comment to send along' })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  comment?: string;
}

export class EditMessageDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  content: string;
}

export class GetMessagesDto {
  @ApiPropertyOptional({ description: 'Base64 cursor from previous page' })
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

export class MarkReadDto {
  @ApiPropertyOptional({ description: 'Id of the last read message' })
  @IsOptional()
  @IsString()
  messageId?: string;
}
