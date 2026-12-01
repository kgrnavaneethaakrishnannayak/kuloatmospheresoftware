import type { UserRole } from './types.js';

export type Permission =
  | 'MANAGE_PLATFORM'
  | 'MANAGE_ORGANISATIONS'
  | 'VIEW_CITY_OVERVIEW'
  | 'VIEW_ZONE_OVERVIEW'
  | 'VIEW_WARD_OVERVIEW'
  | 'VIEW_BUILDING_OVERVIEW'
  | 'VIEW_SENSOR_OPERATIONS'
  | 'VIEW_PUBLIC_MAP'
  | 'VIEW_WARDS'
  | 'VIEW_INDOOR_PUBLIC_SUMMARY'
  | 'VIEW_ALL_BUILDINGS_DETAIL'
  | 'VIEW_PRIVATE_OPERATOR_NOTES'
  | 'VIEW_SENSORS_NETWORK'
  | 'MANAGE_ALERTS'
  | 'MANAGE_EVENTS'
  | 'MANAGE_INTERVENTIONS'
  | 'EXPORT_DATA'
  | 'VIEW_REPORTS'
  | 'CONFIGURE_DATA_SOURCES'
  | 'CONFIGURE_CITY_ONBOARDING'
  | 'MANAGE_USERS';

export const ROLE_LABELS: Record<UserRole, string> = {
  PLATFORM_SUPER_ADMIN: 'Platform Super Admin',
  CITY_ADMIN: 'City Administrator',
  ZONE_ADMIN: 'Zone Administrator',
  ENVIRONMENTAL_OFFICER: 'Environmental Officer',
  WARD_OFFICER: 'Ward Administrator',
  SCHOOL_ADMIN: 'School Administrator',
  HOSPITAL_ADMIN: 'Hospital Administrator',
  BUILDING_ADMIN: 'Building Administrator',
  SENSOR_OPERATOR: 'Sensor Operator',
  RESEARCHER: 'Analyst / Researcher',
  PUBLIC_USER: 'Public User',
};

export const ROLE_DEFAULT_ROUTES: Record<UserRole, string> = {
  PLATFORM_SUPER_ADMIN: '/platform/dashboard',
  CITY_ADMIN: '/app/city-overview',
  ENVIRONMENTAL_OFFICER: '/app/city-overview',
  ZONE_ADMIN: '/app/zone-overview',
  WARD_OFFICER: '/app/ward-overview',
  SCHOOL_ADMIN: '/app/building-overview',
  HOSPITAL_ADMIN: '/app/building-overview',
  BUILDING_ADMIN: '/app/building-overview',
  SENSOR_OPERATOR: '/app/sensor-operations',
  RESEARCHER: '/app/analytics',
  PUBLIC_USER: '/public/dashboard',
};

