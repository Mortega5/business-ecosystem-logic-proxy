import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DomainError, NotFoundError } from '../common/domain-error';
import type { Page } from '../persistence/page';
import {
    credentialTypeOf,
    viewOf,
    type CredentialConfigForm,
    type CredentialConfigListQuery,
    type CredentialConfigView
} from './credential-config-form';
import { CredentialConfigRepository } from './credential-config.repository';

/**
 * The templates of credential configuration of whoever makes the request. Every read and every write is by the owner, so what
 * somebody else owns is a 404, as if it did not exist.
 */
@Injectable()
export class CredentialConfigService {
    constructor(private readonly kept: CredentialConfigRepository) {}

    /** One page of the templates of the owner, in the order asked for, with how many there are in all (of the kind asked for, if one is). */
    async list(ownerId: string, query: CredentialConfigListQuery): Promise<Page<CredentialConfigView>> {
        const page = await this.kept.page(
            { ownerId, ...(query.credentialsType === undefined ? {} : { credentialsType: query.credentialsType }) },
            { sort: query.sort, offset: query.offset, limit: query.limit }
        );
        return page.map(viewOf);
    }

    /** The kinds of credential that the templates of the owner have, once each and without the empty one: what the list can be filtered by. */
    async types(ownerId: string): Promise<string[]> {
        return (await this.kept.distinct('credentialsType', { ownerId }))
            .filter((type) => type !== '')
            .toSorted((a, b) => a.localeCompare(b, 'en', { sensitivity: 'accent' }));
    }

    async get(ownerId: string, id: string): Promise<CredentialConfigView> {
        return viewOf(await this.owned(ownerId, id));
    }

    async create(ownerId: string, form: CredentialConfigForm): Promise<CredentialConfigView> {
        await this.assertNameFree(ownerId, form.name);
        const now = new Date().toISOString();
        return viewOf(
            await this.kept.create({
                id: randomUUID(),
                ownerId,
                name: form.name,
                ...(form.description === undefined ? {} : { description: form.description }),
                configJson: JSON.stringify(form.config),
                credentialsType: credentialTypeOf(form.config),
                version: 1,
                createdAt: now,
                updatedAt: now
            })
        );
    }

    /** Replaces what the template has, whole, and goes up a version. */
    async replace(ownerId: string, id: string, form: CredentialConfigForm): Promise<CredentialConfigView> {
        const current = await this.owned(ownerId, id);
        await this.assertNameFree(ownerId, form.name, id);
        await this.kept.updateOne(
            { ownerId, id },
            {
                name: form.name,
                // An unset field is not removed by a merge, so a description that is left out is kept as the empty text
                description: form.description ?? '',
                configJson: JSON.stringify(form.config),
                credentialsType: credentialTypeOf(form.config),
                version: current.version + 1,
                updatedAt: new Date().toISOString()
            }
        );
        return this.get(ownerId, id);
    }

    async remove(ownerId: string, id: string): Promise<void> {
        await this.owned(ownerId, id);
        await this.kept.deleteMany({ ownerId, id });
    }

    private async owned(ownerId: string, id: string) {
        const found = await this.kept.findOne({ ownerId, id });
        if (found === undefined) {
            throw new NotFoundError('Credential configuration not found');
        }
        return found;
    }

    private async assertNameFree(ownerId: string, name: string, exceptId?: string): Promise<void> {
        const lower = name.toLowerCase();
        const taken = (await this.kept.find({ ownerId })).some(
            (other) => other.id !== exceptId && other.name.toLowerCase() === lower
        );
        if (taken) {
            throw new DomainError('There is already a credential configuration with that name', 409);
        }
    }
}
