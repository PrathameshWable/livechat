export interface IAuthTokens {
  accessToken: string;
  expiresIn: number;
}

export interface ILoginResponse {
  user: import('./user').IUser;
  tokens: IAuthTokens;
  requiresTwoFactor?: boolean;
}

export interface IRegisterRequest {
  email: string;
  username: string;
  password: string;
}

export interface ILoginRequest {
  email: string;
  password: string;
  totpCode?: string;
}

export interface IForgotPasswordRequest {
  email: string;
}

export interface IResetPasswordRequest {
  token: string;
  password: string;
}

export interface IJwtPayload {
  sub: string;
  email: string;
  sessionId: string;
  iat?: number;
  exp?: number;
}

export interface IOAuthProfile {
  provider: 'google' | 'github';
  providerId: string;
  email: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
}
