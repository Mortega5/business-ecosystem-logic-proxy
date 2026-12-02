import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { ForbiddenError } from '../common/domain-error';
import { AppConfigService } from '../config/app-config.service';
import type { UpstreamUser } from './upstream-headers';
import { hasRole } from '../auth/access/roles';

/** Only an administrator. It is a guard, so it answers before the body of the request is read. */
@Injectable()
export class AdministratorGuard implements CanActivate {
    constructor(private readonly config: AppConfigService) {}

    canActivate(context: ExecutionContext): boolean {
        const req = context.switchToHttp().getRequest<Request & { user?: UpstreamUser }>();
        if (hasRole(req.user?.roles, this.config.auth.roles.admin)) {
            return true;
        }
        throw new ForbiddenError('You are not allowed to access this resource');
    }
}
