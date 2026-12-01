import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { FastifyReply, FastifyRequest } from 'fastify';
import {
  getDefaultRouteForRole,
  hasPermission,
  isBuildingScopedRole,
  isCityWideRole,
  isWardScopedRole,
  isZoneScopedRole,
  type GeographicAssignment,
  type Permission,
  type UserAccount,
  type UserRole,
} from '@kulo/shared';

export const SESSION_COOKIE_NAME = 'kulo_session';

// Password hashing using Node's built-in scrypt KDF + per-user random salt
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt$')) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const [, salt, hexDigest] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hexDigest, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = decodeURIComponent(part.slice(idx + 1).trim());
    out[k] = v;
  }
  return out;
}

export function createSession(
  db: DatabaseSync,
  userId: string,
  options: { rememberMe?: boolean; ipAddress?: string; userAgent?: string } = {}
): { rawToken: string; expiresAt: string; sessionId: string } {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const ttlMs = options.rememberMe ? 7 * 24 * 3600000 : 24 * 3600000;
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();
  const sessionId = `ses-${crypto.randomUUID().slice(0, 12)}`;

  db.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, remember_me, expires_at, ip_address, user_agent, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    sessionId,
    userId,
    tokenHash,
    options.rememberMe ? 1 : 0,
    expiresAt,
    options.ipAddress ?? null,
    options.userAgent ?? null,
    new Date().toISOString()
  );

  return { rawToken, expiresAt, sessionId };
}

export function revokeSessionByToken(db: DatabaseSync, rawToken: string): void {
  const th = hashToken(rawToken);
  db.prepare('UPDATE sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL').run(
    new Date().toISOString(),
    th
  );
}

export function revokeAllUserSessions(db: DatabaseSync, userId: string): number {
  const res = db
    .prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
    .run(new Date().toISOString(), userId);
  return Number(res.changes ?? 0);
}

export function buildSessionCookie(rawToken: string, maxAgeSeconds: number, isSecure: boolean): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isSecure) parts.push('Secure');
  return parts.join('; ');
}

