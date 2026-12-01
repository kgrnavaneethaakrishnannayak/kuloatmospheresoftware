import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { getDefaultRouteForRole, getRolePermissions, type ScopeType, type UserRole } from '@kulo/shared';
import type { ConnectorEnvConfig } from '../services/dataConnectors.js';
import {
  buildClearSessionCookie,
  buildSessionCookie,
  createSession,
  getUserById,
  hashPassword,
  hashToken,
  parseCookies,
  recordAudit,
  requirePermission,
  resolveAuth,
  revokeAllUserSessions,
  revokeSessionByToken,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from '../services/auth.js';

const VALID_ROLES = [
  'PLATFORM_SUPER_ADMIN',
  'CITY_ADMIN',
  'ZONE_ADMIN',
  'ENVIRONMENTAL_OFFICER',
  'WARD_OFFICER',
  'SCHOOL_ADMIN',
  'HOSPITAL_ADMIN',
  'BUILDING_ADMIN',
  'SENSOR_OPERATOR',
  'RESEARCHER',
  'PUBLIC_USER',
] as const;

export function registerAuthAndUserRoutes(app: FastifyInstance, db: DatabaseSync, env: ConnectorEnvConfig): void {
  const isDevDemo = process.env.NODE_ENV !== 'production' && env.demoMode;

  app.get('/api/auth/users', async (req, reply) => {
    const auth = resolveAuth(db, req);
    if (!auth.user) return reply.code(401).send({ error: 'UNAUTHORIZED', message: 'Sign in required.' });
    // Public/restricted roles only see their own identity; admins see role-scoped directory
    if (!['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN'].includes(auth.user.role)) {
      return { users: [auth.user] };
    }
    const sql =
      auth.user.role === 'PLATFORM_SUPER_ADMIN'
        ? 'SELECT id FROM users ORDER BY created_at ASC, id ASC'
        : "SELECT id FROM users WHERE assigned_city_id = ? AND role != 'PLATFORM_SUPER_ADMIN' ORDER BY created_at ASC, id ASC";
    const rows = (
      auth.user.role === 'PLATFORM_SUPER_ADMIN'
        ? db.prepare(sql).all()
        : db.prepare(sql).all(auth.user.assignedCityId)
    ) as Array<{ id: string }>;
    return { users: rows.map((r) => getUserById(db, r.id)).filter(Boolean) };
  });

  app.get('/api/auth/me', async (req, reply) => {
    const auth = resolveAuth(db, req);
    if (!auth.user) {
      return reply.code(auth.errorCode === 'ACCOUNT_SUSPENDED' ? 403 : 401).send({
        error: auth.errorCode ?? 'UNAUTHORIZED',
        message: auth.errorMessage ?? 'Authentication required.',
      });
    }
    return {
      user: auth.user,
      permissions: getRolePermissions(auth.user.role),
      defaultRoute: getDefaultRouteForRole(auth.user.role),
      demoAccountsEnabled: isDevDemo,
    };
  });

  app.get('/api/auth/dev-accounts', async () => {
    if (!isDevDemo) {
      return { enabled: false, accounts: [] };
    }
    const rows = db
      .prepare("SELECT id, name, email, role, assigned_city_id, assigned_zone_label, assigned_ward_id, assigned_building_id FROM users WHERE account_status = 'ACTIVE' ORDER BY id ASC")
      .all() as Array<Record<string, unknown>>;
    return {
      enabled: true,
      testPasswordHint: process.env.DEV_TEST_PASSWORD || 'KuloDev#2026!',
      accounts: rows.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        email: String(r.email),
        role: String(r.role),
        assignedCityId: String(r.assigned_city_id),
        assignedZoneLabel: r.assigned_zone_label ? String(r.assigned_zone_label) : null,
        assignedWardId: r.assigned_ward_id ? String(r.assigned_ward_id) : null,
        assignedBuildingId: r.assigned_building_id ? String(r.assigned_building_id) : null,
      })),
    };
  });

  app.post('/api/auth/login', async (req, reply) => {
    const schema = z.object({
      email: z.string().min(1).optional(),
      password: z.string().min(1).optional(),
      userId: z.string().min(1).optional(), // dev-only quick-login compatibility
      rememberMe: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'INVALID_BODY', details: parsed.error.flatten() });
    }

    const ipAddress = req.ip;
    const userAgent = String(req.headers['user-agent'] ?? '');

    // Brute-force attempt monitoring (max 5 failed attempts in 10 minutes per email)
    if (parsed.data.email) {
      const emailKey = parsed.data.email.trim().toLowerCase();
      const since10m = new Date(Date.now() - 10 * 60000).toISOString();
      const fails = (
        db
          .prepare('SELECT COUNT(*) as c FROM login_attempts WHERE email = ? AND success = 0 AND created_at >= ?')
          .get(emailKey, since10m) as { c: number }
      ).c;
      if (fails >= 5) {
        return reply.code(429).send({
          error: 'TOO_MANY_ATTEMPTS',
          message: 'Account temporarily locked after 5 failed login attempts. Try again in 10 minutes.',
        });
      }
    }

    let userRow: Record<string, unknown> | undefined;
    if (parsed.data.email && parsed.data.password) {
      const emailNorm = parsed.data.email.trim().toLowerCase();
      userRow = db.prepare('SELECT * FROM users WHERE lower(email) = ?').get(emailNorm) as Record<string, unknown> | undefined;

      if (!userRow || !verifyPassword(parsed.data.password, userRow.password_hash as string | null)) {
        db.prepare('INSERT INTO login_attempts (id, email, ip_address, success, reason, created_at) VALUES (?, ?, ?, 0, ?, ?)').run(
          `la-${crypto.randomUUID().slice(0, 10)}`,
          emailNorm,
          ipAddress,
          userRow ? 'INVALID_PASSWORD' : 'UNKNOWN_EMAIL',
          new Date().toISOString()
        );
        return reply.code(401).send({ error: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' });
      }
    } else if (isDevDemo && parsed.data.userId) {
      userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(parsed.data.userId) as Record<string, unknown> | undefined;
      if (!userRow) return reply.code(404).send({ error: 'NOT_FOUND', message: 'User not found.' });
    } else {
      return reply.code(400).send({ error: 'CREDENTIALS_REQUIRED', message: 'Email and password are required.' });
    }

    if (String(userRow.account_status ?? 'ACTIVE') === 'SUSPENDED') {
      return reply.code(403).send({ error: 'ACCOUNT_SUSPENDED', message: 'This account has been suspended by an administrator.' });
    }
    if (String(userRow.account_status ?? 'ACTIVE') === 'PENDING_ACTIVATION') {
      return reply.code(403).send({ error: 'PENDING_ACTIVATION', message: 'Account activation is required before signing in.' });
    }

    const userId = String(userRow.id);
    const nowIso = new Date().toISOString();
    db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(nowIso, userId);
    db.prepare('INSERT INTO login_attempts (id, email, ip_address, success, reason, created_at) VALUES (?, ?, ?, 1, ?, ?)').run(
      `la-${crypto.randomUUID().slice(0, 10)}`,
      String(userRow.email).toLowerCase(),
      ipAddress,
      'OK',
      nowIso
    );

    const ses = createSession(db, userId, {
      rememberMe: Boolean(parsed.data.rememberMe),
      ipAddress,
      userAgent,
    });

    const user = getUserById(db, userId)!;
    recordAudit(db, user, 'LOGIN', 'SESSION', ses.sessionId, `Role=${user.role}`, { ipAddress });

    const maxAge = parsed.data.rememberMe ? 7 * 24 * 3600 : 24 * 3600;
    const isSecure = req.protocol === 'https';
    reply.header('Set-Cookie', buildSessionCookie(ses.rawToken, maxAge, isSecure));

    return {
      token: ses.rawToken,
      expiresAt: ses.expiresAt,
      user,
      permissions: getRolePermissions(user.role),
      defaultRoute: getDefaultRouteForRole(user.role),
    };
  });

  app.post('/api/auth/logout', async (req, reply) => {
    const auth = resolveAuth(db, req);
    const cookies = parseCookies(req.headers.cookie);
    const bearer = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7).trim() : null;
    const rawToken = bearer || cookies[SESSION_COOKIE_NAME];
    if (rawToken) revokeSessionByToken(db, rawToken);
    if (auth.user) {
      recordAudit(db, auth.user, 'LOGOUT', 'SESSION', auth.user.id, 'User signed out', { ipAddress: req.ip });
    }
    reply.header('Set-Cookie', buildClearSessionCookie());
    return { loggedOut: true };
  });

  app.post('/api/auth/forgot-password', async (req, reply) => {
    const parsed = z.object({ email: z.string().email() }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'INVALID_EMAIL' });
    const emailNorm = parsed.data.email.trim().toLowerCase();
    const u = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(emailNorm) as { id: string } | undefined;
    if (!u) {
      // Non-disclosing response
      return { requested: true, message: 'If an account matches that email, a single-use reset token has been generated.' };
    }
    const rawToken = crypto.randomBytes(24).toString('base64url');
    const exp = new Date(Date.now() + 30 * 60000).toISOString();
    db.prepare(
      'INSERT INTO auth_tokens (id, user_id, token_type, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(`tok-${crypto.randomUUID().slice(0, 10)}`, u.id, 'PASSWORD_RESET', hashToken(rawToken), exp, new Date().toISOString());

    return {
      requested: true,
      message: 'Single-use password reset token generated (valid 30 minutes).',
      // Only return token directly in non-production dev mode when SMTP is unconfigured
      ...(isDevDemo ? { devResetToken: rawToken } : {}),
    };
  });

  app.post('/api/auth/reset-password', async (req, reply) => {
    const parsed = z
      .object({
        token: z.string().min(8),
        newPassword: z.string().min(8),
      })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'INVALID_BODY', details: parsed.error.flatten() });

    const th = hashToken(parsed.data.token.trim());
    const tok = db
      .prepare("SELECT * FROM auth_tokens WHERE token_hash = ? AND token_type = 'PASSWORD_RESET' AND used_at IS NULL")
      .get(th) as Record<string, unknown> | undefined;
    if (!tok || Date.parse(String(tok.expires_at)) < Date.now()) {
      return reply.code(400).send({ error: 'INVALID_OR_EXPIRED_TOKEN', message: 'Reset token is invalid or expired.' });
    }

    const userId = String(tok.user_id);
    const nowIso = new Date().toISOString();
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(parsed.data.newPassword), userId);
    db.prepare('UPDATE auth_tokens SET used_at = ? WHERE id = ?').run(nowIso, String(tok.id));
    revokeAllUserSessions(db, userId);
    const u = getUserById(db, userId);
    if (u) recordAudit(db, u, 'PASSWORD_RESET', 'USER', userId, 'Single-use reset token consumed', { ipAddress: req.ip });

    return { reset: true };
  });

  app.post('/api/auth/activate', async (req, reply) => {
    const parsed = z
      .object({
        token: z.string().min(8),
        password: z.string().min(8),
      })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'INVALID_BODY', details: parsed.error.flatten() });

    const th = hashToken(parsed.data.token.trim());
    const tok = db
      .prepare("SELECT * FROM auth_tokens WHERE token_hash = ? AND token_type = 'ACTIVATION' AND used_at IS NULL")
      .get(th) as Record<string, unknown> | undefined;
    if (!tok || Date.parse(String(tok.expires_at)) < Date.now()) {
      return reply.code(400).send({ error: 'INVALID_OR_EXPIRED_TOKEN', message: 'Activation token is invalid or expired.' });
    }

    const userId = String(tok.user_id);
    const nowIso = new Date().toISOString();
    db.prepare("UPDATE users SET password_hash = ?, account_status = 'ACTIVE' WHERE id = ?").run(
      hashPassword(parsed.data.password),
      userId
    );
    db.prepare('UPDATE auth_tokens SET used_at = ? WHERE id = ?').run(nowIso, String(tok.id));
    const u = getUserById(db, userId);
    if (u) recordAudit(db, u, 'ACTIVATE_ACCOUNT', 'USER', userId, 'Account activated', { ipAddress: req.ip });
    return { activated: true };
  });

  // =========================================================================
  // USER MANAGEMENT (/api/users) — Hierarchy-Enforced
  // =========================================================================

  app.get('/api/users', { preHandler: requirePermission(db, 'MANAGE_USERS') }, async (req) => {
    const actor = resolveAuth(db, req).user!;
    const sql =
      actor.role === 'PLATFORM_SUPER_ADMIN'
        ? 'SELECT id FROM users ORDER BY created_at DESC, id ASC'
        : "SELECT id FROM users WHERE assigned_city_id = ? AND role != 'PLATFORM_SUPER_ADMIN' ORDER BY created_at DESC, id ASC";
    const rows = (
      actor.role === 'PLATFORM_SUPER_ADMIN'
        ? db.prepare(sql).all()
        : db.prepare(sql).all(actor.assignedCityId)
    ) as Array<{ id: string }>;
    return { users: rows.map((r) => getUserById(db, r.id)).filter(Boolean) };
  });

  app.post('/api/users', { preHandler: requirePermission(db, 'MANAGE_USERS') }, async (req, reply) => {
    const actor = resolveAuth(db, req).user!;
    const schema = z.object({
      name: z.string().min(2),
      email: z.string().email(),
      password: z.string().min(8).optional(),
      role: z.enum(VALID_ROLES),
      organisationId: z.string().nullable().optional(),
      assignedCityId: z.string().default('city-delhi'),
      assignedZoneLabel: z.string().nullable().optional(),
      assignedWardId: z.string().nullable().optional(),
      assignedBuildingId: z.string().nullable().optional(),
      assignedSensorIds: z.array(z.string()).optional(),
      sendActivation: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'INVALID_BODY', details: parsed.error.flatten() });

    const d = parsed.data;
    if (d.role === 'PLATFORM_SUPER_ADMIN' && actor.role !== 'PLATFORM_SUPER_ADMIN') {
      recordAudit(db, actor, 'CREATE_USER_DENIED', 'USER', d.email, 'City admin attempted to create PLATFORM_SUPER_ADMIN', {
        ipAddress: req.ip,
        outcome: 'DENIED',
      });
      return reply.code(403).send({ error: 'FORBIDDEN', message: 'Only Platform Super Admins can create Platform Super Admin accounts.' });
    }
    if (actor.role !== 'PLATFORM_SUPER_ADMIN' && d.assignedCityId !== actor.assignedCityId) {
      return reply.code(403).send({ error: 'FORBIDDEN', message: 'Cannot create users outside your assigned city.' });
    }

    const emailNorm = d.email.trim().toLowerCase();
    const exists = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(emailNorm);
    if (exists) return reply.code(409).send({ error: 'EMAIL_EXISTS', message: 'Email already registered.' });

    const newId = `usr-${crypto.randomUUID().slice(0, 8)}`;
    const nowIso = new Date().toISOString();
    const status = d.sendActivation || !d.password ? 'PENDING_ACTIVATION' : 'ACTIVE';
    const pwHash = d.password ? hashPassword(d.password) : null;

    db.prepare(
      `INSERT INTO users (
        id, name, email, password_hash, role, organisation_id, account_status,
        assigned_city_id, assigned_zone_label, assigned_ward_id, assigned_building_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId,
      d.name.trim(),
      emailNorm,
      pwHash,
      d.role,
      d.organisationId ?? null,
      status,
      d.assignedCityId,
      d.assignedZoneLabel ?? null,
      d.assignedWardId ?? null,
      d.assignedBuildingId ?? null,
      nowIso
    );

    const insertGeo = db.prepare(
      'INSERT INTO geographic_assignments (id, user_id, scope_type, scope_id, access_level, assigned_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    const addScope = (st: ScopeType, sid: string) =>
      insertGeo.run(`ga-${crypto.randomUUID().slice(0, 10)}`, newId, st, sid, 'ADMIN', actor.id, nowIso);

    if (d.role === 'PLATFORM_SUPER_ADMIN') addScope('PLATFORM', 'ALL');
    else if (d.assignedBuildingId) addScope('BUILDING', d.assignedBuildingId);
    else if (d.assignedWardId) addScope('WARD', d.assignedWardId);
    else if (d.assignedZoneLabel) addScope('ZONE', d.assignedZoneLabel);
    else addScope('CITY', d.assignedCityId);
    for (const sid of d.assignedSensorIds ?? []) addScope('SENSOR', sid);

    let activationToken: string | undefined;
    if (status === 'PENDING_ACTIVATION') {
      activationToken = crypto.randomBytes(24).toString('base64url');
      db.prepare(
        'INSERT INTO auth_tokens (id, user_id, token_type, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(
        `tok-${crypto.randomUUID().slice(0, 10)}`,
        newId,
        'ACTIVATION',
        hashToken(activationToken),
        new Date(Date.now() + 72 * 3600000).toISOString(),
        nowIso
      );
    }

    recordAudit(db, actor, 'CREATE_USER', 'USER', newId, `Role=${d.role}, Email=${emailNorm}`, { ipAddress: req.ip });
    return reply.code(201).send({
      user: getUserById(db, newId),
      ...(isDevDemo && activationToken ? { devActivationToken: activationToken } : {}),
    });
  });

  app.patch('/api/users/:userId', { preHandler: requirePermission(db, 'MANAGE_USERS') }, async (req, reply) => {
    const actor = resolveAuth(db, req).user!;
    const { userId } = req.params as { userId: string };
    const target = getUserById(db, userId);
    if (!target) return reply.code(404).send({ error: 'NOT_FOUND', message: 'User not found.' });

    if (target.role === 'PLATFORM_SUPER_ADMIN' && actor.role !== 'PLATFORM_SUPER_ADMIN') {
      return reply.code(403).send({ error: 'FORBIDDEN', message: 'Cannot modify Platform Super Admin.' });
    }
    if (actor.role !== 'PLATFORM_SUPER_ADMIN' && target.assignedCityId !== actor.assignedCityId) {
      return reply.code(403).send({ error: 'FORBIDDEN', message: 'User belongs to another city.' });
    }

    const schema = z.object({
      name: z.string().min(2).optional(),
      role: z.enum(VALID_ROLES).optional(),
      accountStatus: z.enum(['ACTIVE', 'SUSPENDED', 'PENDING_ACTIVATION']).optional(),
      organisationId: z.string().nullable().optional(),
      assignedCityId: z.string().optional(),
      assignedZoneLabel: z.string().nullable().optional(),
      assignedWardId: z.string().nullable().optional(),
      assignedBuildingId: z.string().nullable().optional(),
      assignedSensorIds: z.array(z.string()).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'INVALID_BODY', details: parsed.error.flatten() });

    const d = parsed.data;
    if (d.role === 'PLATFORM_SUPER_ADMIN' && actor.role !== 'PLATFORM_SUPER_ADMIN') {
      return reply.code(403).send({ error: 'FORBIDDEN', message: 'Cannot promote user to PLATFORM_SUPER_ADMIN.' });
    }

    const nextRole = (d.role ?? target.role) as UserRole;
    const nextStatus = d.accountStatus ?? target.accountStatus ?? 'ACTIVE';
    const nextCity = d.assignedCityId ?? target.assignedCityId;
    const nextZone = d.assignedZoneLabel !== undefined ? d.assignedZoneLabel : (target.assignedZoneLabel ?? null);
    const nextWard = d.assignedWardId !== undefined ? d.assignedWardId : target.assignedWardId;
    const nextBldg = d.assignedBuildingId !== undefined ? d.assignedBuildingId : target.assignedBuildingId;
    const nextOrg = d.organisationId !== undefined ? d.organisationId : (target.organisationId ?? null);

    db.prepare(
      `UPDATE users SET
        name = ?, role = ?, account_status = ?, organisation_id = ?,
        assigned_city_id = ?, assigned_zone_label = ?, assigned_ward_id = ?, assigned_building_id = ?
       WHERE id = ?`
    ).run(d.name ?? target.name, nextRole, nextStatus, nextOrg, nextCity, nextZone, nextWard, nextBldg, userId);

    // Sync geographic_assignments if scope fields changed
    const scopeChanged =
      d.role !== undefined ||
      d.assignedCityId !== undefined ||
      d.assignedZoneLabel !== undefined ||
      d.assignedWardId !== undefined ||
      d.assignedBuildingId !== undefined ||
      d.assignedSensorIds !== undefined;

    if (scopeChanged) {
      db.prepare('DELETE FROM geographic_assignments WHERE user_id = ?').run(userId);
      const nowIso = new Date().toISOString();
      const insertGeo = db.prepare(
        'INSERT INTO geographic_assignments (id, user_id, scope_type, scope_id, access_level, assigned_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      );
      const addScope = (st: ScopeType, sid: string) =>
        insertGeo.run(`ga-${crypto.randomUUID().slice(0, 10)}`, userId, st, sid, 'ADMIN', actor.id, nowIso);
      if (nextRole === 'PLATFORM_SUPER_ADMIN') addScope('PLATFORM', 'ALL');
      else if (nextBldg) addScope('BUILDING', nextBldg);
      else if (nextWard) addScope('WARD', nextWard);
      else if (nextZone) addScope('ZONE', nextZone);
      else addScope('CITY', nextCity);
      for (const sid of d.assignedSensorIds ?? target.assignedSensorIds ?? []) addScope('SENSOR', sid);
    }

    // Revoke active sessions immediately when suspended or scope/role changed
    if (nextStatus === 'SUSPENDED' || scopeChanged) {
      revokeAllUserSessions(db, userId);
    }

    recordAudit(db, actor, 'UPDATE_USER', 'USER', userId, `Status=${nextStatus}, Role=${nextRole}, ScopeChanged=${scopeChanged}`, {
      ipAddress: req.ip,
    });

    return { user: getUserById(db, userId) };
  });

  app.post('/api/users/:userId/revoke-sessions', { preHandler: requirePermission(db, 'MANAGE_USERS') }, async (req, reply) => {
    const actor = resolveAuth(db, req).user!;
    const { userId } = req.params as { userId: string };
    const target = getUserById(db, userId);
    if (!target) return reply.code(404).send({ error: 'NOT_FOUND' });
    const revoked = revokeAllUserSessions(db, userId);
    recordAudit(db, actor, 'REVOKE_SESSIONS', 'USER', userId, `Revoked ${revoked} session(s)`, { ipAddress: req.ip });
    return { revoked };
  });

  app.post('/api/users/:userId/reset-password', { preHandler: requirePermission(db, 'MANAGE_USERS') }, async (req, reply) => {
    const actor = resolveAuth(db, req).user!;
    const { userId } = req.params as { userId: string };
    const target = getUserById(db, userId);
    if (!target) return reply.code(404).send({ error: 'NOT_FOUND' });
    const rawToken = crypto.randomBytes(24).toString('base64url');
    db.prepare(
      'INSERT INTO auth_tokens (id, user_id, token_type, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      `tok-${crypto.randomUUID().slice(0, 10)}`,
      userId,
      'PASSWORD_RESET',
      hashToken(rawToken),
      new Date(Date.now() + 24 * 3600000).toISOString(),
      new Date().toISOString()
    );
    recordAudit(db, actor, 'ADMIN_RESET_PASSWORD', 'USER', userId, 'Generated reset token', { ipAddress: req.ip });
    return {
      generated: true,
      ...(isDevDemo ? { devResetToken: rawToken } : {}),
    };
  });

  app.get('/api/users/:userId/audit', { preHandler: requirePermission(db, 'MANAGE_USERS') }, async (req) => {
    const { userId } = req.params as { userId: string };
    const logs = db
      .prepare('SELECT * FROM audit_logs WHERE actor_id = ? OR target_id = ? ORDER BY created_at DESC LIMIT 50')
      .all(userId, userId);
    return { logs };
  });

  // =========================================================================
  // ORGANISATION REGISTRATION & ONBOARDING (/api/organisations)
  // =========================================================================

  app.get('/api/organisations', { preHandler: requirePermission(db, 'MANAGE_ORGANISATIONS') }, async (req) => {
    const actor = resolveAuth(db, req).user!;
    const rows =
      actor.role === 'PLATFORM_SUPER_ADMIN'
        ? db.prepare('SELECT * FROM organisations ORDER BY created_at DESC').all()
        : db.prepare('SELECT * FROM organisations WHERE city_id = ? ORDER BY created_at DESC').all(actor.assignedCityId);
    return { organisations: rows };
  });

  app.post('/api/organisations/onboard', { preHandler: requirePermission(db, 'MANAGE_ORGANISATIONS') }, async (req, reply) => {
    const actor = resolveAuth(db, req).user!;
    const schema = z.object({
      organisationName: z.string().min(3),
      organisationType: z.enum(['MUNICIPAL', 'ZONE_OFFICE', 'WARD_OFFICE', 'SCHOOL', 'HOSPITAL', 'PUBLIC_BUILDING', 'RESEARCH']),
      cityId: z.string().default('city-delhi'),
      wardId: z.string().nullable().optional(),
      zoneLabel: z.string().nullable().optional(),
      buildingName: z.string().optional(),
      buildingAddress: z.string().optional(),
      adminName: z.string().min(2),
      adminEmail: z.string().email(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'INVALID_BODY', details: parsed.error.flatten() });
    const d = parsed.data;

    if (actor.role !== 'PLATFORM_SUPER_ADMIN' && d.cityId !== actor.assignedCityId) {
      return reply.code(403).send({ error: 'FORBIDDEN', message: 'Cannot onboard organisation outside your city.' });
    }

    const emailNorm = d.adminEmail.trim().toLowerCase();
    if (db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(emailNorm)) {
      return reply.code(409).send({ error: 'EMAIL_EXISTS', message: 'Administrator email already exists.' });
    }

    const nowIso = new Date().toISOString();
    const orgId = `org-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(
      "INSERT INTO organisations (id, name, organisation_type, city_id, status, created_at) VALUES (?, ?, ?, ?, 'PENDING_VERIFICATION', ?)"
    ).run(orgId, d.organisationName.trim(), d.organisationType, d.cityId, nowIso);

    let buildingId: string | null = null;
    if (d.buildingName && d.wardId) {
      const ward = db.prepare('SELECT centroid_lat, centroid_lng FROM wards WHERE id = ?').get(d.wardId) as
        | { centroid_lat: number; centroid_lng: number }
        | undefined;
      if (ward) {
        buildingId = `bldg-${crypto.randomUUID().slice(0, 8)}`;
        const facType =
          d.organisationType === 'SCHOOL'
            ? 'SCHOOL'
            : d.organisationType === 'HOSPITAL'
            ? 'HOSPITAL'
            : 'PUBLIC_BUILDING';
        db.prepare(
          `INSERT INTO buildings (id, city_id, ward_id, name, facility_type, address, lat, lng, is_public_access, floors_count, organisation_id, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 2, ?, 'PENDING_VERIFICATION')`
        ).run(
          buildingId,
          d.cityId,
          d.wardId,
          d.buildingName.trim(),
          facType,
          d.buildingAddress?.trim() || 'Delhi NCT',
          ward.centroid_lat,
          ward.centroid_lng,
          orgId
        );
      }
    }

    const mappedRole: UserRole =
      d.organisationType === 'SCHOOL'
        ? 'SCHOOL_ADMIN'
        : d.organisationType === 'HOSPITAL'
        ? 'HOSPITAL_ADMIN'
        : d.organisationType === 'PUBLIC_BUILDING'
        ? 'BUILDING_ADMIN'
        : d.organisationType === 'WARD_OFFICE'
        ? 'WARD_OFFICER'
        : d.organisationType === 'ZONE_OFFICE'
        ? 'ZONE_ADMIN'
        : 'CITY_ADMIN';

    const userId = `usr-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(
      `INSERT INTO users (
        id, name, email, role, organisation_id, account_status,
        assigned_city_id, assigned_zone_label, assigned_ward_id, assigned_building_id, created_at
      ) VALUES (?, ?, ?, ?, ?, 'PENDING_ACTIVATION', ?, ?, ?, ?, ?)`
    ).run(
      userId,
      d.adminName.trim(),
      emailNorm,
      mappedRole,
      orgId,
      d.cityId,
      d.zoneLabel ?? null,
      d.wardId ?? null,
      buildingId,
      nowIso
    );

    const activationToken = crypto.randomBytes(24).toString('base64url');
    db.prepare(
      'INSERT INTO auth_tokens (id, user_id, token_type, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      `tok-${crypto.randomUUID().slice(0, 10)}`,
      userId,
      'ACTIVATION',
      hashToken(activationToken),
      new Date(Date.now() + 72 * 3600000).toISOString(),
      nowIso
    );

    recordAudit(db, actor, 'ONBOARD_ORGANISATION', 'ORGANISATION', orgId, `Org=${d.organisationName}, Admin=${emailNorm}`, {
      ipAddress: req.ip,
    });

    return reply.code(201).send({
      organisation: { id: orgId, name: d.organisationName, status: 'PENDING_VERIFICATION' },
      buildingId,
      invitedUser: getUserById(db, userId),
      ...(isDevDemo ? { devActivationToken: activationToken } : {}),
    });
  });

  app.patch('/api/organisations/:orgId/verify', { preHandler: requirePermission(db, 'MANAGE_ORGANISATIONS') }, async (req, reply) => {
    const actor = resolveAuth(db, req).user!;
    const { orgId } = req.params as { orgId: string };
    const org = db.prepare('SELECT * FROM organisations WHERE id = ?').get(orgId) as Record<string, unknown> | undefined;
    if (!org) return reply.code(404).send({ error: 'NOT_FOUND' });
    db.prepare("UPDATE organisations SET status = 'VERIFIED' WHERE id = ?").run(orgId);
    db.prepare("UPDATE buildings SET status = 'ACTIVE' WHERE organisation_id = ?").run(orgId);
    recordAudit(db, actor, 'VERIFY_ORGANISATION', 'ORGANISATION', orgId, 'Organisation verified', { ipAddress: req.ip });
    return { verified: true, organisationId: orgId };
  });

  // =========================================================================
  // PLATFORM SUPER ADMIN OVERVIEW (/api/platform/overview)
  // =========================================================================

  app.get('/api/platform/overview', { preHandler: requirePermission(db, 'MANAGE_PLATFORM') }, async () => {
    const cities = db.prepare('SELECT id, name, state, country, is_demo_city FROM cities').all();
    const organisations = db.prepare('SELECT * FROM organisations ORDER BY created_at DESC').all();
    const userCounts = db.prepare('SELECT role, account_status, COUNT(*) as count FROM users GROUP BY role, account_status').all();
    const recentAudits = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 30').all();
    const activeSessions = (db.prepare('SELECT COUNT(*) as c FROM sessions WHERE revoked_at IS NULL AND expires_at > ?').get(new Date().toISOString()) as { c: number }).c;
    return {
      cities,
      organisations,
      userCounts,
      activeSessions,
      recentAudits,
    };
  });
}
