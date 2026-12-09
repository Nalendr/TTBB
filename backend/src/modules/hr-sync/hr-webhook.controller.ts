import {
  Body,
  Controller,
  Get,
  Headers,
  Post,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { securityConfig } from '../../config/security.config';
import { constantTimeEqual } from '../auth/crypto.util';
import { HrSyncService } from './hr-sync.service';

@Controller('webhooks')
export class HrWebhookController {
  constructor(private readonly hrSync: HrSyncService) {}

  @Get('hr/status')
  getStatus() {
    return this.hrSync.getStatus();
  }

  @Post('hr')
  handleHrWebhook(
    @Headers('x-hr-webhook-secret') secret: string | undefined,
    @Body() body?: { event?: string; npk?: string },
  ) {
    const expected = securityConfig().hrWebhookSecret;
    if (!expected) {
      throw new ServiceUnavailableException(
        'HR_WEBHOOK_SECRET is not configured',
      );
    }
    if (!secret || !constantTimeEqual(secret.trim(), expected)) {
      throw new UnauthorizedException('Invalid webhook secret');
    }

    return this.hrSync.triggerWebhookSync({
      event: body?.event?.trim(),
      npk: body?.npk?.trim(),
    });
  }
}
