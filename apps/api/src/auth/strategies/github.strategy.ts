import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, Profile } from 'passport-github2';
import { ConfigService } from '@nestjs/config';
import { IOAuthProfile } from '@livechat/shared';

@Injectable()
export class GithubStrategy extends PassportStrategy(Strategy, 'github') {
  constructor(configService: ConfigService) {
    super({
      // Fallback placeholders keep the app bootable in dev without OAuth creds
      clientID: configService.get<string>('GITHUB_CLIENT_ID') || 'disabled',
      clientSecret: configService.get<string>('GITHUB_CLIENT_SECRET') || 'disabled',
      callbackURL: configService.get<string>('GITHUB_CALLBACK_URL'),
      scope: ['user:email'],
    });
  }

  validate(
    _accessToken: string,
    _refreshToken: string,
    profile: Profile,
  ): IOAuthProfile {
    return {
      provider: 'github',
      providerId: profile.id,
      email: profile.emails?.[0]?.value ?? '',
      username: (profile.username ?? `user_${profile.id}`).toLowerCase(),
      displayName: profile.displayName ?? null,
      avatarUrl: profile.photos?.[0]?.value ?? null,
    };
  }
}
