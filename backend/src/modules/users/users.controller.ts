import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AdminGuard } from '../../common/guards/auth.guard';
import { AuthenticatedUser } from '../auth/auth.service';
import { UsersService } from './users.service';

@Controller('admin/users')
@UseGuards(AdminGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  listUsers() {
    return this.usersService.listUsers();
  }

  @Post()
  createUser(
    @CurrentUser() actor: AuthenticatedUser,
    @Body()
    body: {
      email?: string;
      npk?: string;
      plantCode?: string | null;
      name?: string;
      department?: string;
      password?: string;
      roleIds?: string[];
    },
  ) {
    return this.usersService.createUser(actor.id, body);
  }

  @Patch(':id/plant')
  setUserPlant(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: { plantCode?: string | null },
  ) {
    return this.usersService.setUserPlant(actor.id, id, body.plantCode ?? null);
  }

  @Patch(':id/status')
  setUserStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: { isActive: boolean },
  ) {
    return this.usersService.setUserStatus(actor.id, id, Boolean(body.isActive));
  }

  @Put(':id/roles')
  setUserRoles(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: { roleIds: string[] },
  ) {
    return this.usersService.setUserRoles(actor.id, id, body.roleIds ?? []);
  }

  @Post(':id/reset-password')
  resetUserPassword(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: { newPassword?: string },
  ) {
    return this.usersService.resetUserPassword(
      actor.id,
      id,
      body.newPassword ?? '',
    );
  }
}
