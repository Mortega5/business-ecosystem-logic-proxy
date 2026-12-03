import { Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { AppConfigService } from '../config/app-config.service';
import { DEFAULT_ID_PREFIX, TemplateDefaultsService } from '../templates/template-defaults.service';
import { contentOf, policyTemplateForm, type PolicyTemplateForm } from './policy-template-form';
import { PolicyTemplateRepository } from './policy-template.repository';
import type { PolicyTemplate } from './policy-template.schema';

export { DEFAULT_ID_PREFIX };

/** Loads the predefined policies that the platform ships (`policyTemplates.defaults`): the rules are in `TemplateDefaultsService`. */
@Injectable()
export class PolicyTemplateDefaultsService extends TemplateDefaultsService<PolicyTemplate, PolicyTemplateForm> {
    protected readonly configKey = 'policyTemplates';
    protected readonly noun = 'predefined policy';
    protected readonly formSchema = policyTemplateForm;

    constructor(
        private readonly config: AppConfigService,
        kept: PolicyTemplateRepository,
        logger: PinoLogger
    ) {
        super(kept, logger);
        this.logger.setContext(PolicyTemplateDefaultsService.name);
    }

    protected entries(): Record<string, unknown> {
        return this.config.policyTemplates.defaults;
    }

    protected contentOf(form: PolicyTemplateForm): Partial<PolicyTemplate> {
        return contentOf(form);
    }

    protected differs(current: PolicyTemplate, content: Partial<PolicyTemplate>): boolean {
        return (
            current.name !== content.name ||
            (current.description ?? '') !== content.description ||
            current.policyJson !== content.policyJson ||
            JSON.stringify(current.placeholders ?? []) !== JSON.stringify(content.placeholders) ||
            (current.naturalLanguage ?? '') !== content.naturalLanguage ||
            JSON.stringify(current.appliesTo ?? []) !== JSON.stringify(content.appliesTo)
        );
    }
}
