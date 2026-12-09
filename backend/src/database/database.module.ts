import { Global, Module } from '@nestjs/common';
import { InfraService } from './infra.service';

@Global()
@Module({
  providers: [InfraService],
  exports: [InfraService],
})
export class DatabaseModule {}
