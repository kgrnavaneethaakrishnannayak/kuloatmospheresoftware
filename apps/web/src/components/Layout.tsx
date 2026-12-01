import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Box,
  Building2,
  ClipboardCheck,
  CloudFog,
  Database,
  ExternalLink,
  FileText,
  Flame,
  FlaskConical,
  History,
  LayoutDashboard,
  List,
  LogOut,
  Map as MapIcon,
  MapPin,
  Menu,
  Navigation,
  Radio,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  UserCheck,
  Users,
  Wind,
  X,
} from 'lucide-react';
import {
  ROLE_LABELS,
  getDefaultRouteForRole,
  isBuildingScopedRole,
  isCityWideRole,
  isWardScopedRole,
  isZoneScopedRole,
  type Permission,
  type UserAccount,
  type UserRole,
} from '@kulo/shared';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import { DataStatusBadge } from './StatusBadges';
import { EntityDrawer } from './EntityDrawer';

interface NavGroup {
  group: string;
  items: Array<{
    to: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    roles?: UserRole[];
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    group: 'OVERVIEW',
    items: [
      { to: '/platform/dashboard', label: 'Platform Console', icon: ShieldCheck, roles: ['PLATFORM_SUPER_ADMIN'] },
      { to: '/app/city-overview', label: 'City Command Centre', icon: LayoutDashboard, roles: ['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ENVIRONMENTAL_OFFICER'] },
      { to: '/app/zone-overview', label: 'Zone Overview', icon: LayoutDashboard, roles: ['ZONE_ADMIN'] },
      { to: '/app/ward-overview', label: 'Ward Overview', icon: LayoutDashboard, roles: ['WARD_OFFICER'] },
      { to: '/app/building-overview', label: 'Building Overview', icon: Building2, roles: ['SCHOOL_ADMIN', 'HOSPITAL_ADMIN', 'BUILDING_ADMIN'] },
      { to: '/app/sensor-operations', label: 'Sensor Operations', icon: Radio, roles: ['SENSOR_OPERATOR'] },
      { to: '/public/dashboard', label: 'Public Dashboard', icon: LayoutDashboard, roles: ['PUBLIC_USER'] },
      { to: '/app/ward-intelligence', label: 'Ward Intelligence', icon: MapPin, roles: ['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ENVIRONMENTAL_OFFICER', 'ZONE_ADMIN', 'RESEARCHER'] },
    ],
  },
  {
    group: 'GEOSPATIAL',
    items: [
      { to: '/app/map', label: 'Live GIS Map', icon: MapIcon, roles: ['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ENVIRONMENTAL_OFFICER', 'ZONE_ADMIN', 'WARD_OFFICER', 'RESEARCHER', 'PUBLIC_USER'] },
      { to: '/app/heatmaps', label: 'Pollution Heatmaps', icon: Flame, roles: ['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ENVIRONMENTAL_OFFICER', 'ZONE_ADMIN'] },
      { to: '/app/3d-wards', label: '3D Ward Map', icon: Box, roles: ['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ENVIRONMENTAL_OFFICER', 'ZONE_ADMIN', 'WARD_OFFICER', 'RESEARCHER'] },
      { to: '/app/cfd', label: 'CFD Flow & Plumes', icon: Navigation, roles: ['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ENVIRONMENTAL_OFFICER', 'ZONE_ADMIN', 'RESEARCHER'] },
      { to: '/app/map?view=3d', label: '3D Atmospheric View', icon: Box, roles: ['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ENVIRONMENTAL_OFFICER'] },
      { to: '/app/wind', label: 'Wind & Meteorology', icon: Wind, roles: ['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ENVIRONMENTAL_OFFICER', 'ZONE_ADMIN', 'WARD_OFFICER'] },
      { to: '/app/fog-monitor', label: 'Fog & Visibility Monitor', icon: CloudFog, roles: ['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ENVIRONMENTAL_OFFICER', 'ZONE_ADMIN', 'WARD_OFFICER', 'RESEARCHER'] },
      { to: '/app/dispersion', label: 'Dispersion Analysis', icon: Navigation, roles: ['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ENVIRONMENTAL_OFFICER'] },
    ],
  },
  {
    group: 'AIR QUALITY',
    items: [
      { to: '/app/air-quality', label: 'Air Quality & AQI', icon: Activity, roles: ['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ENVIRONMENTAL_OFFICER', 'ZONE_ADMIN', 'WARD_OFFICER', 'RESEARCHER'] },
      { to: '/app/indoor', label: 'Indoor Air Quality', icon: Wind, roles: ['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ENVIRONMENTAL_OFFICER', 'SCHOOL_ADMIN', 'HOSPITAL_ADMIN', 'BUILDING_ADMIN'] },
      { to: '/app/3d-buildings', label: '3D Building Monitor', icon: Box, roles: ['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ENVIRONMENTAL_OFFICER', 'ZONE_ADMIN', 'SCHOOL_ADMIN', 'HOSPITAL_ADMIN', 'BUILDING_ADMIN'] },
      { to: '/app/buildings', label: 'Public Buildings', icon: Building2, roles: ['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ENVIRONMENTAL_OFFICER', 'ZONE_ADMIN'] },
      { to: '/app/wards', label: 'Ward Directory', icon: List, roles: ['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ENVIRONMENTAL_OFFICER', 'ZONE_ADMIN'] },
    ],
  },
  {
    group: 'INTELLIGENCE',
    items: [
      { to: '/app/alerts', label: 'Early Warnings', icon: ShieldAlert, roles: ['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ENVIRONMENTAL_OFFICER', 'ZONE_ADMIN', 'WARD_OFFICER', 'SCHOOL_ADMIN', 'HOSPITAL_ADMIN', 'BUILDING_ADMIN'] },
      { to: '/app/events', label: 'Environmental Events', icon: AlertTriangle, roles: ['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ENVIRONMENTAL_OFFICER', 'ZONE_ADMIN'] },
      { to: '/app/forecast', label: 'Forecasts', icon: TrendingUp, roles: ['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ENVIRONMENTAL_OFFICER', 'ZONE_ADMIN', 'RESEARCHER'] },
      { to: '/app/air-quality/history', label: 'Historical Analysis', icon: History, roles: ['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ENVIRONMENTAL_OFFICER', 'WARD_OFFICER', 'SCHOOL_ADMIN', 'HOSPITAL_ADMIN', 'BUILDING_ADMIN', 'RESEARCHER'] },
    ],
  },
  {
    group: 'OPERATIONS',
    items: [
      { to: '/app/sensors', label: 'Sensor Network', icon: Radio, roles: ['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ENVIRONMENTAL_OFFICER', 'ZONE_ADMIN', 'WARD_OFFICER', 'SCHOOL_ADMIN', 'HOSPITAL_ADMIN', 'BUILDING_ADMIN', 'SENSOR_OPERATOR'] },
      { to: '/app/interventions', label: 'Interventions', icon: ClipboardCheck, roles: ['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ENVIRONMENTAL_OFFICER', 'WARD_OFFICER'] },
      { to: '/app/reports', label: 'Reports', icon: FileText, roles: ['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ENVIRONMENTAL_OFFICER', 'ZONE_ADMIN', 'WARD_OFFICER', 'SCHOOL_ADMIN', 'HOSPITAL_ADMIN', 'BUILDING_ADMIN', 'RESEARCHER'] },
      { to: '/app/analytics', label: 'Analytics', icon: BarChart3, roles: ['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ENVIRONMENTAL_OFFICER', 'RESEARCHER'] },
    ],
  },
  {
    group: 'SYSTEM',
    items: [
      { to: '/app/users', label: 'Users & Organisations', icon: Users, roles: ['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN'] },
      { to: '/app/data-sources', label: 'Data Sources', icon: Database, roles: ['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN'] },
      { to: '/app/settings', label: 'Configuration', icon: Settings, roles: ['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN'] },
    ],
  },
];

