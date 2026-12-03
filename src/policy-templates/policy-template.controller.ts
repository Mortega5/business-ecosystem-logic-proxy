import { Body, Controller, HttpCode, Param, Patch, Post, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { PageHeaderInterceptor } from '../common/paging/page-header.interceptor';
import { AppConfigService } from '../config/app-config.service';
import { RequireFeature } from '../features/require-feature';
import { TemplateController } from '../templates/template.controller';
import { AdministratorGuard } from '../tmf/administrator.guard';
import { BodyTextInterceptor } from '../tmf/body-text.interceptor';
import { JsonObjectBodyPipe } from '../tmf/json-body.pipe';
import { parseRequest } from '../tmf/schemas/parse';
import {
    policyTemplateForm,
    policyTemplateListQuery,
    type PolicyTemplateForm,
    type PolicyTemplateListQuery,
    type PolicyTemplateView
} from './policy-template-form';
import { PolicyTemplateService } from './policy-template.service';

/**
 * The templates of ODRL policy (the predefined policies) of the user, or of the organisation they act for. Only while the feature is on; a
 * template is private to its owner. Anything else under it is closed. The routes are the ones every kind has, in `TemplateController`.
 */
/** What switches a template of the platform on or off. */
const enabledForm = z.object({ enabled: z.boolean() });

@RequireFeature('policyTemplates')
@UseInterceptors(BodyTextInterceptor, PageHeaderInterceptor)
@Controller('policyTemplates')
export class PolicyTemplateController extends TemplateController<
    PolicyTemplateForm,
    PolicyTemplateListQuery,
    PolicyTemplateView
> {
    protected readonly formSchema = policyTemplateForm;
    protected readonly listQuerySchema = policyTemplateListQuery;

    constructor(
        private readonly policies: PolicyTemplateService,
        config: AppConfigService
    ) {
        super(policies, config);
    }

    /**
     * Makes a template of the platform (the same body as to make one of one's own): only an administrator, and the guard answers before the
     * body is read. It is a route of its own so that what an administrator may do is not decided by a field of the body.
     */
    @Post('platform')
    @HttpCode(201)
    @UseGuards(AdministratorGuard)
    async createForPlatform(@Req() req: Request, @Body(JsonObjectBodyPipe) body: string): Promise<PolicyTemplateView> {
        return this.policies.createForPlatform(
            this.actingOf(req),
            parseRequest(policyTemplateForm, JSON.parse(body), 'Validation failed')
        );
    }

    /** Switches a template of the platform on or off for everybody; only an administrator (the guard answers before the body is read). */
    @Patch(':id/enabled')
    @UseGuards(AdministratorGuard)
    async setEnabled(
        @Req() req: Request,
        @Param('id') id: string,
        @Body(JsonObjectBodyPipe) body: string
    ): Promise<PolicyTemplateView> {
        const { enabled } = parseRequest(enabledForm, JSON.parse(body), 'Validation failed');
        return this.policies.setEnabled(this.actingOf(req), id, enabled);
    }
}
