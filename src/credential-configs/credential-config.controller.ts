import { Controller, Get, Req, UseInterceptors } from '@nestjs/common';
import type { Request } from 'express';
import { PageHeaderInterceptor } from '../common/paging/page-header.interceptor';
import { RequireFeature } from '../features/require-feature';
import { TemplateController } from '../templates/template.controller';
import { AppConfigService } from '../config/app-config.service';
import { BodyTextInterceptor } from '../tmf/body-text.interceptor';
import {
    credentialConfigForm,
    credentialConfigListQuery,
    type CredentialConfigForm,
    type CredentialConfigListQuery,
    type CredentialConfigView
} from './credential-config-form';
import { CredentialConfigService } from './credential-config.service';

/**
 * The templates of credential configuration of the user, or of the organisation they act for. Only while the feature is on;
 * a template is private to its owner. Anything else under it is closed. The routes every kind has are in `TemplateController`.
 */
@RequireFeature('credentialTemplates')
@UseInterceptors(BodyTextInterceptor, PageHeaderInterceptor)
@Controller('credentialConfigs')
export class CredentialConfigController extends TemplateController<
    CredentialConfigForm,
    CredentialConfigListQuery,
    CredentialConfigView
> {
    protected readonly formSchema = credentialConfigForm;
    protected readonly listQuerySchema = credentialConfigListQuery;

    constructor(
        private readonly credentialConfigs: CredentialConfigService,
        config: AppConfigService
    ) {
        super(credentialConfigs, config);
    }

    /** The kinds of credential of the templates of the caller: what the list can be filtered by. It goes before `:id`, which would take it. */
    @Get('types')
    types(@Req() req: Request): Promise<string[]> {
        return this.credentialConfigs.types(this.actingOf(req));
    }
}
