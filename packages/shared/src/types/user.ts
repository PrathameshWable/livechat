export type UserStatus = 'ONLINE' | 'IDLE' | 'DND' | 'INVISIBLE' | 'OFFLINE';

export type UserRole = 'USER' | 'ADMIN';

export interface IUser {
  id: string;
  email: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  bio: string | null;
  status: UserStatus;
  role: UserRole;
  isVerified: boolean;
  twoFactorEnabled: boolean;
  createdAt: Date;
  lastSeenAt: Date | null;
}

export interface IPublicUser {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  bio: string | null;
  status: UserStatus;
  createdAt: Date;
}

export interface ISession {
  id: string;
  userId: string;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: Date;
  lastUsedAt: Date;
}
