import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AuthModule } from '../auth/auth.module';
import { createApp } from '../bootstrap';
import { AppConfigModule } from '../config/app-config.module';
import { FeatureGuard } from '../features/feature.guard';
import { LoggingModule } from '../logging/logging.module';
import { FakeFeaturesModule, featuresOn } from '../testing/fake-features';
import { AS_ORGANISATION, LOGGED_IN, useFakeLogin } from '../testing/fake-login';
import { InMemoryRepository } from '../testing/in-memory.repository';
import { PolicyTemplateController } from './policy-template.controller';
import { PolicyTemplateRepository } from './policy-template.repository';
import type { PolicyTemplate } from './policy-template.schema';
import { PolicyTemplateService } from './policy-template.service';

const kept = new InMemoryRepository<PolicyTemplate>();

/** The route as `PolicyTemplatesModule` has it, with no database. */
@Module({
    controllers: [PolicyTemplateController],
    providers: [
        PolicyTemplateService,
        { provide: PolicyTemplateRepository, useValue: kept },
        { provide: APP_GUARD, useClass: FeatureGuard }
    ]
})
class FakePolicyTemplatesModule {}

@Module({ imports: [AppConfigModule, LoggingModule, AuthModule, FakeFeaturesModule, FakePolicyTemplatesModule] })
class Root {}

const POLICY = {
    '@context': { odrl: 'http://www.w3.org/ns/odrl/2/' },
    '@type': 'odrl:Policy',
    'odrl:permission': { 'odrl:action': { '@id': 'odrl:read' } }
};
const JSON_HEADERS = { 'content-type': 'application/json' };
let app: NestExpressApplication;
let url: string;

