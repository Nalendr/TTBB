import { Injectable } from '@nestjs/common';
import { InfraService } from './database/infra.service';

export interface HealthStatus {
  status: 'ok' | 'degraded';
  postgres: 'up' | 'down';
  redis: 'up' | 'down';
}

@Injectable()
export class AppService {
  constructor(private readonly infra: InfraService) {}

  async getHealth(): Promise<HealthStatus> {
    const [postgres, redis] = await Promise.all([
      this.infra.checkPostgres(),
      this.infra.checkRedis(),
    ]);

    return {
      status: postgres === 'up' && redis === 'up' ? 'ok' : 'degraded',
      postgres,
      redis,
    };
  }
}
