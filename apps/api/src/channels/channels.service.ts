import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { WS_EVENTS } from '@livechat/shared';
import { PrismaService } from '../prisma/prisma.service';
import { WsEmitterService } from '../gateway/ws-emitter.service';
import { CreateCategoryDto, UpdateCategoryDto } from './dto/category.dto';
import { CreateChannelDto } from './dto/create-channel.dto';
import { ReorderDto } from './dto/reorder.dto';
import { UpdateChannelDto } from './dto/update-channel.dto';

@Injectable()
export class ChannelsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly wsEmitter: WsEmitterService,
  ) {}

  // ── Categories ───────────────────────────────────────────────────────────────

  async createCategory(workspaceId: string, dto: CreateCategoryDto) {
    const maxPosition = await this.prisma.channelCategory.aggregate({
      where: { workspaceId },
      _max: { position: true },
    });

    const category = await this.prisma.channelCategory.create({
      data: {
        workspaceId,
        name: dto.name,
        position: (maxPosition._max.position ?? -1) + 1,
      },
    });

    this.wsEmitter.toWorkspace(workspaceId, WS_EVENTS.CATEGORY_CREATED, {
      category,
      workspaceId,
    });

    return category;
  }

  async updateCategory(workspaceId: string, categoryId: string, dto: UpdateCategoryDto) {
    await this.getCategoryOrThrow(workspaceId, categoryId);
    return this.prisma.channelCategory.update({
      where: { id: categoryId },
      data: { name: dto.name },
    });
  }

  async deleteCategory(workspaceId: string, categoryId: string) {
    await this.getCategoryOrThrow(workspaceId, categoryId);
    // Channels in the category become uncategorized via onDelete: SetNull
    await this.prisma.channelCategory.delete({ where: { id: categoryId } });
    return { deleted: true };
  }

  async reorderCategories(workspaceId: string, dto: ReorderDto) {
    await this.prisma.$transaction(
      dto.items.map((item) =>
        this.prisma.channelCategory.updateMany({
          where: { id: item.id, workspaceId },
          data: { position: item.position },
        }),
      ),
    );
    return this.prisma.channelCategory.findMany({
      where: { workspaceId },
      orderBy: { position: 'asc' },
    });
  }

  // ── Channels ─────────────────────────────────────────────────────────────────

  async createChannel(workspaceId: string, dto: CreateChannelDto) {
    if (dto.categoryId) {
      await this.getCategoryOrThrow(workspaceId, dto.categoryId);
    }

    const maxPosition = await this.prisma.channel.aggregate({
      where: { workspaceId },
      _max: { position: true },
    });

    try {
      const channel = await this.prisma.channel.create({
        data: {
          workspaceId,
          name: dto.name,
          topic: dto.topic,
          type: dto.type,
          categoryId: dto.categoryId,
          isPrivate: dto.isPrivate ?? false,
          position: (maxPosition._max.position ?? -1) + 1,
        },
      });

      this.wsEmitter.toWorkspace(workspaceId, WS_EVENTS.CHANNEL_CREATED, {
        channel,
        workspaceId,
      });

      return channel;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException(`A channel named "${dto.name}" already exists`);
      }
      throw e;
    }
  }

  async updateChannel(workspaceId: string, channelId: string, dto: UpdateChannelDto) {
    await this.getChannelOrThrow(workspaceId, channelId);

    if (dto.categoryId) {
      await this.getCategoryOrThrow(workspaceId, dto.categoryId);
    }

    try {
      const channel = await this.prisma.channel.update({
        where: { id: channelId },
        data: {
          name: dto.name,
          topic: dto.topic,
          categoryId: dto.categoryId,
          isPrivate: dto.isPrivate,
          slowModeSeconds: dto.slowModeSeconds,
          userLimit: dto.userLimit,
        },
      });

      this.wsEmitter.toWorkspace(workspaceId, WS_EVENTS.CHANNEL_UPDATED, {
        channel,
        workspaceId,
      });

      return channel;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException(`A channel named "${dto.name}" already exists`);
      }
      throw e;
    }
  }

  async deleteChannel(workspaceId: string, channelId: string) {
    await this.getChannelOrThrow(workspaceId, channelId);

    const channelCount = await this.prisma.channel.count({ where: { workspaceId } });
    if (channelCount <= 1) {
      throw new ConflictException('A workspace must have at least one channel');
    }

    await this.prisma.channel.delete({ where: { id: channelId } });

    this.wsEmitter.toWorkspace(workspaceId, WS_EVENTS.CHANNEL_DELETED, {
      channelId,
      workspaceId,
    });

    return { deleted: true };
  }

  async reorderChannels(workspaceId: string, dto: ReorderDto) {
    await this.prisma.$transaction(
      dto.items.map((item) =>
        this.prisma.channel.updateMany({
          where: { id: item.id, workspaceId },
          data: { position: item.position },
        }),
      ),
    );
    return this.prisma.channel.findMany({
      where: { workspaceId },
      orderBy: { position: 'asc' },
    });
  }

  // ── Helpers ──────────────────────────────────────────────────────────────────

  async getChannelOrThrow(workspaceId: string, channelId: string) {
    const channel = await this.prisma.channel.findUnique({ where: { id: channelId } });
    if (!channel || channel.workspaceId !== workspaceId) {
      throw new NotFoundException('Channel not found');
    }
    return channel;
  }

  private async getCategoryOrThrow(workspaceId: string, categoryId: string) {
    const category = await this.prisma.channelCategory.findUnique({ where: { id: categoryId } });
    if (!category || category.workspaceId !== workspaceId) {
      throw new NotFoundException('Category not found');
    }
    return category;
  }
}
