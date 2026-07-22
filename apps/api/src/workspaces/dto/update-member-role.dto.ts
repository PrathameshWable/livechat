import { ApiProperty } from '@nestjs/swagger';
import { MemberRole } from '@prisma/client';
import { IsEnum, IsIn } from 'class-validator';

export class UpdateMemberRoleDto {
  @ApiProperty({ enum: ['ADMIN', 'MODERATOR', 'MEMBER'] })
  @IsEnum(MemberRole)
  @IsIn(['ADMIN', 'MODERATOR', 'MEMBER'], { message: 'Cannot assign OWNER role directly' })
  role: MemberRole;
}
