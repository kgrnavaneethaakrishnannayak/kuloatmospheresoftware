import type { FastifyInstance } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import { isBuildingScopedRole } from '@kulo/shared';
import type { ConnectorEnvConfig } from '../services/dataConnectors.js';
import { canAccessCity, canAccessWard, getAuthorizedWardIds, resolveAuth } from '../services/auth.js';
import {
  buildMultiWardComparison,
  buildWardIntelligenceCsv,
  buildWardIntelligenceOverview,
  type WardCoverageState,
  type WardIntelligenceRow,
  type WardWindowKey,
} from '../services/wardIntelligence.js';

function parseWindow(raw?: string): WardWindowKey {
  const up = String(raw || '24H').toUpperCase();
  if (up === '1H' || up === '6H' || up === '24H' || up === '7D' || up === 'CUSTOM') {
    return up;
  }
  return '24H';
}

function applyServerWardFilters(
  wards: WardIntelligenceRow[],
  filters: {
    jurisdiction?: string;
    zone?: string;
    status?: string;
    search?: string;
    sortBy?: string;
    sortDir?: string;
  }
): WardIntelligenceRow[] {
  const q = filters.search?.trim().toLowerCase() ?? '';
  let result = wards.filter((w) => {
    if (filters.jurisdiction && filters.jurisdiction !== 'ALL' && w.jurisdiction !== filters.jurisdiction) return false;
    if (filters.zone && filters.zone !== 'ALL' && w.zoneLabel !== filters.zone) return false;
    if (filters.status && filters.status !== 'ALL' && w.coverageState !== (filters.status as WardCoverageState)) return false;
    if (
      q &&
      !w.wardName.toLowerCase().includes(q) &&
      !w.wardNumber.toLowerCase().includes(q) &&
      !w.zoneLabel.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  if (filters.sortBy) {
    const dir = filters.sortDir === 'asc' ? 1 : -1;
    const key = filters.sortBy;
    result = [...result].sort((a, b) => {
      const getVal = (row: WardIntelligenceRow): string | number | null => {
        switch (key) {
          case 'rank':
            return row.rank;
          case 'wardNumber':
            return row.wardNumber;
          case 'wardName':
            return row.wardName;
          case 'zoneLabel':
            return row.zoneLabel;
          case 'pm25':
            return row.pm25;
          case 'pm10':
            return row.pm10;
          case 'no2':
            return row.no2;
          case 'aqi':
            return row.aqi;
          case 'activeSensors':
            return row.activeSensors;
          case 'completenessPct':
            return row.completenessPct;
          case 'lastObservedAt':
            return row.lastObservedAt;
          case 'alertCount':
            return row.alertCount;
          case 'coverageState':
            return row.coverageState;
          default:
            return row.pm25;
        }
      };

      const av = getVal(a);
      const bv = getVal(b);
      // Always sink null values to the bottom regardless of asc/desc so missing data never sorts falsely
      if (av === null && bv === null) return a.wardNumber.localeCompare(b.wardNumber);
      if (av === null) return 1;
      if (bv === null) return -1;
      if (typeof av === 'number' && typeof bv === 'number') {
        return (av - bv) * dir;
      }
      return String(av).localeCompare(String(bv)) * dir;
    });
  }

  return result;
}

export function registerWardIntelligenceRoutes(app: FastifyInstance, db: DatabaseSync, env: ConnectorEnvConfig): void {
  app.get('/api/ward-intelligence/overview', async (req, reply) => {
    const auth = resolveAuth(db, req);
    if (!auth.user) return reply.code(auth.errorCode === 'ACCOUNT_SUSPENDED' ? 403 : 401).send({ error: auth.errorCode ?? 'UNAUTHORIZED' });
    const user = auth.user;
    if (isBuildingScopedRole(user.role) || user.role === 'SENSOR_OPERATOR') {
      return reply.code(403).send({ error: 'FORBIDDEN', message: 'Ward intelligence dashboard is restricted for your role.' });
    }

    const q = req.query as {
      cityId?: string;
      window?: string;
      from?: string;
      to?: string;
      jurisdiction?: string;
      zone?: string;
      status?: string;
      search?: string;
      sortBy?: string;
      sortDir?: string;
      includeExternalCams?: string;
    };

    const cityId = q.cityId || 'city-delhi';
    if (!canAccessCity(user, cityId)) {
      return reply.code(403).send({ error: 'FORBIDDEN', message: 'Unauthorized city scope.' });
    }
    const allowedWards = getAuthorizedWardIds(db, user);
    const allowedSet = allowedWards ? new Set(allowedWards) : null;

    const data = await buildWardIntelligenceOverview({
      db,
      env,
      cityId,
      windowKey: parseWindow(q.window),
      from: q.from,
      to: q.to,
      includeExternalCams: q.includeExternalCams === 'true',
    });

    const scopedWards = allowedSet ? data.wards.filter((w) => allowedSet.has(w.wardId)) : data.wards;
    const filteredWards = applyServerWardFilters(scopedWards, {
      jurisdiction: q.jurisdiction,
      zone: q.zone,
      status: q.status,
      search: q.search,
      sortBy: q.sortBy,
      sortDir: q.sortDir,
    });
    const scopedZones = allowedSet
      ? data.zones.filter((z) => scopedWards.some((w) => w.zoneLabel === z.zoneLabel))
      : data.zones;
    const scopedAttention = allowedSet ? data.attentionWards.filter((a) => allowedSet.has(a.wardId)) : data.attentionWards;

    return {
      ...data,
      zones: scopedZones,
      attentionWards: scopedAttention,
      totalMatchedWards: filteredWards.length,
      wards: filteredWards,
    };
  });

  app.get('/api/ward-intelligence/compare', async (req, reply) => {
    const auth = resolveAuth(db, req);
    if (!auth.user) return reply.code(auth.errorCode === 'ACCOUNT_SUSPENDED' ? 403 : 401).send({ error: auth.errorCode ?? 'UNAUTHORIZED' });
    const user = auth.user;
    if (isBuildingScopedRole(user.role) || user.role === 'SENSOR_OPERATOR') {
      return reply.code(403).send({ error: 'FORBIDDEN', message: 'Multi-ward comparison is restricted for your role.' });
    }

    const q = req.query as {
      cityId?: string;
      wardIds?: string;
      window?: string;
      from?: string;
      to?: string;
    };
    const cityId = q.cityId || 'city-delhi';
    if (!canAccessCity(user, cityId)) return reply.code(403).send({ error: 'FORBIDDEN' });

    const wardIds = String(q.wardIds || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    for (const wid of wardIds) {
      if (!canAccessWard(db, user, wid)) {
        return reply.code(403).send({ error: 'FORBIDDEN', message: `Unauthorized ward ${wid} in comparison.` });
      }
    }

    return buildMultiWardComparison({
      db,
      env,
      cityId,
      wardIds,
      windowKey: parseWindow(q.window),
      from: q.from,
      to: q.to,
    });
  });

  app.get('/api/ward-intelligence/export', async (req, reply) => {
    const q = req.query as {
      cityId?: string;
      window?: string;
      from?: string;
      to?: string;
      jurisdiction?: string;
      zone?: string;
      status?: string;
      search?: string;
      includeExternalCams?: string;
    };

    const data = await buildWardIntelligenceOverview({
      db,
      env,
      cityId: q.cityId || 'city-delhi',
      windowKey: parseWindow(q.window),
      from: q.from,
      to: q.to,
      includeExternalCams: q.includeExternalCams === 'true',
    });

    const filtered = applyServerWardFilters(data.wards, {
      jurisdiction: q.jurisdiction,
      zone: q.zone,
      status: q.status,
      search: q.search,
    });

    const csv = buildWardIntelligenceCsv(filtered);
    reply.header('Content-Type', 'text/csv; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="kulo-delhi-ward-intelligence-${new Date().toISOString().slice(0, 10)}.csv"`);
    return csv;
  });

  // Server-Sent Events (SSE) stream for live ward refresh status
  app.get('/api/ward-intelligence/stream', async (req, reply) => {
    const q = req.query as { cityId?: string };
    const cityId = q.cityId || 'city-delhi';

    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });

    const sendTick = () => {
      try {
        const latestRow = db
          .prepare(
            `SELECT MAX(o.observed_at) as lastObs, COUNT(o.id) as obsCount
             FROM observations o JOIN sensors s ON o.sensor_id = s.id
             WHERE s.city_id = ? AND s.environment_type = 'OUTDOOR'`
          )
          .get(cityId) as { lastObs: string | null; obsCount: number };

        const payload = {
          type: 'WARD_REFRESH_TICK',
          cityId,
          serverTime: new Date().toISOString(),
          latestObservationAt: latestRow?.lastObs ?? null,
          observationTotal: Number(latestRow?.obsCount ?? 0),
          dataStatus: env.demoMode ? 'DEMO' : 'LIVE',
          feedNote: env.demoMode
            ? 'Connected to SSE refresh stream (DEMO_MODE synthetic database telemetry; live hardware MQTT/CPCB awaiting credentials).'
            : 'Connected to live operational telemetry refresh stream.',
        };
        reply.raw.write(`data: ${JSON.stringify(payload)}\n\n`);
      } catch {
        // stream closed
      }
    };

    sendTick();
    const timer = setInterval(sendTick, 15000);
    req.raw.on('close', () => {
      clearInterval(timer);
      reply.raw.end();
    });
    return reply;
  });
}
