import { Injectable } from '@nestjs/common';
import { SYSTEM_OWNER } from '../templates/system-owner';
import { TemplateService } from '../templates/template.service';
import {
    contentOf,
    viewOf,
    type PolicyTemplateForm,
    type PolicyTemplateListQuery,
    type PolicyTemplateView
} from './policy-template-form';
import { PolicyTemplateRepository } from './policy-template.repository';
import type { PolicyTemplate } from './policy-template.schema';

/** The templates of ODRL policy of whoever makes the request; what every kind of template does is in `TemplateService`. */
@Injectable()
export class PolicyTemplateService extends TemplateService<
    PolicyTemplate,
    PolicyTemplateForm,
    PolicyTemplateView,
    PolicyTemplateListQuery
> {
    constructor(kept: PolicyTemplateRepository) {
        super(kept, 'Predefined policy', SYSTEM_OWNER);
    }

    protected viewOf = viewOf;

    protected contentOf(form: PolicyTemplateForm): Partial<PolicyTemplate> {
        return contentOf(form);
    }
}
