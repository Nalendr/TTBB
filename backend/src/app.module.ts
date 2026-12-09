import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './modules/auth/auth.module';
import { HrSyncModule } from './modules/hr-sync/hr-sync.module';
import { PermissionsModule } from './modules/permissions/permissions.module';
import { RolesModule } from './modules/roles/roles.module';
import { SsoModule } from './modules/sso/sso.module';
import { UsersModule } from './modules/users/users.module';

@Module({
  imports: [
    DatabaseModule,
    AuthModule,
    SsoModule,
    UsersModule,
    RolesModule,
    PermissionsModule,
    HrSyncModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
