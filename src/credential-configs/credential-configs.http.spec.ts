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
import { CredentialConfigController } from './credential-config.controller';
import { CredentialConfigRepository } from './credential-config.repository';
import type { CredentialConfig } from './credential-config.schema';
import { CredentialConfigService } from './credential-config.service';

const kept = new InMemoryRepository<CredentialConfig>();

/** The route as `CredentialConfigsModule` has it, with no database. */
@Module({
    controllers: [CredentialConfigController],
    providers: [
        CredentialConfigService,
        { provide: CredentialConfigRepository, useValue: kept },
        { provide: APP_GUARD, useClass: FeatureGuard }
    ]
})
class FakeCredentialConfigsModule {}

@Module({ imports: [AppConfigModule, LoggingModule, AuthModule, FakeFeaturesModule, FakeCredentialConfigsModule] })
class Root {}

const CONFIG = {
    credentialsType: 'OperatorCredential',
    claims: [{ name: 'roles', path: '$.roles[*]', allowedValues: ['OPERATOR'] }]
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
    fetch(`${url}/credentialConfigs${path}`, {
        method,
        headers: body === undefined ? headers : { ...headers, ...JSON_HEADERS },
        ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
const make = async (name = 'Operator', headers: Record<string, string> = LOGGED_IN): Promise<{ id: string }> =>
    (await (await call('POST', '', headers, { name, config: CONFIG })).json()) as { id: string };

beforeAll(async () => {
    app = await createApp(Root);
    useFakeLogin(app);
    await app.listen(0);
    url = await app.getUrl();
});

afterAll(() => app.close());

beforeEach(async () => {
    featuresOn.clear();
    featuresOn.add('credentialTemplates');
    await kept.deleteMany({});
});

describe('/credentialConfigs', () => {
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
                method === 'POST' || method === 'PUT' ? { name: 'A', config: CONFIG } : undefined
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

    it('makes a template (201) and tells it without its owner', async () => {
        const res = await call('POST', '', LOGGED_IN, {
            name: ' Operator ',
            description: 'For operators',
            config: CONFIG,
            ownerId: 'forged'
        });
        const body = (await res.json()) as Record<string, unknown>;

        expect(res.status).toBe(201);
        expect(body).toMatchObject({ name: 'Operator', description: 'For operators', config: CONFIG, version: 1 });
        expect(Object.keys(body)).not.toContain('ownerId');
        expect((await kept.find())[0]?.ownerId).toBe('u-ana');
    });

    it('refuses a body that is not valid (400) and a name the owner already has (409)', async () => {
        for (const body of [
            {},
            { name: 'A' },
            { name: 'A', config: [] },
            { name: 'A', config: {} },
            { name: 'A', config: { claims: [] } },
            { name: 'A', config: { credentialsType: '  ' } },
            { name: 'A', config: { credentialsType: 5 } },
            { name: '', config: CONFIG }
        ]) {
            expect((await call('POST', '', LOGGED_IN, body)).status, JSON.stringify(body)).toBe(400);
        }
        await make('Operator');

        expect((await call('POST', '', LOGGED_IN, { name: 'operator', config: CONFIG })).status).toBe(409);
        expect(await kept.count()).toBe(1);
    });

    it('lists, reads, replaces and removes the templates of the caller', async () => {
        const { id } = await make();

        const list = await call('GET', '');
        expect(list.status).toBe(200);
        expect(((await list.json()) as unknown[]).length).toBe(1);

        const one = await call('GET', `/${id}`);
        expect(one.status).toBe(200);
        expect(await one.json()).toMatchObject({ id, name: 'Operator', config: CONFIG, version: 1 });

        const replaced = await call('PUT', `/${id}`, LOGGED_IN, {
            name: 'Operator 2',
            config: { credentialsType: 'Other' }
        });
        expect(replaced.status).toBe(200);
        expect(await replaced.json()).toMatchObject({
            id,
            name: 'Operator 2',
            config: { credentialsType: 'Other' },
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

        expect(second.status).toBe(200);
        expect(second.headers.get('x-total-count')).toBe('5');
        expect(((await second.json()) as { name: string }[]).map((template) => template.name)).toEqual(['c', 'd']);
    });

    it('sorts, and keeps only the kind of credential asked for', async () => {
        const typed = async (name: string, credentialsType: string) =>
            call('POST', '', LOGGED_IN, { name, config: { credentialsType } });
        await typed('Bravo', 'Zeta');
        await typed('alpha', 'Alpha');
        await typed('Charlie', 'Zeta');
        const names = async (query: string) =>
            ((await (await call('GET', query)).json()) as { name: string }[]).map((template) => template.name);

        expect(await names('?sort=-name')).toEqual(['Charlie', 'Bravo', 'alpha']);
        expect(await names('?sort=credentialsType')).toEqual(['alpha', 'Bravo', 'Charlie']);
        expect(await names('?sort=name&credentialsType=Zeta')).toEqual(['Bravo', 'Charlie']);
        const filtered = await call('GET', '?credentialsType=Zeta');
        expect(filtered.headers.get('x-total-count')).toBe('2');
    });

    it('tells the kinds of credential of the templates of the caller, and only theirs', async () => {
        await call('POST', '', LOGGED_IN, { name: 'One', config: { credentialsType: 'B' } });
        await call('POST', '', LOGGED_IN, { name: 'Two', config: { credentialsType: 'A' } });
        await call('POST', '', AS_ORGANISATION, { name: 'Org', config: { credentialsType: 'Z' } });

        const res = await call('GET', '/types');

        expect(res.status).toBe(200);
        expect(await res.json()).toEqual(['A', 'B']);
        expect(await (await call('GET', '/types', AS_ORGANISATION)).json()).toEqual(['Z']);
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
        expect((await call('PUT', `/${id}`, LOGGED_IN, { name: 'one', config: CONFIG })).status).toBe(409);
    });

    it('is private to its owner: another user, or the organisation they act for, gets a 404 and changes nothing', async () => {
        const { id } = await make('Operator', LOGGED_IN);

        for (const [method, body] of [
            ['GET', undefined],
            ['PUT', { name: 'Mine', config: CONFIG }],
            ['DELETE', undefined]
        ] as const) {
            expect((await call(method, `/${id}`, AS_ORGANISATION, body)).status, method).toBe(404);
        }
        expect(await (await call('GET', '', AS_ORGANISATION)).json()).toEqual([]);
        expect((await call('GET', `/${id}`)).status).toBe(200);
    });

    it('closes everything else under it (404)', async () => {
        expect((await call('GET', '/a/b')).status).toBe(404);
        expect((await call('PATCH', '')).status).toBe(404);
    });
});
