import PostalMime from 'postal-mime';

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  MAIL_DOMAIN: string;
  EMAIL_TTL_HOURS?: string;
}

interface EmailRow {
  id: string;
  recipient: string;
  sender: string;
  sender_name: string;
  subject: string;
  text_body: string;
  html_body: string;
  received_at: number;
  expires_at: number;
}

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
};

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

function getTtlHours(env: Env): number {
  const parsed = Number.parseInt(env.EMAIL_TTL_HOURS ?? '24', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 24;
}

function normalizeEmailAddress(raw: string): string {
  return raw.trim().toLowerCase();
}

function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function makeSnippet(text: string, html: string): string {
  const source = text.trim() || html.replace(/<[^>]*>/g, ' ');
  return source.replace(/\s+/g, ' ').trim().slice(0, 140);
}

export default {
  async email(message: ForwardableEmailMessage, env: Env): Promise<void> {
    const rawBuffer = await new Response(message.raw).arrayBuffer();
    const parsed = await PostalMime.parse(rawBuffer);

    const recipient = normalizeEmailAddress(message.to);
    const sender = normalizeEmailAddress(parsed.from?.address ?? message.from ?? 'unknown@unknown');
    const senderName = (parsed.from?.name ?? '').trim();
    const subject = (parsed.subject ?? '').trim() || '(Tanpa Subjek)';
    const textBody = parsed.text ?? '';
    const htmlBody = parsed.html ?? '';

    const now = Date.now();
    const ttlMs = getTtlHours(env) * 60 * 60 * 1000;
    const expiresAt = now + ttlMs;
    const id = crypto.randomUUID();

    await env.DB.prepare(
      `INSERT INTO emails (id, recipient, sender, sender_name, subject, text_body, html_body, received_at, expires_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`
    )
      .bind(id, recipient, sender, senderName, subject, textBody, htmlBody, now, expiresAt)
      .run();
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/config' && request.method === 'GET') {
      return jsonResponse({
        domain: env.MAIL_DOMAIN,
        ttlHours: getTtlHours(env),
      });
    }

    if (url.pathname === '/api/emails' && request.method === 'GET') {
      const address = normalizeEmailAddress(url.searchParams.get('address') ?? '');
      if (!address || !isValidEmailFormat(address)) {
        return jsonResponse({ error: 'Parameter address tidak valid.' }, 400);
      }

      const now = Date.now();
      const { results } = await env.DB.prepare(
        `SELECT id, recipient, sender, sender_name, subject, text_body, html_body, received_at, expires_at
         FROM emails
         WHERE recipient = ?1 AND expires_at > ?2
         ORDER BY received_at DESC
         LIMIT 50`
      )
        .bind(address, now)
        .all<EmailRow>();

      const emails = (results ?? []).map((row) => ({
        id: row.id,
        recipient: row.recipient,
        sender: row.sender,
        senderName: row.sender_name,
        subject: row.subject,
        snippet: makeSnippet(row.text_body, row.html_body),
        receivedAt: row.received_at,
        expiresAt: row.expires_at,
      }));

      return jsonResponse({ address, emails });
    }

    if (url.pathname === '/api/emails' && request.method === 'DELETE') {
      const address = normalizeEmailAddress(url.searchParams.get('address') ?? '');
      if (!address || !isValidEmailFormat(address)) {
        return jsonResponse({ error: 'Parameter address tidak valid.' }, 400);
      }

      await env.DB.prepare(`DELETE FROM emails WHERE recipient = ?1`).bind(address).run();
      return jsonResponse({ ok: true });
    }

    const detailMatch = url.pathname.match(/^\/api\/emails\/([^/]+)$/);
    if (detailMatch) {
      const id = decodeURIComponent(detailMatch[1]);

      if (request.method === 'GET') {
        const now = Date.now();
        const row = await env.DB.prepare(
          `SELECT id, recipient, sender, sender_name, subject, text_body, html_body, received_at, expires_at
           FROM emails
           WHERE id = ?1 AND expires_at > ?2`
        )
          .bind(id, now)
          .first<EmailRow>();

        if (!row) {
          return jsonResponse({ error: 'Email tidak ditemukan atau sudah kedaluwarsa.' }, 404);
        }

        return jsonResponse({
          email: {
            id: row.id,
            recipient: row.recipient,
            sender: row.sender,
            senderName: row.sender_name,
            subject: row.subject,
            textBody: row.text_body,
            htmlBody: row.html_body,
            receivedAt: row.received_at,
            expiresAt: row.expires_at,
          },
        });
      }

      if (request.method === 'DELETE') {
        await env.DB.prepare(`DELETE FROM emails WHERE id = ?1`).bind(id).run();
        return jsonResponse({ ok: true });
      }
    }

    if (url.pathname.startsWith('/api/')) {
      return jsonResponse({ error: 'Endpoint tidak ditemukan.' }, 404);
    }

    return env.ASSETS.fetch(request);
  },

  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    const now = Date.now();
    await env.DB.prepare(`DELETE FROM emails WHERE expires_at <= ?1`).bind(now).run();
  },
};
