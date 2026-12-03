import { Injectable } from '@nestjs/common';
import type { Filter } from '../persistence/repository';
import { SYSTEM_OWNER } from '../templates/system-owner';
import { TemplateService, type Acting } from '../templates/template.service';
import {
    credentialTypeOf,
    viewOf,
    type CredentialConfigForm,
    type CredentialConfigListQuery,
    type CredentialConfigView
} from './credential-config-form';
import { CredentialConfigRepository } from './credential-config.repository';
import type { CredentialConfig } from './credential-config.schema';

/**
 * The templates of credential configuration of whoever makes the request (what every kind of template does is in `TemplateService`):
 * the list can be filtered by the kind of credential, and the kinds the templates have can be asked for.
 */
@Injectable()
export class CredentialConfigService extends TemplateService<
    CredentialConfig,
    CredentialConfigForm,
    CredentialConfigView,
    CredentialConfigListQuery
> {
    constructor(kept: CredentialConfigRepository) {
        super(kept, 'Credential configuration', SYSTEM_OWNER);
    }

    protected viewOf = viewOf;

    protected contentOf(form: CredentialConfigForm): Partial<CredentialConfig> {
        return { configJson: JSON.stringify(form.config), credentialsType: credentialTypeOf(form.config) };
    }

    protected override filterOf(query: CredentialConfigListQuery): Filter<CredentialConfig> {
        return query.credentialsType === undefined ? {} : { credentialsType: query.credentialsType };
    }

    /**
     * The kinds of credential that the templates the caller sees have, once each and without the empty one: what the list can be filtered by.
     * Theirs and the platform's that are on (an administrator sees the kinds of the ones that are off too).
     */
    async types(acting: Acting): Promise<string[]> {
        return (await this.kept.distinct('credentialsType', this.visibleFilter(acting) as Filter<CredentialConfig>))
            .filter((type) => type !== '')
            .toSorted((a, b) => a.localeCompare(b, 'en', { sensitivity: 'accent' }));
    }
}
