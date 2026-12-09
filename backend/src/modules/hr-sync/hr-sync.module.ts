import { Module } from '@nestjs/common';
import { HrSyncService } from './hr-sync.service';
import { HrWebhookController } from './hr-webhook.controller';

@Module({
  controllers: [HrWebhookController],
  providers: [HrSyncService],
  exports: [HrSyncService],
})
export class HrSyncModule {}
