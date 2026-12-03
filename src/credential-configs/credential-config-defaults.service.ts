import { Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { AppConfigService } from '../config/app-config.service';
import { TemplateDefaultsService } from '../templates/template-defaults.service';
import { credentialConfigForm, credentialTypeOf, type CredentialConfigForm } from './credential-config-form';
import { CredentialConfigRepository } from './credential-config.repository';
import type { CredentialConfig } from './credential-config.schema';

/** Loads the credential configurations that the platform ships (`credentialTemplates.defaults`): the rules are in `TemplateDefaultsService`. */
@Injectable()
export class CredentialConfigDefaultsService extends TemplateDefaultsService<CredentialConfig, CredentialConfigForm> {
    protected readonly configKey = 'credentialTemplates';
    protected readonly noun = 'credential configuration';
    protected readonly formSchema = credentialConfigForm;

    constructor(
        private readonly config: AppConfigService,
        kept: CredentialConfigRepository,
        logger: PinoLogger
    ) {
        super(kept, logger);
        this.logger.setContext(CredentialConfigDefaultsService.name);
    }

    protected entries(): Record<string, unknown> {
        return this.config.credentialTemplates.defaults;
    }

    protected contentOf(form: CredentialConfigForm): Partial<CredentialConfig> {
        return { configJson: JSON.stringify(form.config), credentialsType: credentialTypeOf(form.config) };
    }

    protected differs(current: CredentialConfig, content: Partial<CredentialConfig>): boolean {
        return (
            current.name !== content.name ||
            (current.description ?? '') !== content.description ||
            current.configJson !== content.configJson ||
            current.credentialsType !== content.credentialsType
        );
    }
}
