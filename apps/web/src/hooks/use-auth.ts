'use client';

import { useAuthStore } from '@/store/auth.store';
import { api, getErrorMessage } from '@/lib/api';
import { useRouter } from 'next/navigation';
import { IUser } from '@livechat/shared';

export function useAuth() {
  const { user, isAuthenticated, isLoading, setAuth, clearAuth, setUser } = useAuthStore();
  const router = useRouter();

  const login = async (email: string, password: string, totpCode?: string) => {
    const { data } = await api.post<{
      data: { user: IUser; tokens: { accessToken: string }; requiresTwoFactor?: boolean };
    }>('/auth/login', { email, password, totpCode });

    if (data.data.requiresTwoFactor) {
      return { requiresTwoFactor: true };
    }

    setAuth(data.data.user, data.data.tokens.accessToken);
    router.push('/workspaces');
    return { requiresTwoFactor: false };
  };

  const register = async (email: string, username: string, password: string) => {
    await api.post('/auth/register', { email, username, password });
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      clearAuth();
      router.push('/login');
    }
  };

  const updateProfile = async (dto: Partial<IUser>) => {
    const { data } = await api.patch<{ data: IUser }>('/users/me', dto);
    setUser(data.data);
    return data.data;
  };

  return {
    user,
    isAuthenticated,
    isLoading,
    login,
    register,
    logout,
    updateProfile,
    getErrorMessage,
  };
}
