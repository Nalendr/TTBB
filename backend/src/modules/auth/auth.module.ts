import { forwardRef, Global, Module } from '@nestjs/common';
import { AdminGuard, AuthGuard } from '../../common/guards/auth.guard';
import { PermissionsModule } from '../permissions/permissions.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Global()
@Module({
  imports: [forwardRef(() => PermissionsModule)],
  controllers: [AuthController],
  providers: [AuthService, AuthGuard, AdminGuard],
  exports: [AuthService, AuthGuard, AdminGuard],
})
export class AuthModule {}
