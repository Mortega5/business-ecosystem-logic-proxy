import { z } from 'zod';
import type { CredentialConfig } from './credential-config.schema';

const MAX_NAME = 100;
const MAX_DESCRIPTION = 500;
/** The configuration is kept as it is sent, so it has a size of its own. */
export const MAX_CONFIG_CHARS = 100_000;

const trimmed = z.string().transform((value) => value.trim());

const config = z
    .record(z.string(), z.unknown())
    .refine(
        (value) => JSON.stringify(value).length <= MAX_CONFIG_CHARS,
        `config is too long (at most ${MAX_CONFIG_CHARS} characters)`
    );

/** What is sent to make or to replace a template: the same, since a template is replaced whole. */
export const credentialConfigForm = z.object({
    name: trimmed.pipe(z.string().min(1).max(MAX_NAME)),
    description: trimmed
        .pipe(z.string().max(MAX_DESCRIPTION))
        .transform((value) => (value === '' ? undefined : value))
        .optional(),
    config
});

export type CredentialConfigForm = z.infer<typeof credentialConfigForm>;

/** What the portal is given: never who owns it. */
export interface CredentialConfigView {
    id: string;
    name: string;
    description?: string;
    config: Record<string, unknown>;
    version: number;
    createdAt: string;
    updatedAt: string;
}

export const viewOf = (kept: CredentialConfig): CredentialConfigView => ({
    id: kept.id,
    name: kept.name,
    // A description that was taken away is kept as the empty text, and says that there is none
    ...(kept.description === undefined || kept.description === '' ? {} : { description: kept.description }),
    config: JSON.parse(kept.configJson) as Record<string, unknown>,
    version: kept.version,
    createdAt: kept.createdAt,
    updatedAt: kept.updatedAt
});
