import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'crypto';
import { Attachment } from '@prisma/client';
import { IAttachment } from '@livechat/shared';
import { PrismaService } from '../prisma/prisma.service';
import { PresignUploadDto } from './dto/file.dto';

const BLOCKED_CONTENT_TYPES = new Set([
  'application/x-msdownload',
  'application/x-msdos-program',
  'application/x-sh',
  'application/x-bat',
]);

@Injectable()
export class FilesService {
  private readonly s3: S3Client;
  private readonly bucket: string;
  private readonly publicUrl: string;
  private readonly maxUploadBytes: number;

  constructor(
    private readonly prisma: PrismaService,
    configService: ConfigService,
  ) {
    this.bucket = configService.get<string>('S3_BUCKET', 'livechat-uploads');
    this.publicUrl = configService
      .get<string>('S3_PUBLIC_URL', `http://localhost:9000/${this.bucket}`)
      .replace(/\/$/, '');
    this.maxUploadBytes = Number(configService.get('MAX_UPLOAD_MB', 25)) * 1024 * 1024;

    this.s3 = new S3Client({
      region: configService.get<string>('S3_REGION', 'us-east-1'),
      endpoint: configService.get<string>('S3_ENDPOINT') || undefined,
      forcePathStyle: configService.get('S3_FORCE_PATH_STYLE') === 'true',
      credentials: {
        accessKeyId: configService.get<string>('S3_ACCESS_KEY_ID', ''),
        secretAccessKey: configService.get<string>('S3_SECRET_ACCESS_KEY', ''),
      },
    });
  }

  /**
   * Create a pending Attachment row and a presigned PUT URL the browser
   * uploads to directly. The attachment is linked to a message on send.
   */
  async presignUpload(uploaderId: string, dto: PresignUploadDto) {
    if (dto.size <= 0) throw new BadRequestException('File is empty');
    if (dto.size > this.maxUploadBytes) {
      throw new BadRequestException(
        `File exceeds the ${this.maxUploadBytes / 1024 / 1024}MB upload limit`,
      );
    }
    if (BLOCKED_CONTENT_TYPES.has(dto.contentType)) {
      throw new BadRequestException('This file type is not allowed');
    }

    const safeName = dto.fileName.replace(/[^\w.\- ()]/g, '_').slice(0, 180);
    const key = `${uploaderId}/${randomUUID()}/${safeName}`;

    const attachment = await this.prisma.attachment.create({
      data: {
        uploaderId,
        key,
        fileName: safeName,
        contentType: dto.contentType,
        size: dto.size,
        width: dto.width ?? null,
        height: dto.height ?? null,
      },
    });

    const uploadUrl = await getSignedUrl(
      this.s3,
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ContentType: dto.contentType,
        ContentLength: dto.size,
      }),
      { expiresIn: 600 },
    );

    return {
      attachmentId: attachment.id,
      uploadUrl,
      url: this.urlFor(key),
    };
  }

  async deletePending(attachmentId: string, userId: string) {
    const attachment = await this.prisma.attachment.findUnique({ where: { id: attachmentId } });
    if (!attachment) throw new NotFoundException('Attachment not found');
    if (attachment.uploaderId !== userId) throw new ForbiddenException('Not your upload');
    if (attachment.messageId || attachment.dmMessageId) {
      throw new BadRequestException('Attachment is already linked to a message');
    }
    await this.prisma.attachment.delete({ where: { id: attachmentId } });
    return { deleted: true };
  }

  /**
   * Link pre-uploaded attachments to a message. Only unlinked attachments
   * owned by the author are accepted; others are silently skipped.
   */
  async linkToMessage(
    attachmentIds: string[],
    authorId: string,
    target: { messageId: string } | { dmMessageId: string },
  ) {
    if (!attachmentIds.length) return;
    await this.prisma.attachment.updateMany({
      where: {
        id: { in: attachmentIds.slice(0, 10) },
        uploaderId: authorId,
        messageId: null,
        dmMessageId: null,
      },
      data: target,
    });
  }

  urlFor(key: string): string {
    return `${this.publicUrl}/${key.split('/').map(encodeURIComponent).join('/')}`;
  }

  serialize(attachment: Attachment): IAttachment {
    return {
      id: attachment.id,
      fileName: attachment.fileName,
      contentType: attachment.contentType,
      size: attachment.size,
      width: attachment.width,
      height: attachment.height,
      url: this.urlFor(attachment.key),
    };
  }
}
