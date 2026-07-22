import {
  Controller,
  Get,
  Patch,
  Delete,
  Post,
  Body,
  Param,
  Query,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { User } from '@prisma/client';
import { UsersService } from './users.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @ApiOperation({ summary: 'Get current user profile' })
  getMe(@CurrentUser() user: User) {
    return this.usersService.getProfile(user.id);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update current user profile' })
  updateMe(@CurrentUser() user: User, @Body() dto: UpdateProfileDto) {
    return this.usersService.updateProfile(user.id, dto);
  }

  @Delete('me')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete account permanently' })
  deleteMe(@CurrentUser() user: User) {
    return this.usersService.deleteAccount(user.id);
  }

  @Get('me/avatar-upload-url')
  @ApiOperation({ summary: 'Get presigned S3 URL to upload avatar' })
  @ApiQuery({ name: 'contentType', example: 'image/png' })
  getAvatarUploadUrl(@CurrentUser() user: User, @Query('contentType') contentType: string) {
    return this.usersService.getAvatarUploadUrl(user.id, contentType);
  }

  @Post('me/avatar-confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm avatar upload and update profile' })
  confirmAvatar(@CurrentUser() user: User, @Body('key') key: string) {
    return this.usersService.confirmAvatarUpload(user.id, key);
  }

  @Public()
  @Get('search')
  @ApiOperation({ summary: 'Search users by username or display name' })
  @ApiQuery({ name: 'q', description: 'Search query' })
  searchUsers(@Query('q') query: string) {
    return this.usersService.searchUsers(query);
  }

  @Public()
  @Get(':username')
  @ApiOperation({ summary: 'Get public profile by username' })
  getPublicProfile(@Param('username') username: string) {
    return this.usersService.getPublicProfile(username);
  }
}
