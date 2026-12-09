import { Module } from '@nestjs/common';
import { AdminController } from './admin/admin.controller';
import { AdminService } from './admin/admin.service';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthController } from './auth/auth.controller';
import { AdminGuard, AuthGuard } from './auth/auth.guard';
import { AuthService } from './auth/auth.service';
import { PolicyService } from './iam/policy.service';
import { InfraService } from './infra.service';
import { SsoController } from './sso/sso.controller';
import { SsoService } from './sso/sso.service';
import { HrSyncService } from './sync/hr-sync.service';
import { HrWebhookController } from './sync/hr-webhook.controller';

@Module({
  imports: [],
  controllers: [
    AppController,
    AuthController,
    SsoController,
    AdminController,
    HrWebhookController,
  ],
  providers: [
    AppService,
    InfraService,
    PolicyService,
    AuthService,
    AuthGuard,
    AdminGuard,
    SsoService,
    AdminService,
    HrSyncService,
  ],
})
export class AppModule {}
