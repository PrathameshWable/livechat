import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../prisma/prisma.service';
import { WorkspaceMemberGuard } from '../workspaces/guards/workspace-member.guard';
import { VoiceStateService } from './voice-state.service';

@ApiTags('Voice')
@ApiBearerAuth()
@Controller('workspaces/:workspaceId/voice-states')
export class VoiceController {
  constructor(
    private readonly state: VoiceStateService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  @UseGuards(WorkspaceMemberGuard)
  @ApiOperation({ summary: 'Current voice channel rosters (sidebar hydration)' })
  async getVoiceStates(@Param('workspaceId') workspaceId: string) {
    const activeIds = this.state.activeChannelIds();
    if (!activeIds.length) return [];

    const channels = await this.prisma.channel.findMany({
      where: { id: { in: activeIds }, workspaceId },
      select: { id: true },
    });

    return channels.map(({ id }) => ({
      channelId: id,
      workspaceId,
      participants: this.state.serializeParticipants(id),
    }));
  }
}
