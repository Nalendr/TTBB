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
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AdminGuard } from '../../common/guards/auth.guard';
import { AuthenticatedUser } from '../auth/auth.service';
import { AccessLevel } from './policy.service';
import { PermissionsService } from './permissions.service';

@Controller('admin')
@UseGuards(AdminGuard)
export class PermissionsController {
  constructor(private readonly permissionsService: PermissionsService) {}

  @Get('modules')
  listModules() {
    return this.permissionsService.listModules();
  }

  @Post('modules')
  createModule(
    @CurrentUser() actor: AuthenticatedUser,
    @Body()
    body: {
      slug?: string;
      name?: string;
      description?: string;
      baseUrl?: string;
      redirectUris?: string[];
    },
  ) {
    return this.permissionsService.createModule(actor.id, body);
  }

  @Patch('modules/:id')
  updateModule(
    @CurrentUser() actor: AuthenticatedUser,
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
    return this.permissionsService.updateModule(actor.id, id, body);
  }

  @Get('rules')
  listRules() {
    return this.permissionsService.listRules();
  }

  @Put('rules')
  upsertRule(
    @CurrentUser() actor: AuthenticatedUser,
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
    return this.permissionsService.upsertRule(actor.id, body);
  }

  @Delete('rules/:id')
  deleteRule(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) {
    return this.permissionsService.deleteRule(actor.id, id);
  }

  @Get('audit-logs')
  listAuditLogs() {
    return this.permissionsService.listAuditLogs();
  }

  @Get('evaluate')
  evaluate(
    @Query('userId') userId: string,
    @Query('moduleId') moduleId: string,
  ) {
    return this.permissionsService.evaluateAccess(userId, moduleId);
  }

  @Get('sessions')
  listSessions() {
    return this.permissionsService.listSessions();
  }

  @Delete('sessions/:handle')
  revokeSession(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('handle') handle: string,
  ) {
    return this.permissionsService.revokeSession(actor.id, handle);
  }

  @Get('access-requests')
  listAccessRequests() {
    return this.permissionsService.listAccessRequests();
  }

  @Post('access-requests/:id/review')
  reviewAccessRequest(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body()
    body: {
      decision?: 'APPROVED' | 'REJECTED';
      accessLevel?: AccessLevel;
      expiresAt?: string | null;
      reviewNote?: string;
    },
  ) {
    return this.permissionsService.reviewAccessRequest(actor.id, id, body);
  }
}
