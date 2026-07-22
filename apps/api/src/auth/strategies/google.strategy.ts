import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, Profile } from 'passport-google-oauth20';
import { ConfigService } from '@nestjs/config';
import { IOAuthProfile } from '@livechat/shared';

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(configService: ConfigService) {
    super({
      // Fallback placeholders keep the app bootable in dev without OAuth creds
      clientID: configService.get<string>('GOOGLE_CLIENT_ID') || 'disabled',
      clientSecret: configService.get<string>('GOOGLE_CLIENT_SECRET') || 'disabled',
      callbackURL: configService.get<string>('GOOGLE_CALLBACK_URL'),
      scope: ['email', 'profile'],
    });
  }

  validate(
    accessToken: string,
    _refreshToken: string,
    profile: Profile,
  ): IOAuthProfile {
    return {
      provider: 'google',
      providerId: profile.id,
      email: profile.emails?.[0]?.value ?? '',
      username: profile.displayName?.replace(/\s+/g, '_').toLowerCase() ?? `user_${profile.id}`,
      displayName: profile.displayName ?? null,
      avatarUrl: profile.photos?.[0]?.value ?? null,
    };
  }
}
