import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateSavedSearchDto } from './dto/search.dto';

@Injectable()
export class SavedSearchService {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: string) {
    return this.prisma.savedSearch.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  create(userId: string, dto: CreateSavedSearchDto) {
    return this.prisma.savedSearch.create({
      data: {
        userId,
        name: dto.name,
        query: dto.query,
        filters: (dto.filters ?? undefined) as Prisma.InputJsonValue | undefined,
      },
    });
  }

  async remove(userId: string, id: string) {
    const saved = await this.prisma.savedSearch.findUnique({ where: { id } });
    if (!saved) throw new NotFoundException('Saved search not found');
    if (saved.userId !== userId) throw new ForbiddenException('Not your saved search');
    await this.prisma.savedSearch.delete({ where: { id } });
    return { deleted: true };
  }
}
