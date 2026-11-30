import { PATH_METADATA } from '@nestjs/common/constants';
import type { Request } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { NotFoundError } from '../common/domain-error';
import { REQUIRED_FEATURE } from '../features/require-feature';
import { CredentialConfigController } from './credential-config.controller';
import type { CredentialConfigService } from './credential-config.service';

const setup = () => {
    const templates = {
        list: vi.fn().mockResolvedValue([]),
        get: vi.fn().mockResolvedValue({ id: 'x' }),
        create: vi.fn().mockResolvedValue({ id: 'x' }),
        replace: vi.fn().mockResolvedValue({ id: 'x' }),
        remove: vi.fn().mockResolvedValue(undefined)
    };
    return { templates, controller: new CredentialConfigController(templates as unknown as CredentialConfigService) };
};
const as = (id: string): Request => ({ user: { id } }) as unknown as Request;
const json = (value: unknown): string => JSON.stringify(value);

describe('CredentialConfigController', () => {
    it('acts for whoever the request is made as: the organisation when the user acts for one', async () => {
        const { controller, templates } = setup();

        await controller.list(as('org-acme'));
        await controller.get(as('org-acme'), 'abc');
        await controller.remove(as('u-ana'), 'abc');

        expect(templates.list).toHaveBeenCalledWith('org-acme');
        expect(templates.get).toHaveBeenCalledWith('org-acme', 'abc');
        expect(templates.remove).toHaveBeenCalledWith('u-ana', 'abc');
    });

    it('makes and replaces from what is valid, trimmed, and keeps nothing else that is sent (the owner above all)', async () => {
        const { controller, templates } = setup();
        const config = { credentialsType: 'T', claims: [] };

        await controller.create(
            as('org-acme'),
            json({ name: '  Operator ', description: '', config, ownerId: 'forged', version: 9 })
        );
        await controller.replace(as('org-acme'), 'abc', json({ name: 'B', description: ' d ', config }));

        expect(templates.create).toHaveBeenCalledWith('org-acme', { name: 'Operator', config });
        expect(templates.replace).toHaveBeenCalledWith('org-acme', 'abc', { name: 'B', description: 'd', config });
    });

    it('refuses with a 400 what is not valid, and does not call the service', async () => {
        const { controller, templates } = setup();
        const config = { credentialsType: 'T' };
        const bodies = [
            {},
            { name: 'A' },
            { config },
            { name: '', config },
            { name: '   ', config },
            { name: 'x'.repeat(101), config },
            { name: 'A', description: 'x'.repeat(501), config },
            { name: 'A', config: [] },
            { name: 'A', config: 'text' },
            { name: 'A', config: null },
            { name: 'A', config: { big: 'x'.repeat(100_001) } }
        ];

        for (const body of bodies) {
            await expect(controller.create(as('org-acme'), json(body)), json(body).slice(0, 80)).rejects.toMatchObject({
                status: 400,
                message: 'Validation failed'
            });
        }
        expect(templates.create).not.toHaveBeenCalled();
    });

    it('is at /credentialConfigs and only while the feature is on', () => {
        expect(Reflect.getMetadata(PATH_METADATA, CredentialConfigController)).toBe('credentialConfigs');
        expect(Reflect.getMetadata(REQUIRED_FEATURE, CredentialConfigController)).toBe('credentialTemplates');
    });

    it('closes everything else under it', () => {
        expect(() => setup().controller.closed()).toThrow(NotFoundError);
    });
});
