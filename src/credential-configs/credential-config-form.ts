import { z } from 'zod';
import { pageQuery } from '../common/paging/page-query';
import {
    baseViewOf,
    templateEnabledFilter,
    templateFormShape,
    templateScopeFilter,
    templateSearchFilter,
    type TemplateView
} from '../templates/template-form';
import { SORT_FIELDS, type CredentialConfig } from './credential-config.schema';

/** The configuration is kept as it is sent, so it has a size of its own. */
export const MAX_CONFIG_CHARS = 100_000;

/** The most a `credentialsType` can have: the same the list accepts to filter by it. */
export const MAX_CREDENTIALS_TYPE = 200;

/** The kind of credential a configuration is for (its `credentialsType`), or the empty text when it has none or is not a text. */
export const credentialTypeOf = (config: Record<string, unknown>): string => {
    const type = config['credentialsType'];
    return typeof type === 'string' ? type.trim() : '';
};

/**
 * A credential configuration: a JSON object that is kept as it was sent, and that says at least what kind of credential it is for.
 * That is the one thing asked of it, because the templates are listed, sorted and filtered by it; everything else is the seller's.
 */
const config = z
    .record(z.string(), z.unknown())
    .refine((value) => credentialTypeOf(value) !== '', 'config needs a credentialsType, a text that is not empty')
    .refine(
        (value) => credentialTypeOf(value).length <= MAX_CREDENTIALS_TYPE,
        `credentialsType is too long (at most ${MAX_CREDENTIALS_TYPE} characters)`
    )
    .refine(
        (value) => JSON.stringify(value).length <= MAX_CONFIG_CHARS,
        `config is too long (at most ${MAX_CONFIG_CHARS} characters)`
    );

/** What is sent to make or to replace a template: the same, since a template is replaced whole. */
export const credentialConfigForm = z.object({
    ...templateFormShape,
    config
});

export type CredentialConfigForm = z.infer<typeof credentialConfigForm>;

/** What the list is asked with: the query of every paginated list, plus the kind of credential to keep. */
export const credentialConfigListQuery = pageQuery({
    sortFields: SORT_FIELDS,
    defaultSort: '-updatedAt',
    filters: {
        credentialsType: z.string().max(MAX_CREDENTIALS_TYPE).optional(),
        ...templateSearchFilter,
        ...templateEnabledFilter,
        ...templateScopeFilter
    }
});

export type CredentialConfigListQuery = z.infer<typeof credentialConfigListQuery>;

/** What the portal is given: never who owns it. */
export interface CredentialConfigView extends TemplateView {
    config: Record<string, unknown>;
    /** The `credentialsType` of `config`, empty when it has none. */
    credentialsType: string;
}

export const viewOf = (kept: CredentialConfig): CredentialConfigView => ({
    ...baseViewOf(kept),
    config: JSON.parse(kept.configJson) as Record<string, unknown>,
    credentialsType: kept.credentialsType ?? ''
});