const call = (
    method: string,
    path: string,
    headers: Record<string, string> = LOGGED_IN,
    body?: unknown
): Promise<Response> =>
    fetch(`${url}/policyTemplates${path}`, {
        method,
        headers: body === undefined ? headers : { ...headers, ...JSON_HEADERS },
        ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
const make = async (name = 'Read only', headers: Record<string, string> = LOGGED_IN): Promise<{ id: string }> =>
    (await (await call('POST', '', headers, { name, policy: POLICY })).json()) as { id: string };
const names = async (query: string): Promise<string[]> =>
    ((await (await call('GET', query)).json()) as { name: string }[]).map((template) => template.name);

beforeAll(async () => {
    app = await createApp(Root);
    useFakeLogin(app);
    await app.listen(0);
    url = await app.getUrl();
});

afterAll(() => app.close());

beforeEach(async () => {
    featuresOn.clear();
    featuresOn.add('policyTemplates');
    await kept.deleteMany({});
});

describe('/policyTemplates', () => {
    it('does not exist while the feature is off', async () => {
        featuresOn.clear();

        for (const [method, path] of [
            ['GET', ''],
            ['POST', ''],
            ['GET', '/x'],
            ['PUT', '/x'],
            ['DELETE', '/x']
        ] as const) {
            const res = await call(
                method,
                path,
                LOGGED_IN,
                method === 'POST' || method === 'PUT' ? { name: 'A', policy: POLICY } : undefined
            );
            expect(res.status, `${method} ${path}`).toBe(404);
        }
        expect(await kept.count()).toBe(0);
    });

    it('is private', async () => {
        for (const [method, path] of [
            ['GET', ''],
            ['POST', ''],
            ['GET', '/x'],
            ['PUT', '/x'],
            ['DELETE', '/x']
        ] as const) {
            expect((await call(method, path, {})).status, `${method} ${path}`).toBe(401);
        }
    });

    it('makes a template (201) and tells it without its owner, with every use when none is said', async () => {
        const res = await call('POST', '', LOGGED_IN, {
            name: ' Read only ',
            description: 'Anyone can read',
            policy: POLICY,
            ownerId: 'forged'
        });
        const body = (await res.json()) as Record<string, unknown>;

        expect(res.status).toBe(201);
        expect(body).toMatchObject({
            name: 'Read only',
            description: 'Anyone can read',
            policy: POLICY,
            appliesTo: [],
            version: 1
        });
        expect(Object.keys(body)).not.toContain('ownerId');
        expect((await kept.find())[0]?.ownerId).toBe('u-ana');
    });

    it('keeps the uses it is meant for, once each and in the order of the list of uses', async () => {
        const res = await call('POST', '', LOGGED_IN, {
            name: 'Dataset or API',
            policy: POLICY,
            appliesTo: ['dataset', 'api', 'dataset']
        });

        expect(((await res.json()) as { appliesTo: string[] }).appliesTo).toEqual(['api', 'dataset']);
    });

    it('knows the uses of an authorization policy of a product and of the data space offer, and orders them as the list of uses does', async () => {
        const res = await call('POST', '', LOGGED_IN, {
            name: 'All the uses',
            policy: POLICY,
            appliesTo: ['dsp-contract', 'authorization', 'dsp-access', 'dataset', 'api']
        });

        expect(((await res.json()) as { appliesTo: string[] }).appliesTo).toEqual([
            'api',
            'dataset',
            'authorization',
            'dsp-access',
            'dsp-contract'
        ]);
    });

    it('refuses a body that is not valid (400) and a name the owner already has (409)', async () => {
        for (const body of [
            {},
            { name: 'A' },
            { name: 'A', policy: [] },
            { name: 'A', policy: 'text' },
            { name: 'A', policy: POLICY, appliesTo: ['somewhere'] },
            { name: 'A', policy: POLICY, appliesTo: 'api' },
            { name: '', policy: POLICY }
        ]) {
            expect((await call('POST', '', LOGGED_IN, body)).status, JSON.stringify(body)).toBe(400);
        }
        await make('Read only');

        expect((await call('POST', '', LOGGED_IN, { name: 'read ONLY', policy: POLICY })).status).toBe(409);
        expect(await kept.count()).toBe(1);
    });

    it('keeps a policy as it was sent, even one that is not ODRL', async () => {
        const odd = { 'odrl:uid': 'urn:uuid:1', nested: { $where: 'x', 'a.b': [1, { c: null }] } };

        const { id } = (await (await call('POST', '', LOGGED_IN, { name: 'Odd', policy: odd })).json()) as {
            id: string
        };

        expect(await (await call('GET', `/${id}`)).json()).toMatchObject({ policy: odd });
    });

    it('lists, reads, replaces whole and removes the templates of the caller', async () => {
        const { id } = await make();

        expect(((await (await call('GET', '')).json()) as unknown[]).length).toBe(1);
        expect(await (await call('GET', `/${id}`)).json()).toMatchObject({
            id,
            name: 'Read only',
            policy: POLICY,
            version: 1
        });

        const replaced = await call('PUT', `/${id}`, LOGGED_IN, {
            name: 'Read only 2',
            policy: { '@type': 'odrl:Set' },
            appliesTo: ['api']
        });
        expect(replaced.status).toBe(200);
        expect(await replaced.json()).toMatchObject({
            id,
            name: 'Read only 2',
            policy: { '@type': 'odrl:Set' },
            appliesTo: ['api'],
            version: 2
        });

        expect((await call('DELETE', `/${id}`)).status).toBe(204);
        expect((await call('GET', `/${id}`)).status).toBe(404);
    });

    it('says how many templates there are in X-Total-Count and gives the page asked for', async () => {
        for (const name of ['d', 'a', 'c', 'b', 'e']) {
            await make(name);
        }

        const second = await call('GET', '?sort=name&limit=2&offset=2');

        expect(second.headers.get('x-total-count')).toBe('5');
        expect(await names('?sort=name&limit=2&offset=2')).toEqual(['c', 'd']);
        expect(await names('?sort=-name&limit=2')).toEqual(['e', 'd']);
    });

    it('searches by name, without regard to case and taking the text as plain text, and counts what it found', async () => {
        for (const name of ['Read only', 'Read and write', 'Pay per use', 'Any (all)']) {
            await make(name);
        }

        expect(await names('?sort=name&q=READ')).toEqual(['Read and write', 'Read only']);
        expect((await call('GET', '?q=read')).headers.get('x-total-count')).toBe('2');
        expect(await names('?sort=name&q=(all)')).toEqual(['Any (all)']);
        expect(await names('?q=.*')).toEqual([]);
        expect(await names('?sort=name&q=')).toHaveLength(4);
    });

    it('answers 400 to a query that is not valid', async () => {
        for (const query of ['?limit=0', '?limit=201', '?offset=-1', '?sort=ownerId', '?limit=x']) {
            expect((await call('GET', query)).status, query).toBe(400);
        }
    });

    it('answers 400 to a replace that is not valid and 409 to a name that another template has', async () => {
        await make('One');
        const { id } = await make('Two');

        expect((await call('PUT', `/${id}`, LOGGED_IN, { name: 'Two' })).status).toBe(400);
        expect((await call('PUT', `/${id}`, LOGGED_IN, { name: 'one', policy: POLICY })).status).toBe(409);
    });

    it('is private to its owner: another user, or the organisation they act for, gets a 404 and changes nothing', async () => {
        const { id } = await make('Read only', LOGGED_IN);

        for (const [method, body] of [
            ['GET', undefined],
            ['PUT', { name: 'Mine', policy: POLICY }],
            ['DELETE', undefined]
        ] as const) {
            expect((await call(method, `/${id}`, AS_ORGANISATION, body)).status, method).toBe(404);
        }
        expect(await (await call('GET', '', AS_ORGANISATION)).json()).toEqual([]);
        expect((await call('GET', `/${id}`)).status).toBe(200);
    });

    it('has no route of kinds: what is under it that is not a template is closed (404)', async () => {
        expect((await call('GET', '/a/b')).status).toBe(404);
        expect((await call('PATCH', '')).status).toBe(404);
    });
});
