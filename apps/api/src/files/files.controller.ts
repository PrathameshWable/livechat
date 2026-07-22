import { Body, Controller, Delete, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { User } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { PresignUploadDto } from './dto/file.dto';
import { FilesService } from './files.service';

@ApiTags('Files')
@ApiBearerAuth()
@Controller('files')
export class FilesController {
  constructor(private readonly filesService: FilesService) {}

  @Post('presign')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get a presigned upload URL for a file attachment' })
  presign(@CurrentUser() user: User, @Body() dto: PresignUploadDto) {
    return this.filesService.presignUpload(user.id, dto);
  }

  @Delete(':attachmentId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove a pending (unsent) attachment' })
  deletePending(@Param('attachmentId') attachmentId: string, @CurrentUser() user: User) {
    return this.filesService.deletePending(attachmentId, user.id);
  }
}
