import {
  Body,
  Controller,
  Headers,
  Post,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import { HrSyncService } from './hr-sync.service';

function verifySecret(provided: string | undefined, expected: string): boolean {
  if (!provided) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

@Controller('webhooks')
export class HrWebhookController {
  constructor(private readonly hrSync: HrSyncService) {}

  @Post('hr')
  handleHrWebhook(
    @Headers('x-hr-webhook-secret') secret: string | undefined,
    @Body() body?: { event?: string; npk?: string },
  ) {
    const expected = process.env.HR_WEBHOOK_SECRET?.trim();
    if (!expected) {
      throw new ServiceUnavailableException(
        'HR_WEBHOOK_SECRET is not configured',
      );
    }
    if (!verifySecret(secret?.trim(), expected)) {
      throw new UnauthorizedException('Invalid webhook secret');
    }

    return this.hrSync.triggerWebhookSync({
      event: body?.event?.trim(),
      npk: body?.npk?.trim(),
    });
  }
}
