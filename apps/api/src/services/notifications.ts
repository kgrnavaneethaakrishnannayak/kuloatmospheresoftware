import type { DatabaseSync } from 'node:sqlite';
import type { AlertSeverity } from '@kulo/shared';

export interface NotificationChannelStatus {
  channel: 'IN_APP' | 'EMAIL' | 'SMS' | 'WHATSAPP' | 'WEBHOOK';
  enabled: boolean;
  status: 'ACTIVE' | 'UNAVAILABLE';
  envVar: string | null;
  note: string;
}

export interface InAppNotification {
  id: string;
  alertId: string;
  severity: AlertSeverity;
  title: string;
  detail: string;
  createdAt: string;
  status: string;
}

export function getNotificationChannels(): NotificationChannelStatus[] {
  const hasSmtp = Boolean(process.env.SMTP_HOST);
  const hasSms = Boolean(process.env.SMS_PROVIDER_KEY);
  const hasWhatsApp = Boolean(process.env.WHATSAPP_BUSINESS_TOKEN);
  const hasWebhook = Boolean(process.env.ALERT_WEBHOOK_URL);

  return [
    {
      channel: 'IN_APP',
      enabled: true,
      status: 'ACTIVE',
      envVar: null,
      note: 'In-app operational notification queue active for all authenticated roles.',
    },
    {
      channel: 'EMAIL',
      enabled: hasSmtp,
      status: hasSmtp ? 'ACTIVE' : 'UNAVAILABLE',
      envVar: 'SMTP_HOST',
      note: hasSmtp ? 'SMTP transport configured.' : 'Set SMTP_HOST, SMTP_USER, and SMTP_PASS to enable email escalations.',
    },
    {
      channel: 'SMS',
      enabled: hasSms,
      status: hasSms ? 'ACTIVE' : 'UNAVAILABLE',
      envVar: 'SMS_PROVIDER_KEY',
      note: hasSms ? 'SMS gateway configured.' : 'Set SMS_PROVIDER_KEY to enable critical SMS alerts.',
    },
    {
      channel: 'WHATSAPP',
      enabled: hasWhatsApp,
      status: hasWhatsApp ? 'ACTIVE' : 'UNAVAILABLE',
      envVar: 'WHATSAPP_BUSINESS_TOKEN',
      note: hasWhatsApp
        ? 'Authorized WhatsApp Business provider configured.'
        : 'Requires compliant authorized WhatsApp Business API credentials (WHATSAPP_BUSINESS_TOKEN).',
    },
    {
      channel: 'WEBHOOK',
      enabled: hasWebhook,
      status: hasWebhook ? 'ACTIVE' : 'UNAVAILABLE',
      envVar: 'ALERT_WEBHOOK_URL',
      note: hasWebhook ? 'Outbound webhook configured.' : 'Set ALERT_WEBHOOK_URL to push alert events to municipal ticketing systems.',
    },
  ];
}

export function listInAppNotifications(db: DatabaseSync, cityId: string): InAppNotification[] {
  const rows = db
    .prepare(
      `SELECT id, severity, entity_name, trigger_rule, start_time, status
       FROM alerts WHERE city_id = ? ORDER BY start_time DESC LIMIT 20`
    )
    .all(cityId) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: `notif-${String(r.id)}`,
    alertId: String(r.id),
    severity: r.severity as AlertSeverity,
    title: String(r.entity_name),
    detail: String(r.trigger_rule),
    createdAt: String(r.start_time),
    status: String(r.status),
  }));
}

export async function dispatchWebhookIfConfigured(payload: Record<string, unknown>): Promise<{ sent: boolean; reason: string }> {
  const url = process.env.ALERT_WEBHOOK_URL;
  if (!url) return { sent: false, reason: 'ALERT_WEBHOOK_URL not configured' };
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return { sent: res.ok, reason: `HTTP ${res.status}` };
  } catch (err) {
    return { sent: false, reason: err instanceof Error ? err.message : 'webhook error' };
  }
}
