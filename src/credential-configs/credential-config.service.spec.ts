import { beforeEach, describe, expect, it } from 'vitest';
import { InMemoryRepository } from '../testing/in-memory.repository';
import type { CredentialConfigForm } from './credential-config-form';
import type { CredentialConfigRepository } from './credential-config.repository';
import type { CredentialConfig } from './credential-config.schema';
import { CredentialConfigService } from './credential-config.service';

const CONFIG = {
    credentialsType: 'OperatorCredential',
    claims: [{ name: 'roles', path: '$.roles[*]', allowedValues: ['OPERATOR'] }]
};
const form = (overrides: Partial<CredentialConfigForm> = {}): CredentialConfigForm => ({
    name: 'Operator',
    config: CONFIG,
    ...overrides
});

let service: CredentialConfigService;

beforeEach(() => {
    service = new CredentialConfigService(
        new InMemoryRepository<CredentialConfig>() as unknown as CredentialConfigRepository
    );
});

describe('CredentialConfigService', () => {
    it('keeps the configuration as it was sent and starts at version 1, without telling who owns it', async () => {
        const made = await service.create('org-acme', form({ description: 'For operators' }));

        expect(made).toMatchObject({ name: 'Operator', description: 'For operators', config: CONFIG, version: 1 });
        expect(made.createdAt).toBe(made.updatedAt);
        expect(Object.keys(made)).not.toContain('ownerId');
        expect(await service.get('org-acme', made.id)).toEqual(made);
    });

    it('gives what is read as a copy of what is kept, so changing it changes nothing kept', async () => {
        const made = await service.create('org-acme', form());
        (made.config['claims'] as unknown[]).length = 0;

        expect((await service.get('org-acme', made.id)).config).toEqual(CONFIG);
    });

    it('keeps a configuration whose keys Mongo would take as operators, because it is kept as text', async () => {
        const odd = { $where: 'x', 'a.b': { $ne: 1 } };
        const made = await service.create('org-acme', form({ config: odd }));

        expect((await service.get('org-acme', made.id)).config).toEqual(odd);
    });

    it('lists only the ones of the owner, the last saved first', async () => {
        const first = await service.create('org-acme', form({ name: 'First' }));
        await service.create('u-ana', form({ name: 'Ana' }));
        await new Promise((resolve) => setTimeout(resolve, 5));
        const second = await service.create('org-acme', form({ name: 'Second' }));

        expect((await service.list('org-acme')).map((template) => template.id)).toEqual([second.id, first.id]);
        expect((await service.list('u-ana')).map((template) => template.name)).toEqual(['Ana']);
        expect(await service.list('org-other')).toEqual([]);
    });

    it('treats what another owner has as if it did not exist, to read, replace or remove', async () => {
        const made = await service.create('org-acme', form());

        await expect(service.get('u-ana', made.id)).rejects.toMatchObject({ status: 404 });
        await expect(service.replace('u-ana', made.id, form({ name: 'Mine now' }))).rejects.toMatchObject({
            status: 404
        });
        await expect(service.remove('u-ana', made.id)).rejects.toMatchObject({ status: 404 });
        expect((await service.get('org-acme', made.id)).name).toBe('Operator');
    });

    it('refuses a second template with the same name for an owner, whatever its case, but not for another owner', async () => {
        await service.create('org-acme', form({ name: 'Operator' }));

        await expect(service.create('org-acme', form({ name: 'operator' }))).rejects.toMatchObject({ status: 409 });
        await expect(service.create('u-ana', form({ name: 'Operator' }))).resolves.toBeDefined();
    });

    it('replaces the template whole and goes up a version, keeping its name free for itself', async () => {
        const made = await service.create('org-acme', form({ description: 'Old' }));

        const replaced = await service.replace(
            'org-acme',
            made.id,
            form({ config: { credentialsType: 'Other', claims: [] } })
        );

        expect(replaced).toMatchObject({
            id: made.id,
            name: 'Operator',
            version: 2,
            config: { credentialsType: 'Other', claims: [] },
            createdAt: made.createdAt
        });
        expect(replaced.description).toBeUndefined();
        expect(replaced.updatedAt >= made.updatedAt).toBe(true);
    });

    it('does not let a replace take the name of another template of the owner', async () => {
        await service.create('org-acme', form({ name: 'One' }));
        const two = await service.create('org-acme', form({ name: 'Two' }));

        await expect(service.replace('org-acme', two.id, form({ name: 'one' }))).rejects.toMatchObject({ status: 409 });
    });

    it('removes a template', async () => {
        const made = await service.create('org-acme', form());

        await service.remove('org-acme', made.id);

        await expect(service.get('org-acme', made.id)).rejects.toMatchObject({ status: 404 });
        expect(await service.list('org-acme')).toEqual([]);
    });
});