export function buildClearSessionCookie(): string {
  return `${SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
}

export function getUserById(db: DatabaseSync, id: string): UserAccount | null {
  const row = db
    .prepare(
      `SELECT u.*, o.name as organisation_name
       FROM users u
       LEFT JOIN organisations o ON u.organisation_id = o.id
       WHERE u.id = ?`
    )
    .get(id) as Record<string, unknown> | undefined;
  if (!row) return null;

  const assignmentsRows = db
    .prepare('SELECT * FROM geographic_assignments WHERE user_id = ? ORDER BY created_at ASC')
    .all(id) as Array<Record<string, unknown>>;

  const assignments: GeographicAssignment[] = assignmentsRows.map((a) => ({
    id: String(a.id),
    userId: String(a.user_id),
    scopeType: String(a.scope_type) as GeographicAssignment['scopeType'],
    scopeId: String(a.scope_id),
    accessLevel: String(a.access_level) as GeographicAssignment['accessLevel'],
    assignedBy: a.assigned_by ? String(a.assigned_by) : null,
    createdAt: String(a.created_at),
  }));

  const role = row.role as UserRole;
  const assignedSensorIds = assignments.filter((a) => a.scopeType === 'SENSOR').map((a) => a.scopeId);

  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    role,
    organisationId: row.organisation_id ? String(row.organisation_id) : null,
    organisationName: row.organisation_name ? String(row.organisation_name) : null,
    accountStatus: (row.account_status ? String(row.account_status) : 'ACTIVE') as UserAccount['accountStatus'],
    assignedCityId: String(row.assigned_city_id),
    assignedZoneLabel: row.assigned_zone_label ? String(row.assigned_zone_label) : null,
    assignedWardId: row.assigned_ward_id ? String(row.assigned_ward_id) : null,
    assignedBuildingId: row.assigned_building_id ? String(row.assigned_building_id) : null,
    assignedSensorIds,
    assignments,
    defaultRoute: getDefaultRouteForRole(role),
    lastLoginAt: row.last_login_at ? String(row.last_login_at) : null,
  };
}

export interface AuthResolution {
  user: UserAccount | null;
  errorCode?: 'UNAUTHORIZED' | 'ACCOUNT_SUSPENDED' | 'SESSION_REVOKED' | 'PENDING_ACTIVATION';
  errorMessage?: string;
}

export function resolveAuth(db: DatabaseSync, req: FastifyRequest): AuthResolution {
  const cookies = parseCookies(req.headers.cookie);
  const bearer = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7).trim() : null;
  const rawToken = bearer || cookies[SESSION_COOKIE_NAME] || null;

  if (rawToken) {
    const th = hashToken(rawToken);
    const ses = db.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(th) as Record<string, unknown> | undefined;
    if (!ses) {
      return { user: null, errorCode: 'UNAUTHORIZED', errorMessage: 'Invalid or expired session.' };
    }
    if (ses.revoked_at) {
      return { user: null, errorCode: 'SESSION_REVOKED', errorMessage: 'Session has been revoked.' };
    }
    if (Date.parse(String(ses.expires_at)) < Date.now()) {
      return { user: null, errorCode: 'UNAUTHORIZED', errorMessage: 'Session expired. Please sign in again.' };
    }
    const user = getUserById(db, String(ses.user_id));
    if (!user) {
      return { user: null, errorCode: 'UNAUTHORIZED', errorMessage: 'User account not found.' };
    }
    if (user.accountStatus === 'SUSPENDED') {
      return { user: null, errorCode: 'ACCOUNT_SUSPENDED', errorMessage: 'Account is suspended.' };
    }
    if (user.accountStatus === 'PENDING_ACTIVATION') {
      return { user: null, errorCode: 'PENDING_ACTIVATION', errorMessage: 'Account requires activation.' };
    }
    return { user };
  }

  // Dev-only demo header fallback (never allowed in production)
  const allowDevHeader = process.env.NODE_ENV !== 'production' && process.env.DEMO_MODE !== 'false';
  const demoUserId = req.headers['x-kulo-demo-user'];
  if (allowDevHeader && typeof demoUserId === 'string' && demoUserId.trim()) {
    const u = getUserById(db, demoUserId.trim());
    if (!u) {
      return { user: null, errorCode: 'UNAUTHORIZED', errorMessage: 'Unknown user.' };
    }
    if (u.accountStatus === 'SUSPENDED') {
      return { user: null, errorCode: 'ACCOUNT_SUSPENDED', errorMessage: 'Account is suspended.' };
    }
    return { user: u };
  }

  // In dev demo mode without explicit credentials/cookies, default to City Admin for backward-compatible local exploration
  if (allowDevHeader && process.env.REQUIRE_AUTH !== 'true') {
    const fallback = getUserById(db, 'usr-admin');
    if (fallback && fallback.accountStatus === 'ACTIVE') {
      return { user: fallback };
    }
  }

  return { user: null, errorCode: 'UNAUTHORIZED', errorMessage: 'Authentication required.' };
}

export function resolveRequestUser(db: DatabaseSync, req: FastifyRequest): UserAccount {
  const res = resolveAuth(db, req);
  if (res.user) return res.user;
  return {
    id: 'usr-anon',
    name: 'Unauthenticated',
    email: 'anon@kulo.local',
    role: 'PUBLIC_USER',
    accountStatus: 'ACTIVE',
    assignedCityId: 'city-delhi',
    assignedWardId: null,
    assignedBuildingId: null,
    assignedZoneLabel: null,
    assignedSensorIds: [],
    assignments: [],
    defaultRoute: '/login',
  };
}

export function requireAuthenticated(db: DatabaseSync) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const res = resolveAuth(db, req);
    if (!res.user) {
      return reply.code(res.errorCode === 'ACCOUNT_SUSPENDED' ? 403 : 401).send({
        error: res.errorCode ?? 'UNAUTHORIZED',
        message: res.errorMessage ?? 'Authentication required.',
      });
    }
  };
}

export function requirePermission(db: DatabaseSync, permission: Permission) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const res = resolveAuth(db, req);
    if (!res.user) {
      return reply.code(res.errorCode === 'ACCOUNT_SUSPENDED' ? 403 : 401).send({
        error: res.errorCode ?? 'UNAUTHORIZED',
        message: res.errorMessage ?? 'Authentication required.',
      });
    }
    if (!hasPermission(res.user.role, permission)) {
      return reply.code(403).send({
        error: 'FORBIDDEN',
        message: `Role ${res.user.role} lacks permission ${permission}.`,
      });
    }
  };
}

// =========================================================================
// Geographic Scope Enforcement (Server-Derived RBAC + ABAC Isolation)
// =========================================================================

export function getAuthorizedWardIds(db: DatabaseSync, user: UserAccount): string[] | null {
  if (user.role === 'PLATFORM_SUPER_ADMIN' || isCityWideRole(user.role) || user.role === 'PUBLIC_USER') {
    return null; // unrestricted within authorized city
  }
  if (isZoneScopedRole(user.role)) {
    const zones = new Set<string>();
    if (user.assignedZoneLabel) zones.add(user.assignedZoneLabel);
    for (const a of user.assignments ?? []) {
      if (a.scopeType === 'ZONE') zones.add(a.scopeId);
    }
    if (zones.size === 0) return [];
    const ph = Array.from(zones).map(() => '?').join(',');
    const rows = db
      .prepare(`SELECT id FROM wards WHERE city_id = ? AND zone_label IN (${ph})`)
      .all(user.assignedCityId, ...Array.from(zones)) as Array<{ id: string }>;
    return rows.map((r) => r.id);
  }
  if (isWardScopedRole(user.role) || user.role === 'RESEARCHER') {
    const ids = new Set<string>();
    if (user.assignedWardId) ids.add(user.assignedWardId);
    for (const a of user.assignments ?? []) {
      if (a.scopeType === 'WARD') ids.add(a.scopeId);
      if (a.scopeType === 'CITY' && user.role === 'RESEARCHER') return null;
    }
    return Array.from(ids);
  }
  if (isBuildingScopedRole(user.role)) {
    return []; // Building admins cannot query ward inventories
  }
  if (user.role === 'SENSOR_OPERATOR') {
    return [];
  }
  return [];
}

export function getAuthorizedBuildingIds(db: DatabaseSync, user: UserAccount): string[] | null {
  if (user.role === 'PLATFORM_SUPER_ADMIN' || isCityWideRole(user.role)) {
    return null;
  }
  if (isBuildingScopedRole(user.role)) {
    const ids = new Set<string>();
    if (user.assignedBuildingId) ids.add(user.assignedBuildingId);
    for (const a of user.assignments ?? []) {
      if (a.scopeType === 'BUILDING') ids.add(a.scopeId);
    }
    return Array.from(ids);
  }
  if (isZoneScopedRole(user.role) || isWardScopedRole(user.role)) {
    const wardIds = getAuthorizedWardIds(db, user);
    if (!wardIds || wardIds.length === 0) return [];
    const ph = wardIds.map(() => '?').join(',');
    const rows = db.prepare(`SELECT id FROM buildings WHERE ward_id IN (${ph})`).all(...wardIds) as Array<{ id: string }>;
    return rows.map((r) => r.id);
  }
  if (user.role === 'RESEARCHER') {
    const wardIds = getAuthorizedWardIds(db, user);
    if (wardIds === null) return null;
    if (wardIds.length === 0) return [];
    const ph = wardIds.map(() => '?').join(',');
    const rows = db.prepare(`SELECT id FROM buildings WHERE ward_id IN (${ph})`).all(...wardIds) as Array<{ id: string }>;
    return rows.map((r) => r.id);
  }
  if (user.role === 'PUBLIC_USER') {
    const rows = db.prepare('SELECT id FROM buildings WHERE city_id = ? AND is_public_access = 1').all(user.assignedCityId) as Array<{ id: string }>;
    return rows.map((r) => r.id);
  }
  return [];
}

export function getAuthorizedSensorIds(db: DatabaseSync, user: UserAccount): string[] | null {
  if (user.role === 'PLATFORM_SUPER_ADMIN' || isCityWideRole(user.role)) {
    return null;
  }
  if (user.role === 'SENSOR_OPERATOR') {
    const ids = new Set<string>(user.assignedSensorIds ?? []);
    for (const a of user.assignments ?? []) {
      if (a.scopeType === 'SENSOR') ids.add(a.scopeId);
    }
    return Array.from(ids);
  }
  if (isBuildingScopedRole(user.role)) {
    const bIds = getAuthorizedBuildingIds(db, user);
    if (!bIds || bIds.length === 0) return [];
    const ph = bIds.map(() => '?').join(',');
    const rows = db.prepare(`SELECT id FROM sensors WHERE building_id IN (${ph})`).all(...bIds) as Array<{ id: string }>;
    return rows.map((r) => r.id);
  }
  if (isZoneScopedRole(user.role) || isWardScopedRole(user.role) || user.role === 'RESEARCHER') {
    const wIds = getAuthorizedWardIds(db, user);
    if (wIds === null) return null;
    if (wIds.length === 0) return [];
    const ph = wIds.map(() => '?').join(',');
    const rows = db.prepare(`SELECT id FROM sensors WHERE ward_id IN (${ph})`).all(...wIds) as Array<{ id: string }>;
    return rows.map((r) => r.id);
  }
  if (user.role === 'PUBLIC_USER') {
    const rows = db
      .prepare("SELECT id FROM sensors WHERE city_id = ? AND environment_type = 'OUTDOOR'")
      .all(user.assignedCityId) as Array<{ id: string }>;
    return rows.map((r) => r.id);
  }
  return [];
}

export function canAccessWard(db: DatabaseSync, user: UserAccount, wardId: string): boolean {
  const allowed = getAuthorizedWardIds(db, user);
  if (allowed === null) return true;
  return allowed.includes(wardId);
}

export function canAccessBuilding(db: DatabaseSync, user: UserAccount, buildingId: string): boolean {
  const allowed = getAuthorizedBuildingIds(db, user);
  if (allowed === null) return true;
  return allowed.includes(buildingId);
}

export function canAccessSensor(db: DatabaseSync, user: UserAccount, sensorId: string): boolean {
  const allowed = getAuthorizedSensorIds(db, user);
  if (allowed === null) return true;
  return allowed.includes(sensorId);
}

export function canAccessCity(user: UserAccount, cityId: string): boolean {
  if (user.role === 'PLATFORM_SUPER_ADMIN') return true;
  return user.assignedCityId === cityId;
}

export function recordAudit(
  db: DatabaseSync,
  actor: UserAccount,
  action: string,
  targetType: string,
  targetId: string,
  details: string,
  options: { ipAddress?: string; outcome?: 'SUCCESS' | 'DENIED' } = {}
): void {
  db.prepare(
    `INSERT INTO audit_logs (id, actor_id, actor_role, action, target_type, target_id, details, ip_address, outcome, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    `aud-${crypto.randomUUID().slice(0, 8)}`,
    actor.id,
    actor.role,
    action,
    targetType,
    targetId,
    details,
    options.ipAddress ?? null,
    options.outcome ?? 'SUCCESS',
    new Date().toISOString()
  );
}
