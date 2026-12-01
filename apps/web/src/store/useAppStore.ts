import { create } from 'zustand';
import type { Permission, UserAccount, UserRole } from '@kulo/shared';

export type DrawerEntity =
  | { type: 'ward'; id: string }
  | { type: 'sensor'; id: string }
  | { type: 'building'; id: string }
  | null;

interface AppState {
  activeCityId: string;
  activeUserId: string;
  activeRole: UserRole;
  activeUserName: string;
  currentUser: UserAccount | null;
  permissions: Permission[];
  isCookieAuthenticated: boolean;
  sidebarCollapsed: boolean;
  drawer: DrawerEntity;
  wsStatus: 'CONNECTED' | 'DISCONNECTED';
  wsDataStatus: string;
  wsLastMessageAt: string | null;
  setActiveCityId: (cityId: string) => void;
  setActiveUser: (user: { id: string; role: UserRole; name: string }) => void;
  setAuthenticatedSession: (user: UserAccount, permissions: Permission[], cookieAuth?: boolean) => void;
  clearAuthenticatedSession: () => void;
  toggleSidebar: () => void;
  openDrawer: (drawer: DrawerEntity) => void;
  setWsState: (status: 'CONNECTED' | 'DISCONNECTED', dataStatus?: string, ts?: string) => void;
}

export const useAppStore = create<AppState>((set) => ({
  activeCityId: 'city-delhi',
  activeUserId: 'usr-admin',
  activeRole: 'CITY_ADMIN',
  activeUserName: 'Dr. Kavita Rao',
  currentUser: null,
  permissions: [],
  isCookieAuthenticated: false,
  sidebarCollapsed: false,
  drawer: null,
  wsStatus: 'DISCONNECTED',
  wsDataStatus: 'SIMULATED',
  wsLastMessageAt: null,
  setActiveCityId: (activeCityId) => set({ activeCityId }),
  setActiveUser: (user) =>
    set({
      activeUserId: user.id,
      activeRole: user.role,
      activeUserName: user.name,
      isCookieAuthenticated: false,
    }),
  setAuthenticatedSession: (user, permissions, cookieAuth = true) =>
    set({
      currentUser: user,
      permissions,
      activeUserId: user.id,
      activeRole: user.role,
      activeUserName: user.name,
      activeCityId: user.assignedCityId,
      isCookieAuthenticated: cookieAuth,
    }),
  clearAuthenticatedSession: () =>
    set({
      currentUser: null,
      permissions: [],
      isCookieAuthenticated: false,
    }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  openDrawer: (drawer) => set({ drawer }),
  setWsState: (wsStatus, wsDataStatus, wsLastMessageAt) =>
    set((s) => ({
      wsStatus,
      wsDataStatus: wsDataStatus ?? s.wsDataStatus,
      wsLastMessageAt: wsLastMessageAt ?? s.wsLastMessageAt,
    })),
}));