const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  PLATFORM_SUPER_ADMIN: [
    'MANAGE_PLATFORM',
    'MANAGE_ORGANISATIONS',
    'VIEW_CITY_OVERVIEW',
    'VIEW_ZONE_OVERVIEW',
    'VIEW_WARD_OVERVIEW',
    'VIEW_BUILDING_OVERVIEW',
    'VIEW_SENSOR_OPERATIONS',
    'VIEW_PUBLIC_MAP',
    'VIEW_WARDS',
    'VIEW_INDOOR_PUBLIC_SUMMARY',
    'VIEW_ALL_BUILDINGS_DETAIL',
    'VIEW_PRIVATE_OPERATOR_NOTES',
    'VIEW_SENSORS_NETWORK',
    'MANAGE_ALERTS',
    'MANAGE_EVENTS',
    'MANAGE_INTERVENTIONS',
    'EXPORT_DATA',
    'VIEW_REPORTS',
    'CONFIGURE_DATA_SOURCES',
    'CONFIGURE_CITY_ONBOARDING',
    'MANAGE_USERS',
  ],
  CITY_ADMIN: [
    'MANAGE_ORGANISATIONS',
    'VIEW_CITY_OVERVIEW',
    'VIEW_ZONE_OVERVIEW',
    'VIEW_WARD_OVERVIEW',
    'VIEW_BUILDING_OVERVIEW',
    'VIEW_PUBLIC_MAP',
    'VIEW_WARDS',
    'VIEW_INDOOR_PUBLIC_SUMMARY',
    'VIEW_ALL_BUILDINGS_DETAIL',
    'VIEW_PRIVATE_OPERATOR_NOTES',
    'VIEW_SENSORS_NETWORK',
    'MANAGE_ALERTS',
    'MANAGE_EVENTS',
    'MANAGE_INTERVENTIONS',
    'EXPORT_DATA',
    'VIEW_REPORTS',
    'CONFIGURE_DATA_SOURCES',
    'CONFIGURE_CITY_ONBOARDING',
    'MANAGE_USERS',
  ],
  ZONE_ADMIN: [
    'VIEW_ZONE_OVERVIEW',
    'VIEW_WARD_OVERVIEW',
    'VIEW_PUBLIC_MAP',
    'VIEW_WARDS',
    'VIEW_INDOOR_PUBLIC_SUMMARY',
    'VIEW_PRIVATE_OPERATOR_NOTES',
    'VIEW_SENSORS_NETWORK',
    'MANAGE_ALERTS',
    'MANAGE_INTERVENTIONS',
    'VIEW_REPORTS',
  ],
  ENVIRONMENTAL_OFFICER: [
    'VIEW_CITY_OVERVIEW',
    'VIEW_PUBLIC_MAP',
    'VIEW_WARDS',
    'VIEW_INDOOR_PUBLIC_SUMMARY',
    'VIEW_ALL_BUILDINGS_DETAIL',
    'VIEW_PRIVATE_OPERATOR_NOTES',
    'VIEW_SENSORS_NETWORK',
    'MANAGE_ALERTS',
    'MANAGE_EVENTS',
    'MANAGE_INTERVENTIONS',
    'EXPORT_DATA',
    'VIEW_REPORTS',
  ],
  WARD_OFFICER: [
    'VIEW_WARD_OVERVIEW',
    'VIEW_PUBLIC_MAP',
    'VIEW_WARDS',
    'VIEW_INDOOR_PUBLIC_SUMMARY',
    'VIEW_PRIVATE_OPERATOR_NOTES',
    'VIEW_SENSORS_NETWORK',
    'MANAGE_ALERTS',
    'MANAGE_INTERVENTIONS',
    'VIEW_REPORTS',
  ],
  SCHOOL_ADMIN: [
    'VIEW_BUILDING_OVERVIEW',
    'VIEW_INDOOR_PUBLIC_SUMMARY',
    'VIEW_PRIVATE_OPERATOR_NOTES',
    'MANAGE_ALERTS',
    'VIEW_REPORTS',
  ],
  HOSPITAL_ADMIN: [
    'VIEW_BUILDING_OVERVIEW',
    'VIEW_INDOOR_PUBLIC_SUMMARY',
    'VIEW_PRIVATE_OPERATOR_NOTES',
    'MANAGE_ALERTS',
    'VIEW_REPORTS',
  ],
  BUILDING_ADMIN: [
    'VIEW_BUILDING_OVERVIEW',
    'VIEW_INDOOR_PUBLIC_SUMMARY',
    'VIEW_PRIVATE_OPERATOR_NOTES',
    'MANAGE_ALERTS',
    'VIEW_REPORTS',
  ],
  SENSOR_OPERATOR: [
    'VIEW_SENSOR_OPERATIONS',
    'VIEW_SENSORS_NETWORK',
    'VIEW_PRIVATE_OPERATOR_NOTES',
    'MANAGE_INTERVENTIONS',
  ],
  RESEARCHER: [
    'VIEW_PUBLIC_MAP',
    'VIEW_WARDS',
    'VIEW_INDOOR_PUBLIC_SUMMARY',
    'VIEW_SENSORS_NETWORK',
    'EXPORT_DATA',
    'VIEW_REPORTS',
  ],
  PUBLIC_USER: [
    'VIEW_PUBLIC_MAP',
    'VIEW_WARDS',
    'VIEW_INDOOR_PUBLIC_SUMMARY',
  ],
};

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function getRolePermissions(role: UserRole): Permission[] {
  return ROLE_PERMISSIONS[role] ?? [];
}

export function getDefaultRouteForRole(role: UserRole): string {
  return ROLE_DEFAULT_ROUTES[role] ?? '/app';
}

export function isBuildingScopedRole(role: UserRole): boolean {
  return role === 'SCHOOL_ADMIN' || role === 'HOSPITAL_ADMIN' || role === 'BUILDING_ADMIN';
}

export function isWardScopedRole(role: UserRole): boolean {
  return role === 'WARD_OFFICER';
}

export function isZoneScopedRole(role: UserRole): boolean {
  return role === 'ZONE_ADMIN';
}

export function isCityWideRole(role: UserRole): boolean {
  return role === 'PLATFORM_SUPER_ADMIN' || role === 'CITY_ADMIN' || role === 'ENVIRONMENTAL_OFFICER';
}
