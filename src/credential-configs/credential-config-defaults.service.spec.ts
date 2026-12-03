import { beforeEach, describe, expect, it } from 'vitest';
import type { AppConfigService } from '../config/app-config.service';
import { SYSTEM_OWNER } from '../templates/system-owner';
import { InMemoryRepository } from '../testing/in-memory.repository';
import { CredentialConfigDefaultsService } from './credential-config-defaults.service';
import type { CredentialConfigRepository } from './credential-config.repository';
import type { CredentialConfig } from './credential-config.schema';

const CONFIG = {
    credentialsType: 'OperatorCredential',
    claims: [{ name: 'roles', path: '$.roles[*]', allowedValues: ['OPERATOR'] }]
};
const ENTRY = { name: 'Operator', description: 'For operators', config: CONFIG };

const warnings: string[] = [];
const logger = {
    setContext: () => undefined,
    info: () => undefined,
    warn: (message: string) => warnings.push(message)
};

let kept: InMemoryRepository<CredentialConfig>;
let defaults: CredentialConfigDefaultsService;
const apply = (entries: Record<string, unknown>) => defaults.apply(entries);
const platformRecords = () => kept.find({ ownerId: SYSTEM_OWNER });

beforeEach(() => {
    warnings.length = 0;
    kept = new InMemoryRepository<CredentialConfig>();
    defaults = new CredentialConfigDefaultsService(
        { credentialTemplates: { enabled: true, defaults: {} } } as unknown as AppConfigService,
        kept as unknown as CredentialConfigRepository,
        logger as never
    );
});

describe('the predefined credential configurations that the platform ships', () => {
    it('makes one template of the platform for each entry, read-only, enabled, with a stable id', async () => {
        await apply({ operator: ENTRY });

        const [made] = await platformRecords();
        expect(made).toMatchObject({
            id: 'default:operator',
            ownerId: SYSTEM_OWNER,
            name: 'Operator',
            description: 'For operators',
            credentialsType: 'OperatorCredential',
            readOnly: true,
            enabled: true,
            version: 1
        });
        expect(JSON.parse(made!.configJson)).toEqual(CONFIG);
    });

    it('does nothing the second time, and keeps what an administrator switched off', async () => {
        await apply({ operator: ENTRY });
        await kept.updateOne({ id: 'default:operator' }, { enabled: false });
        const first = (await platformRecords())[0]!;

        await apply({ operator: ENTRY });

        const [again] = await platformRecords();
        expect(await platformRecords()).toHaveLength(1);
        expect(again).toEqual(first);
        expect(again).toMatchObject({ enabled: false, version: 1 });
    });

    it('updates an entry that changed and goes up its version, still keeping the switch', async () => {
        await apply({ operator: ENTRY });
        await kept.updateOne({ id: 'default:operator' }, { enabled: false });

        await apply({
            operator: { ...ENTRY, name: 'Operators', config: { ...CONFIG, credentialsType: 'OtherCredential' } }
        });

        expect(await platformRecords()).toMatchObject([
            { name: 'Operators', credentialsType: 'OtherCredential', version: 2, enabled: false, readOnly: true }
        ]);
    });

    it('takes away what the configuration does not have any more: removed, `enabled: false` or `null`', async () => {
        await apply({
            a: { ...ENTRY, name: 'A' },
            b: { ...ENTRY, name: 'B' },
            c: { ...ENTRY, name: 'C' },
            d: { ...ENTRY, name: 'D' }
        });

        await apply({ a: { ...ENTRY, name: 'A' }, b: { enabled: false }, c: null });

        expect((await platformRecords()).map((record) => record.id)).toEqual(['default:a']);
    });

    it('never touches what an administrator made, or what somebody owns', async () => {
        const base = {
            configJson: '{}',
            credentialsType: 'X',
            version: 1,
            createdAt: 'x',
            updatedAt: 'x'
        };
        await kept.create({
            ...base,
            id: 'uuid-1',
            ownerId: SYSTEM_OWNER,
            name: 'Made by an administrator',
            readOnly: false,
            enabled: true
        } as CredentialConfig);
        await kept.create({
            ...base,
            id: 'default:mine',
            ownerId: 'u-ana',
            name: 'Ana',
            readOnly: false,
            enabled: true
        } as CredentialConfig);

        await apply({});

        expect(await kept.count()).toBe(2);
    });

    it('is a layered configuration: `enabled: true` is not needed, and a layer can switch an entry off by itself', async () => {
        await apply({ operator: { ...ENTRY, enabled: true }, other: { ...ENTRY, name: 'Other' } });
        expect(await platformRecords()).toHaveLength(2);

        await apply({ operator: { enabled: false }, other: { ...ENTRY, name: 'Other' } });

        expect((await platformRecords()).map((record) => record.id)).toEqual(['default:other']);
    });

    it('ignores an entry with nothing in it, with a warning, and does not stop', async () => {
        await apply({ empty: {}, operator: ENTRY });

        expect((await platformRecords()).map((record) => record.id)).toEqual(['default:operator']);
        expect(warnings.join(' ')).toContain('credentialTemplates.defaults.empty');
    });

    it('stops with the key in the message when an entry is not valid, and changes nothing', async () => {
        await apply({ operator: ENTRY });

        for (const bad of [
            { config: CONFIG },
            { name: 'No config' },
            { name: 'List', config: [] },
            { name: 'No kind', config: { claims: [] } },
            { name: 'Blank kind', config: { credentialsType: '  ' } },
            'text'
        ]) {
            await expect(apply({ operator: ENTRY, broken: bad })).rejects.toThrow(
                'credentialTemplates.defaults.broken'
            );
        }
        expect((await platformRecords()).map((record) => record.id)).toEqual(['default:operator']);
    });

    it('refuses two entries with the same name', async () => {
        await expect(apply({ one: ENTRY, two: { ...ENTRY, name: 'operATOR' } })).rejects.toThrow(
            'credentialTemplates.defaults.two has the same name as one'
        );
    });
});