export function Layout() {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    activeCityId,
    activeUserId,
    activeRole,
    currentUser,
    isCookieAuthenticated,
    sidebarCollapsed,
    wsStatus,
    wsDataStatus,
    setActiveCityId,
    setActiveUser,
    setAuthenticatedSession,
    clearAuthenticatedSession,
    toggleSidebar,
    setWsState,
  } = useAppStore();

  const meQuery = useQuery({
    queryKey: ['auth-me', activeUserId, isCookieAuthenticated],
    queryFn: () => apiFetch<{ user: UserAccount; permissions: Permission[]; defaultRoute: string }>('/auth/me'),
    retry: false,
  });

  useEffect(() => {
    if (meQuery.data?.user) {
      setAuthenticatedSession(meQuery.data.user, meQuery.data.permissions, isCookieAuthenticated);
    }
  }, [meQuery.data, setAuthenticatedSession, isCookieAuthenticated]);

  const handleLogout = async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    clearAuthenticatedSession();
    navigate('/login');
  };

  const scopeBadgeText = currentUser
    ? isBuildingScopedRole(activeRole)
      ? currentUser.organisationName ?? currentUser.assignedBuildingId ?? 'Assigned Facility'
      : isWardScopedRole(activeRole)
      ? currentUser.assignedWardId?.toUpperCase() ?? 'Assigned Ward'
      : isZoneScopedRole(activeRole)
      ? currentUser.assignedZoneLabel ?? 'Assigned Zone'
      : activeRole === 'PLATFORM_SUPER_ADMIN'
      ? 'Platform Operations'
      : 'Delhi NCT'
    : 'Delhi NCT';

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [clockText, setClockText] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const citiesQuery = useQuery({
    queryKey: ['cities'],
    queryFn: () => apiFetch<{ cities: Array<{ id: string; name: string; timezone: string; isDemoCity: boolean; demoDisclaimer: string }> }>('/cities'),
  });

  const usersQuery = useQuery({
    queryKey: ['auth-users'],
    queryFn: () => apiFetch<{ users: Array<{ id: string; name: string; role: UserRole; email: string }> }>('/auth/users'),
  });

  const alertsQuery = useQuery({
    queryKey: ['top-alerts', activeCityId, activeUserId],
    queryFn: () => apiFetch<{ alerts: Array<any> }>(`/alerts?cityId=${activeCityId}&status=OPEN`),
  });

  const searchQuery = useQuery({
    queryKey: ['global-search', searchText, activeCityId],
    queryFn: () => apiFetch<{ results: Array<any> }>(`/search?q=${encodeURIComponent(searchText)}&cityId=${activeCityId}`),
    enabled: searchOpen && searchText.trim().length > 1,
  });

  const activeCity = citiesQuery.data?.cities.find((c) => c.id === activeCityId) ?? citiesQuery.data?.cities[0];

  // Clock in city timezone
  useEffect(() => {
    const updateClock = () => {
      try {
        const tz = activeCity?.timezone || 'UTC';
        setClockText(
          new Intl.DateTimeFormat('en-GB', {
            timeZone: tz,
            year: 'numeric',
            month: 'short',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
          }).format(new Date()) + ` (${tz})`
        );
      } catch {
        setClockText(new Date().toISOString().slice(0, 19).replace('T', ' ') + ' UTC');
      }
    };
    updateClock();
    const id = setInterval(updateClock, 1000);
    return () => clearInterval(id);
  }, [activeCity?.timezone]);

  // Ctrl+K shortcut for global search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setAlertsOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // WebSocket stream connection (strictly honors simulated vs live status)
  useEffect(() => {
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const wsUrl = import.meta.env.VITE_WS_URL || `${proto}://${window.location.host}/ws`;
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(wsUrl);
      ws.onopen = () => setWsState('CONNECTED');
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data) as { dataStatus?: string; timestamp?: string };
          setWsState('CONNECTED', msg.dataStatus, msg.timestamp);
        } catch {
          // ignore
        }
      };
      ws.onclose = () => setWsState('DISCONNECTED');
    } catch {
      setWsState('DISCONNECTED');
    }
    return () => ws?.close();
  }, [setWsState]);

  const openAlertsCount = alertsQuery.data?.alerts.length ?? 0;

  return (
    <div className="min-h-screen flex flex-col bg-kulo-canvas text-kulo-ink">
      <a
        href="#main-workspace"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[2000] focus:px-3 focus:py-1.5 focus:bg-kulo-navy focus:text-white focus:text-xs focus:rounded-sm"
      >
        Skip to main workspace
      </a>
      {/* Persistent Global Demo Indicator — Never Hidden */}
      {activeCity?.isDemoCity !== false && (
        <div className="bg-amber-950 text-amber-100 px-4 py-1 text-[11px] flex flex-wrap items-center justify-between gap-2 border-b border-amber-800 no-print">
          <div className="flex items-center gap-2 font-medium">
            <FlaskConical className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className="font-mono font-bold tracking-wide text-amber-200">DEMO DATA — NOT LIVE MEASUREMENTS</span>
            <span className="hidden sm:inline text-amber-200/80">
              | Authentic Delhi ward GIS paired with simulated demo telemetry prior to physical KULO sensor deployment.
            </span>
          </div>
          <span className="font-mono text-[10px] text-amber-300">
            Weather feed: Open-Meteo (if online) · Hardware MQTT/OpenAQ/CPCB: UNAVAILABLE
          </span>
        </div>
      )}

      {/* Compact Enterprise Command Header */}
      <header className="h-11 bg-[#0B2239] text-slate-100 border-b border-slate-800 px-3 flex items-center justify-between gap-3 sticky top-0 z-30 no-print">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="lg:hidden p-1.5 rounded-sm border border-slate-700 hover:bg-slate-800 text-slate-200"
            aria-label="Toggle navigation menu"
          >
            <Menu className="w-4 h-4" />
          </button>
          <button
            onClick={toggleSidebar}
            className="hidden lg:inline-flex p-1.5 rounded-sm border border-slate-700 hover:bg-slate-800 text-slate-300"
            aria-label="Collapse sidebar"
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <Menu className="w-3.5 h-3.5" />
          </button>

          <Link to="/" className="flex items-center gap-2 hover:opacity-90" title="Return to public landing page">
            <div className="w-6 h-6 bg-teal-600 text-white rounded-sm flex items-center justify-center font-mono font-bold text-xs tracking-tighter border border-teal-400/50">
              K
            </div>
            <div className="leading-tight">
              <div className="text-xs font-bold tracking-wider text-white">KULO INTELLIGENCE</div>
              <div className="text-[10px] text-slate-400 hidden sm:block">Environmental Operations &amp; GIS Command</div>
            </div>
          </Link>

          <div className="h-5 w-px bg-slate-700 mx-1 hidden md:block" />

          {/* City Selector (locked for restricted geographic scopes) */}
          <select
            aria-label="Select city"
            disabled={!isCityWideRole(activeRole)}
            value={activeCityId}
            onChange={(e) => setActiveCityId(e.target.value)}
            className="text-xs font-medium bg-[#133252] border border-slate-700 rounded-sm px-2 py-1 text-slate-100 max-w-[180px] truncate outline-none disabled:opacity-75"
          >
            {(citiesQuery.data?.cities ?? [{ id: 'city-delhi', name: 'Delhi (NCT)' }]).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <span className="hidden lg:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm bg-[#133252] border border-slate-700 text-[11px] font-mono text-teal-200 truncate max-w-[260px]">
            <span>{scopeBadgeText}</span>
            <span className="text-slate-500">|</span>
            <span className="text-slate-300">{ROLE_LABELS[activeRole]}</span>
          </span>

          <span className="hidden xl:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm bg-slate-800/80 border border-slate-700 font-mono text-[10px] text-teal-300">
            <span className={`w-1.5 h-1.5 rounded-full ${wsStatus === 'CONNECTED' ? 'bg-teal-400' : 'bg-amber-400'}`} />
            {wsStatus === 'CONNECTED' ? 'STREAM OK' : 'RECONNECTING'}
          </span>
        </div>

        {/* Center/Right Controls */}
        <div className="flex items-center gap-2">
          <div className="hidden xl:flex items-center gap-1.5 text-[10px] font-mono tabular-nums text-slate-300 bg-[#133252] px-2 py-1 border border-slate-700 rounded-sm">
            <span>{clockText}</span>
          </div>

          <div className="hidden md:flex items-center gap-1.5">
            <DataStatusBadge status={wsStatus === 'CONNECTED' ? wsDataStatus : 'UNAVAILABLE'} compact />
          </div>

          <button
            onClick={() => setSearchOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-slate-700 rounded-sm bg-[#133252] hover:bg-slate-800 text-xs text-slate-200"
          >
            <Search className="w-3.5 h-3.5 text-teal-300" />
            <span className="hidden sm:inline">Search</span>
            <kbd className="hidden md:inline font-mono text-[10px] px-1 bg-[#0B2239] border border-slate-700 rounded-sm text-slate-300">Ctrl+K</kbd>
          </button>

          {/* Notifications */}
          <div className="relative">
            <button
              onClick={() => setAlertsOpen((v) => !v)}
              aria-label="Open alerts notifications"
              className="relative p-1.5 border border-slate-700 rounded-sm bg-[#133252] hover:bg-slate-800 text-slate-200"
            >
              <Bell className="w-4 h-4" />
              {openAlertsCount > 0 && (
                <span className="absolute -top-1 -right-1 px-1 min-w-[16px] h-4 bg-red-600 text-white font-mono text-[10px] font-bold rounded-full flex items-center justify-center">
                  {openAlertsCount}
                </span>
              )}
            </button>

            {alertsOpen && (
              <div className="absolute right-0 mt-1.5 w-80 bg-white text-slate-900 border border-[#D8E0E8] rounded-sm shadow-xl z-50">
                <div className="px-3 py-2 border-b border-[#D8E0E8] bg-slate-50 flex items-center justify-between text-xs font-semibold">
                  <span>Open Alerts ({openAlertsCount})</span>
                  <button
                    onClick={() => {
                      setAlertsOpen(false);
                      navigate('/app/alerts');
                    }}
                    className="text-teal-700 hover:underline text-[11px]"
                  >
                    Early Warnings
                  </button>
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                  {(alertsQuery.data?.alerts ?? []).slice(0, 6).map((a) => (
                    <div key={a.id} className="p-2.5 text-xs hover:bg-slate-50">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-800 truncate">{a.entityName}</span>
                        <span className="font-mono text-[10px] font-bold text-red-700">{a.severity}</span>
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5">{a.triggerRule}</div>
                    </div>
                  ))}
                  {openAlertsCount === 0 && <div className="p-4 text-xs text-slate-500 text-center">No open alerts</div>}
                </div>
              </div>
            )}
          </div>

          {/* Role / Profile Switcher + Sign Out */}
          {!isCookieAuthenticated && usersQuery.data?.users && usersQuery.data.users.length > 1 ? (
            <div className="flex items-center gap-1.5 border border-slate-700 rounded-sm px-2 py-1 bg-[#133252]">
              <UserCheck className="w-3.5 h-3.5 text-teal-300 shrink-0" />
              <select
                aria-label="Switch user role"
                value={activeUserId}
                onChange={(e) => {
                  const u = usersQuery.data?.users.find((x) => x.id === e.target.value);
                  if (u) {
                    setActiveUser({ id: u.id, role: u.role, name: u.name });
                    navigate(getDefaultRouteForRole(u.role));
                  }
                }}
                className="bg-transparent text-xs font-medium text-slate-100 outline-none max-w-[155px]"
              >
                {usersQuery.data.users.map((u) => (
                  <option key={u.id} value={u.id} className="text-slate-900 bg-white">
                    {ROLE_LABELS[u.role]} ({u.name.split(' ')[0]})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 border border-slate-700 rounded-sm px-2 py-1 bg-[#133252] text-xs text-slate-100">
              <UserCheck className="w-3.5 h-3.5 text-teal-300 shrink-0" />
              <span className="truncate max-w-[140px]">{currentUser?.name ?? ROLE_LABELS[activeRole]}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleLogout}
            title="Sign out / Switch login"
            className="inline-flex items-center gap-1 px-2 py-1 border border-slate-700 rounded-sm bg-[#133252] hover:bg-slate-800 text-xs text-slate-200"
          >
            <LogOut className="w-3.5 h-3.5 text-amber-300" />
            <span className="hidden md:inline">Sign Out</span>
          </button>
        </div>
      </header>

      {/* Main Body */}
      <div className="flex-1 flex min-h-0">
        {/* Grouped Collapsible Command Sidebar */}
        <aside
          className={`${
            mobileMenuOpen ? 'fixed inset-y-11 left-0 z-40 block' : 'hidden'
          } lg:block bg-[#0F2942] text-slate-200 border-r border-slate-800 shrink-0 transition-all duration-150 no-print overflow-y-auto ${
            sidebarCollapsed ? 'w-14' : 'w-56'
          }`}
        >
          <nav className="p-2 space-y-3" aria-label="Primary navigation">
            {NAV_GROUPS.map((grp) => {
              const visibleItems = grp.items.filter(
                (item) => !item.roles || item.roles.includes(activeRole)
              );
              if (visibleItems.length === 0) return null;
              return (
                <div key={grp.group} className="space-y-0.5">
                  {!sidebarCollapsed && (
                    <div className="px-2.5 pt-1 pb-0.5 text-[9.5px] font-bold tracking-widest text-slate-400 uppercase">
                      {grp.group}
                    </div>
                  )}
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    const is3dLink = item.to === '/app/map?view=3d';
                    const isMap2dLink = item.to === '/app/map';
                    const isView3dActive = new URLSearchParams(location.search).get('view') === '3d';
                    const customActive = is3dLink
                      ? location.pathname === '/app/map' && isView3dActive
                      : isMap2dLink
                      ? location.pathname === '/app/map' && !isView3dActive
                      : undefined;

                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.to === '/app'}
                        title={item.label}
                        onClick={() => setMobileMenuOpen(false)}
                        className={({ isActive }) => {
                          const active = customActive !== undefined ? customActive : isActive;
                          return `flex items-center gap-2.5 px-2.5 py-1.5 rounded-sm text-xs font-medium transition-colors ${
                            active
                              ? 'bg-teal-600/25 text-teal-200 border-l-2 border-teal-400 font-semibold'
                              : 'text-slate-300 hover:bg-slate-800/70 hover:text-white border-l-2 border-transparent'
                          }`;
                        }}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                      </NavLink>
                    );
                  })}
                </div>
              );
            })}
          </nav>

          {!sidebarCollapsed && (
            <div className="m-2 mt-3 p-2.5 border border-slate-700/80 rounded-sm bg-[#0B2239] text-[11px] text-slate-300 space-y-1">
              <div className="flex items-center justify-between font-semibold text-slate-200">
                <span>Role Scope</span>
                <Activity className="w-3 h-3 text-teal-400" />
              </div>
              <div className="font-mono text-[10px] text-teal-200">{ROLE_LABELS[activeRole]}</div>
              {activeRole === 'PUBLIC_USER' && (
                <div className="text-[10px] text-slate-400">Private buildings &amp; operator notes hidden.</div>
              )}
              <Link to="/" className="pt-1.5 mt-1.5 border-t border-slate-800 flex items-center gap-1 text-[10px] font-semibold text-teal-300 hover:underline">
                <ExternalLink className="w-3 h-3" />
                <span>Public Landing (/)</span>
              </Link>
            </div>
          )}
        </aside>

        {/* Workspace Content */}
        <main id="main-workspace" tabIndex={-1} className="flex-1 min-w-0 p-3.5 lg:p-4 overflow-x-hidden outline-none">
          <Outlet />
        </main>
      </div>

      {/* Global Search Modal */}
      {searchOpen && (
        <div className="fixed inset-0 z-[1100] bg-slate-900/40 flex items-start justify-center pt-20 px-4">
          <div className="w-full max-w-xl bg-white border border-kulo-border rounded-sm shadow-xl overflow-hidden">
            <div className="px-3 py-2.5 border-b border-kulo-border flex items-center gap-2">
              <Search className="w-4 h-4 text-slate-500" />
              <input
                autoFocus
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search wards, schools, hospitals, sensors, or events..."
                className="flex-1 text-xs outline-none text-slate-900"
              />
              <button onClick={() => setSearchOpen(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 text-xs">
              {searchText.trim().length <= 1 && (
                <div className="p-4 text-slate-500">Type at least 2 characters to search across city assets.</div>
              )}
              {searchQuery.isLoading && <div className="p-4 text-slate-500">Searching...</div>}
              {searchQuery.data?.results.map((r) => (
                <button
                  key={`${r.type}-${r.id}`}
                  onClick={() => {
                    setSearchOpen(false);
                    setSearchText('');
                    navigate(r.route);
                  }}
                  className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-semibold text-slate-800">{r.title}</div>
                    <div className="text-[11px] text-slate-500">{r.subtitle}</div>
                  </div>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 border border-kulo-border bg-slate-50 rounded-sm text-slate-700">
                    {r.type}
                  </span>
                </button>
              ))}
              {searchQuery.data && searchQuery.data.results.length === 0 && (
                <div className="p-4 text-slate-500">No matching wards, buildings, sensors, or events found.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Map / Entity Inspector Drawer */}
      <EntityDrawer />
    </div>
  );
}
