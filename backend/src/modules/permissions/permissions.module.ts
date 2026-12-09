import { Global, Module } from '@nestjs/common';
import { PermissionsController } from './permissions.controller';
import { PermissionsService } from './permissions.service';
import { PolicyService } from './policy.service';

@Global()
@Module({
  controllers: [PermissionsController],
  providers: [PolicyService, PermissionsService],
  exports: [PolicyService],
})
export class PermissionsModule {}
