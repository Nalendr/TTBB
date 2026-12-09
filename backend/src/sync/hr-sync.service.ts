import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import * as mysql from 'mysql2/promise';
import { AuthService } from '../auth/auth.service';
import {
  HR_TRUTH_TABLE_NAMES,
  HrImportSummary,
  HrSqlRow,
  syncHrTruthTables,
} from '../db/hr-truth-importer';
import { InfraService } from '../infra.service';

const DEFAULT_SYNC_INTERVAL_MS = 15 * 60 * 1000;
const LOCK_KEY = 'iam:hr_sync:lock';

function normalizeMysqlRow(raw: Record<string, unknown>): HrSqlRow {
  const row: HrSqlRow = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v === null || v === undefined) {
      row[k] = null;
    } else if (typeof v === 'number' || typeof v === 'string') {
      row[k] = v;
    } else if (typeof v === 'boolean') {
      row[k] = v ? 1 : 0;
    } else if (typeof v === 'bigint') {
      row[k] = Number(v);
    } else if (v instanceof Date) {
      row[k] = v.toISOString();
    } else {
      row[k] = String(v);
    }
  }
  return row;
}

export interface LastHrSyncStatus {
  at: string;
  source: 'cron' | 'webhook';
  event: string | null;
  npk: string | null;
  canonicalUsersProcessed: number;
  inserted: number;
  updated: number;
  deactivated: number;
  error?: string;
}

@Injectable()
export class HrSyncService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(HrSyncService.name);
  private timer: NodeJS.Timeout | null = null;
  private syncing = false;
  private lastSync: LastHrSyncStatus | null = null;

  constructor(
    private readonly infra: InfraService,
    private readonly authService: AuthService,
  ) {}

  isConfigured(): boolean {
    return Boolean(
      process.env.HR_MYSQL_URL?.trim() || process.env.HR_MYSQL_HOST?.trim(),
    );
  }

  getStatus() {
    return {
      ok: true,
      mysqlConfigured: this.isConfigured(),
      webhookSecretConfigured: Boolean(process.env.HR_WEBHOOK_SECRET?.trim()),
      syncing: this.syncing,
      lastSync: this.lastSync,
    };
  }

  onModuleInit(): void {
    if (!this.isConfigured()) {
      this.logger.log(
        'HR MySQL sync skipped (HR_MYSQL_URL / HR_MYSQL_HOST not configured)',
      );
      return;
    }

    const rawInterval = Number(process.env.HR_SYNC_INTERVAL_MS);
    const intervalMs =
      Number.isFinite(rawInterval) && rawInterval >= 60_000
        ? rawInterval
        : DEFAULT_SYNC_INTERVAL_MS;

    this.timer = setInterval(() => {
      void this.syncNow('cron').catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.error(`Scheduled HR MySQL sync failed: ${msg}`);
      });
    }, intervalMs);
    this.timer.unref();
    this.logger.log(`HR MySQL 15-min fallback scheduled (${intervalMs} ms)`);
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async triggerWebhookSync(params: {
    event?: string;
    npk?: string;
  }): Promise<{ ok: true; source: 'webhook'; skipped?: boolean; summary?: HrImportSummary }> {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException(
        'HR MySQL connection is not configured',
      );
    }
    const summary = await this.syncNow('webhook', params);
    if (!summary) {
      return { ok: true, source: 'webhook', skipped: true };
    }
    return { ok: true, source: 'webhook', summary };
  }

  async syncNow(
    source: 'cron' | 'webhook',
    meta: { event?: string; npk?: string } = {},
  ): Promise<HrImportSummary | null> {
    if (!this.isConfigured() || this.syncing) return null;

    let redisLocked = false;
    try {
      const res = await this.infra.redis.set(LOCK_KEY, source, 'EX', 300, 'NX');
      if (res !== 'OK') {
        return null;
      }
      redisLocked = true;
    } catch {
      // Fall back to in-process lock if Redis lock is temporarily unavailable
    }

    this.syncing = true;
    try {
      const tables = await this.fetchTruthTablesFromMysql();
      const summary = await syncHrTruthTables(this.infra.pg, tables);

      for (const userId of summary.deactivatedUserIds) {
        await this.authService.revokeUserSessions(userId);
      }

      await this.infra.recordAudit(null, 'HR_SYNC_COMPLETED', null, {
        source,
        event: meta.event ?? null,
        npk: meta.npk ?? null,
        canonicalUsersProcessed: summary.canonicalUsersProcessed,
        inserted: summary.inserted,
        updated: summary.updated,
        deactivated: summary.deactivatedUserIds.length,
        warningsCount: summary.warnings.length,
      });

      this.lastSync = {
        at: new Date().toISOString(),
        source,
        event: meta.event ?? null,
        npk: meta.npk ?? null,
        canonicalUsersProcessed: summary.canonicalUsersProcessed,
        inserted: summary.inserted,
        updated: summary.updated,
        deactivated: summary.deactivatedUserIds.length,
      };

      return summary;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.error(`HR sync (${source}) failed: ${msg}`);
      this.lastSync = {
        at: new Date().toISOString(),
        source,
        event: meta.event ?? null,
        npk: meta.npk ?? null,
        canonicalUsersProcessed: 0,
        inserted: 0,
        updated: 0,
        deactivated: 0,
        error: msg,
      };
      throw err;
    } finally {
      this.syncing = false;
      if (redisLocked) {
        await this.infra.redis.del(LOCK_KEY).catch(() => undefined);
      }
    }
  }

  private async fetchTruthTablesFromMysql(): Promise<Map<string, HrSqlRow[]>> {
    const conn = process.env.HR_MYSQL_URL?.trim()
      ? await mysql.createConnection(process.env.HR_MYSQL_URL.trim())
      : await mysql.createConnection({
          host: process.env.HR_MYSQL_HOST?.trim(),
          port: Number(process.env.HR_MYSQL_PORT ?? 3306),
          user: process.env.HR_MYSQL_USER?.trim(),
          password: process.env.HR_MYSQL_PASSWORD ?? '',
          database: process.env.HR_MYSQL_DATABASE?.trim() || 'hr',
        });

    try {
      const [schemaRows] = await conn.query<mysql.RowDataPacket[]>(
        `SELECT TABLE_NAME, DATABASE() AS db_name
         FROM information_schema.TABLES
         WHERE TABLE_SCHEMA = DATABASE()`,
      );
      const dbName =
        (schemaRows[0]?.db_name as string | undefined) ??
        (process.env.HR_MYSQL_DATABASE?.trim() || 'hr');
      const existing = new Set(
        schemaRows
          .map((r) => String(r.TABLE_NAME ?? '').toLowerCase())
          .filter(Boolean),
      );
      const missingRequired = ['users', 'employees'].filter(
        (t) => !existing.has(t),
      );
      if (missingRequired.length > 0) {
        throw new ServiceUnavailableException(
          `HR MySQL database "${dbName}" is missing required table(s): ${missingRequired.join(', ')}`,
        );
      }

      const tables = new Map<string, HrSqlRow[]>();
      for (const tableName of HR_TRUTH_TABLE_NAMES) {
        if (!existing.has(tableName.toLowerCase())) {
          this.logger.warn(
            `Optional HR table "${dbName}.${tableName}" not found; skipping`,
          );
          tables.set(tableName, []);
          continue;
        }
        const [rows] = await conn.query<mysql.RowDataPacket[]>(
          `SELECT * FROM \`${tableName}\``,
        );
        tables.set(tableName, rows.map(normalizeMysqlRow));
      }
      return tables;
    } finally {
      await conn.end();
    }
  }
}
