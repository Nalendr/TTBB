import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AdminGuard, AuthedRequest } from '../auth/auth.guard';
import { AccessLevel } from '../iam/policy.service';
import { AdminService } from './admin.service';

@Controller('admin')
@UseGuards(AdminGuard)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('users')
  listUsers() {
    return this.adminService.listUsers();
  }

  @Post('users')
  createUser(
    @Req() req: AuthedRequest,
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
    return this.adminService.createUser(req.user!.id, body);
  }

  @Patch('users/:id/plant')
  setUserPlant(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { plantCode?: string | null },
  ) {
    return this.adminService.setUserPlant(req.user!.id, id, body.plantCode ?? null);
  }

  @Patch('users/:id/status')
  setUserStatus(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { isActive: boolean },
  ) {
    return this.adminService.setUserStatus(req.user!.id, id, Boolean(body.isActive));
  }

  @Put('users/:id/roles')
  setUserRoles(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { roleIds: string[] },
  ) {
    return this.adminService.setUserRoles(req.user!.id, id, body.roleIds ?? []);
  }

  @Post('users/:id/reset-password')
  resetUserPassword(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { newPassword?: string },
  ) {
    return this.adminService.resetUserPassword(
      req.user!.id,
      id,
      body.newPassword ?? '',
    );
  }

  @Get('roles')
  listRoles() {
    return this.adminService.listRoles();
  }

  @Post('roles')
  createRole(
    @Req() req: AuthedRequest,
    @Body() body: { name?: string; description?: string },
  ) {
    return this.adminService.createRole(req.user!.id, body);
  }

  @Put('roles/:id/modules')
  setRoleModules(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body()
    body: { permissions: Array<{ moduleId: string; accessLevel: AccessLevel }> },
  ) {
    return this.adminService.setRoleModules(
      req.user!.id,
      id,
      body.permissions ?? [],
    );
  }

  @Get('modules')
  listModules() {
    return this.adminService.listModules();
  }

  @Post('modules')
  createModule(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      slug?: string;
      name?: string;
      description?: string;
      baseUrl?: string;
      redirectUris?: string[];
    },
  ) {
    return this.adminService.createModule(req.user!.id, body);
  }

  @Patch('modules/:id')
  updateModule(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body()
    body: {
      name?: string;
      description?: string;
      baseUrl?: string;
      redirectUris?: string[];
      isActive?: boolean;
    },
  ) {
    return this.adminService.updateModule(req.user!.id, id, body);
  }

  @Get('rules')
  listRules() {
    return this.adminService.listRules();
  }

  @Put('rules')
  upsertRule(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      userId?: string;
      moduleId?: string;
      effect?: 'ALLOW' | 'DENY';
      accessLevel?: AccessLevel;
      reason?: string;
      expiresAt?: string | null;
    },
  ) {
    return this.adminService.upsertRule(req.user!.id, body);
  }

  @Delete('rules/:id')
  deleteRule(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.adminService.deleteRule(req.user!.id, id);
  }

  @Get('audit-logs')
  listAuditLogs() {
    return this.adminService.listAuditLogs();
  }

  @Get('evaluate')
  evaluate(
    @Query('userId') userId: string,
    @Query('moduleId') moduleId: string,
  ) {
    return this.adminService.evaluateAccess(userId, moduleId);
  }

  @Get('sessions')
  listSessions() {
    return this.adminService.listSessions();
  }

  @Delete('sessions/:handle')
  revokeSession(@Req() req: AuthedRequest, @Param('handle') handle: string) {
    return this.adminService.revokeSession(req.user!.id, handle);
  }

  @Get('access-requests')
  listAccessRequests() {
    return this.adminService.listAccessRequests();
  }

  @Post('access-requests/:id/review')
  reviewAccessRequest(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body()
    body: {
      decision?: 'APPROVED' | 'REJECTED';
      accessLevel?: AccessLevel;
      expiresAt?: string | null;
      reviewNote?: string;
    },
  ) {
    return this.adminService.reviewAccessRequest(req.user!.id, id, body);
  }
}
