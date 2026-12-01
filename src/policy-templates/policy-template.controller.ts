import { Controller, UseInterceptors } from '@nestjs/common';
import { PageHeaderInterceptor } from '../common/paging/page-header.interceptor';
import { RequireFeature } from '../features/require-feature';
import { TemplateController } from '../templates/template.controller';
import { BodyTextInterceptor } from '../tmf/body-text.interceptor';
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

    constructor(templates: PolicyTemplateService) {
        super(templates);
    }
}
