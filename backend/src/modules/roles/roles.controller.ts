import { Body, Controller, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AdminGuard } from '../../common/guards/auth.guard';
import { AuthenticatedUser } from '../auth/auth.service';
import { AccessLevel } from '../permissions/policy.service';
import { RolesService } from './roles.service';

@Controller('admin/roles')
@UseGuards(AdminGuard)
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Get()
  listRoles() {
    return this.rolesService.listRoles();
  }

  @Post()
  createRole(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() body: { name?: string; description?: string },
  ) {
    return this.rolesService.createRole(actor.id, body);
  }

  @Put(':id/modules')
  setRoleModules(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body()
    body: { permissions: Array<{ moduleId: string; accessLevel: AccessLevel }> },
  ) {
    return this.rolesService.setRoleModules(
      actor.id,
      id,
      body.permissions ?? [],
    );
  }
}
