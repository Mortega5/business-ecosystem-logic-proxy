import { beforeEach, describe, expect, it } from 'vitest';
import { InMemoryRepository } from '../testing/in-memory.repository';
import type { CredentialConfigForm, CredentialConfigListQuery } from './credential-config-form';
import type { CredentialConfigRepository } from './credential-config.repository';
import type { CredentialConfig } from './credential-config.schema';
import { CredentialConfigService } from './credential-config.service';

/** The list as the controller asks for it when the client sends nothing but what it wants to change. */
const asked = (
    overrides: Partial<Omit<CredentialConfigListQuery, 'sort'>> & { sort?: string } = {}
): CredentialConfigListQuery => {
    const { sort = '-updatedAt', ...rest } = overrides;
    return {
        limit: 20,
        offset: 0,
        sort: {
            field: sort.replace(/^-/, '') as CredentialConfigListQuery['sort']['field'],
            direction: sort.startsWith('-') ? 'desc' : 'asc'
        },
        ...rest
    };
};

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

    it('lists only the ones of the owner, the last saved first, and says how many there are', async () => {
        const first = await service.create('org-acme', form({ name: 'First' }));
        await service.create('u-ana', form({ name: 'Ana' }));
        await new Promise((resolve) => setTimeout(resolve, 5));
        const second = await service.create('org-acme', form({ name: 'Second' }));

        const page = await service.list('org-acme', asked());
        expect(page.items.map((template) => template.id)).toEqual([second.id, first.id]);
        expect(page.total).toBe(2);
        expect((await service.list('u-ana', asked())).items.map((template) => template.name)).toEqual(['Ana']);
        expect(await service.list('org-other', asked())).toEqual({ items: [], total: 0 });
    });

    it('keeps the kind of credential of the configuration as a field of its own, and keeps it up to date', async () => {
        const made = await service.create('org-acme', form());
        expect(made.credentialsType).toBe('OperatorCredential');

        const replaced = await service.replace('org-acme', made.id, form({ config: { credentialsType: ' Other ' } }));
        const without = await service.create('org-acme', form({ name: 'Without', config: { claims: [] } }));

        expect(replaced.credentialsType).toBe('Other');
        expect(without.credentialsType).toBe('');
        expect(await service.types('org-acme')).toEqual(['Other']);
    });

    it('pages: a page of the size asked for from where it is asked, with the total of all of them', async () => {
        for (const name of ['d', 'a', 'c', 'b', 'e']) {
            await service.create('org-acme', form({ name }));
        }

        const first = await service.list('org-acme', asked({ sort: 'name', limit: 2 }));
        const second = await service.list('org-acme', asked({ sort: 'name', limit: 2, offset: 2 }));
        const last = await service.list('org-acme', asked({ sort: 'name', limit: 2, offset: 4 }));

        expect(first.items.map((template) => template.name)).toEqual(['a', 'b']);
        expect(second.items.map((template) => template.name)).toEqual(['c', 'd']);
        expect(last.items.map((template) => template.name)).toEqual(['e']);
        expect([first.total, second.total, last.total]).toEqual([5, 5, 5]);
    });

    it('sorts by name without regard to case, and by kind of credential, either way', async () => {
        await service.create('org-acme', form({ name: 'bravo', config: { credentialsType: 'Zeta' } }));
        await service.create('org-acme', form({ name: 'Alpha', config: { credentialsType: 'alpha' } }));
        await service.create('org-acme', form({ name: 'charlie', config: {} }));
        const names = async (sort: string) =>
            (await service.list('org-acme', asked({ sort }))).items.map((template) => template.name);

        expect(await names('name')).toEqual(['Alpha', 'bravo', 'charlie']);
        expect(await names('-name')).toEqual(['charlie', 'bravo', 'Alpha']);
        expect(await names('credentialsType')).toEqual(['charlie', 'Alpha', 'bravo']);
        expect(await names('-credentialsType')).toEqual(['bravo', 'Alpha', 'charlie']);
    });

    it('keeps only the kind of credential asked for, and counts only those', async () => {
        await service.create('org-acme', form({ name: 'One', config: { credentialsType: 'A' } }));
        await service.create('org-acme', form({ name: 'Two', config: { credentialsType: 'B' } }));
        await service.create('org-acme', form({ name: 'Three', config: { credentialsType: 'A' } }));
        await service.create('u-ana', form({ name: 'Ana', config: { credentialsType: 'A' } }));

        const page = await service.list('org-acme', asked({ sort: 'name', credentialsType: 'A' }));

        expect(page.items.map((template) => template.name)).toEqual(['One', 'Three']);
        expect(page.total).toBe(2);
    });

    it('tells the kinds of credential of the owner, once each and without the empty one', async () => {
        await service.create('org-acme', form({ name: 'One', config: { credentialsType: 'B' } }));
        await service.create('org-acme', form({ name: 'Two', config: { credentialsType: 'A' } }));
        await service.create('org-acme', form({ name: 'Three', config: { credentialsType: 'A' } }));
        await service.create('org-acme', form({ name: 'None', config: {} }));
        await service.create('u-ana', form({ name: 'Ana', config: { credentialsType: 'Z' } }));

        expect(await service.types('org-acme')).toEqual(['A', 'B']);
        expect(await service.types('org-other')).toEqual([]);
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
        expect((await service.list('org-acme', asked())).items).toEqual([]);
    });
});
