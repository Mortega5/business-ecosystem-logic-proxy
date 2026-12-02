import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { gzipSync } from 'node:zlib';
import type { PinoLogger } from 'nestjs-pino';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { enterRequest } from '../logging/request-id';
import { listenToMetricEvents, type MetricEvents } from '../metrics/metric-events';
import { AppConfigService } from '../config/app-config.service';
import type { AppConfig } from '../config/config.schema';
import { FetchUpstreamClient } from './fetch-upstream-client';
import { forwardableHeaders, UpstreamError } from './upstream-client';

interface Seen {
    method: string | undefined;
    url: string | undefined;
    headers: IncomingMessage['headers'];
    body: string;
}

let server: Server;
let port: number;
let seen: Seen | undefined;
let handler: (req: IncomingMessage, res: ServerResponse) => void;

const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), setContext: vi.fn() };

const clientFor = (baseUrl: string, timeoutMs = 1000): FetchUpstreamClient => {
    const url = new URL(baseUrl);
    const path = url.pathname === '/' ? '' : url.pathname;
    return new FetchUpstreamClient(
        new AppConfigService({
            upstreams: { timeoutMs, charging: { host: url.hostname, port: Number(url.port), path }, search: {} }
        } as unknown as AppConfig),
        logger as unknown as PinoLogger
    );
};

const reply = (res: ServerResponse, status: number, body: string, headers: Record<string, string> = {}): void => {
    res.writeHead(status, headers);
    res.end(body);
};

beforeAll(async () => {
    server = createServer((req, res) => {
        const chunks: Buffer[] = [];
        req.on('data', (chunk: Buffer) => chunks.push(chunk));
        req.on('end', () => {
            seen = { method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks).toString() };
            handler(req, res);
        });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    port = (server.address() as { port: number }).port;
});

afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
    seen = undefined;
    vi.clearAllMocks();
    handler = (_req, res) => reply(res, 200, '{"ok":true}', { 'content-type': 'application/json' });
});

describe('FetchUpstreamClient.send', () => {
    it('joins base url and path, repeats array query parameters and sends headers', async () => {
        const client = clientFor(`http://127.0.0.1:${port}/api/v4/`);

        const response = await client.send({
            upstream: 'charging',
            path: '/productOffering',
            query: { limit: '2', fields: ['name', 'id'] },
            headers: { 'x-nick-name': 'seller' }
        });

        expect(seen?.url).toBe('/api/v4/productOffering?limit=2&fields=name&fields=id');
        expect(seen?.headers['x-nick-name']).toBe('seller');
        expect(response).toMatchObject({ status: 200, body: '{"ok":true}' });
        expect(response.headers.get('content-type')).toBe('application/json');
    });

    it('gives back the bytes of a file untouched when the request is binary', async () => {
        const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xff, 0xfe, 0x00, 0x80]);
        handler = (_req, res) => {
            res.writeHead(200, { 'content-type': 'image/png' });
            res.end(bytes);
        };

        const response = await clientFor(`http://127.0.0.1:${port}`).send({
            upstream: 'charging',
            path: '/logo.png',
            binary: true
        });

        expect(Buffer.from(response.raw ?? [])).toEqual(bytes);
        expect(response.body).toBe('');
    });

    it('reads the answer as text, with no bytes kept, when the request is not binary', async () => {
        const response = await clientFor(`http://127.0.0.1:${port}`).send({ upstream: 'charging', path: '/x' });

        expect(response.body).toBe('{"ok":true}');
        expect(response.raw).toBeUndefined();
    });

    it('sends an empty path to the address as it was configured, with no slash added', async () => {
        const client = clientFor(`http://127.0.0.1:${port}/preview`);

        await client.send({ upstream: 'charging', path: '' });

        expect(seen?.url).toBe('/preview');
    });

    it('keeps the slash that the configured address ends with when the path is empty', async () => {
        const client = clientFor(`http://127.0.0.1:${port}/orders/preview/`);

        await client.send({ upstream: 'charging', path: '' });

        expect(seen?.url).toBe('/orders/preview/');
    });

    it('sends the body of a POST untouched', async () => {
        const client = clientFor(`http://127.0.0.1:${port}`);

        await client.send({
            upstream: 'charging',
            method: 'POST',
            path: '/orders',
            headers: { 'content-type': 'application/json' },
            body: '{"a": 1}'
        });

        expect(seen).toMatchObject({ method: 'POST', body: '{"a": 1}' });
    });

    it('resolves with non-2xx responses instead of throwing', async () => {
        handler = (_req, res) => reply(res, 404, '{"error":"missing"}');

        const response = await clientFor(`http://127.0.0.1:${port}`).send({ upstream: 'charging', path: '/x' });

        expect(response).toMatchObject({ status: 404, body: '{"error":"missing"}' });
    });

    describe('metrics', () => {
        const upstreamCall = vi.fn();
        let stop: () => void;

        beforeEach(() => {
            upstreamCall.mockClear();
            stop = listenToMetricEvents({ upstreamCall } as unknown as MetricEvents);
        });

        afterEach(() => stop());

        it('tells the class of the status of a call that was answered', async () => {
            handler = (_req, res) => reply(res, 404, '{}');

            await clientFor(`http://127.0.0.1:${port}`).send({ upstream: 'charging', method: 'POST', path: '/x' });

            expect(upstreamCall).toHaveBeenCalledWith('charging', 'POST', '4xx', expect.any(Number));
        });

        it('tells a timeout and a network failure as the outcome', async () => {
            handler = (_req, res) => {
                setTimeout(() => reply(res, 200, 'late'), 300);
            };
            await clientFor(`http://127.0.0.1:${port}`, 50)
                .send({ upstream: 'charging', path: '/slow' })
                .catch(() => undefined);
            await clientFor('http://127.0.0.1:1')
                .send({ upstream: 'charging', path: '/x' })
                .catch(() => undefined);

            expect(upstreamCall).toHaveBeenNthCalledWith(1, 'charging', 'GET', 'timeout', expect.any(Number));
            expect(upstreamCall).toHaveBeenNthCalledWith(2, 'charging', 'GET', 'network', expect.any(Number));
        });
    });

    it('does not follow redirects', async () => {
        handler = (_req, res) => reply(res, 302, '', { location: '/elsewhere' });

        const response = await clientFor(`http://127.0.0.1:${port}`).send({ upstream: 'charging', path: '/x' });

        expect(response.status).toBe(302);
        expect(response.headers.get('location')).toBe('/elsewhere');
    });

    it('rejects with a timeout error when the upstream is too slow', async () => {
        handler = (_req, res) => {
            setTimeout(() => reply(res, 200, 'late'), 300);
        };

        const error = await clientFor(`http://127.0.0.1:${port}`, 50)
            .send({ upstream: 'charging', path: '/slow' })
            .catch((e: unknown) => e);

        expect(error).toBeInstanceOf(UpstreamError);
        expect(error).toMatchObject({ kind: 'timeout', upstream: 'charging' });
    });

    it('rejects with a network error when nothing is listening', async () => {
        const error = await clientFor('http://127.0.0.1:1')
            .send({ upstream: 'charging', path: '/x' })
            .catch((e: unknown) => e);

        expect(error).toMatchObject({ kind: 'network', upstream: 'charging' });
    });

    it('fails clearly for an upstream that is not configured', async () => {
        await expect(clientFor(`http://127.0.0.1:${port}`).send({ upstream: 'search', path: '/x' })).rejects.toThrow(
            'Upstream "search" has no host'
        );
    });
});

describe('FetchUpstreamClient logging', () => {
    it('logs completed calls at debug with upstream, status and duration and masks sensitive parameters', async () => {
        await clientFor(`http://127.0.0.1:${port}`).send({
            upstream: 'charging',
            path: '/x',
            query: { code: 'secret' }
        });

        expect(logger.debug).toHaveBeenCalledTimes(1);
        expect(logger.info).not.toHaveBeenCalled();
        const [fields, message] = logger.debug.mock.calls[0] as [Record<string, unknown>, string];
        expect(message).toBe('upstream request completed');
        expect(fields).toMatchObject({ upstream: 'charging', method: 'GET', statusCode: 200 });
        expect(typeof fields.durationMs).toBe('number');
        expect(JSON.stringify(fields)).not.toContain('secret');
    });

    it('logs upstream server errors as warnings and failures as errors', async () => {
        handler = (_req, res) => reply(res, 502, 'bad gateway');
        await clientFor(`http://127.0.0.1:${port}`).send({ upstream: 'charging', path: '/x' });
        expect(logger.warn).toHaveBeenCalledTimes(1);
        expect(logger.warn.mock.calls[0]?.[0]).toMatchObject({ statusCode: 502, upstreamError: 'bad gateway' });

        await clientFor('http://127.0.0.1:1')
            .send({ upstream: 'charging', path: '/x' })
            .catch(() => undefined);
        expect(logger.error).toHaveBeenCalledTimes(1);
    });
});

describe('FetchUpstreamClient request id', () => {
    it('passes on the id of the request that is being served', async () => {
        enterRequest('req-77');
        await clientFor(`http://127.0.0.1:${port}`).send({ upstream: 'charging', path: '/x' });
        expect(seen?.headers['x-request-id']).toBe('req-77');
    });
});

describe('FetchUpstreamClient error detail', () => {
    it('adds what the upstream said to the log line of a refusal, and nothing of a success', async () => {
        handler = (_req, res) => reply(res, 422, '{"message":"The price is not valid","internal":"x"}');
        await clientFor(`http://127.0.0.1:${port}`).send({ upstream: 'charging', path: '/x' });
        const refused = logger.info.mock.calls.at(-1)?.[0] as Record<string, unknown>;
        expect(refused).toMatchObject({ statusCode: 422, upstreamError: 'The price is not valid' });
        expect(JSON.stringify(refused)).not.toContain('internal');

        handler = (_req, res) => reply(res, 200, '{"message":"fine"}');
        await clientFor(`http://127.0.0.1:${port}`).send({ upstream: 'charging', path: '/x' });
        expect(logger.debug.mock.calls.at(-1)?.[0]).not.toHaveProperty('upstreamError');
    });
});

describe('UpstreamClient.json', () => {
    it('parses the body of a successful response', async () => {
        await expect(clientFor(`http://127.0.0.1:${port}`).json({ upstream: 'charging', path: '/x' })).resolves.toEqual(
            {
                ok: true
            }
        );
    });

    it('rejects non-2xx responses keeping status and body', async () => {
        handler = (_req, res) => reply(res, 409, '{"error":"conflict"}');

        const error = await clientFor(`http://127.0.0.1:${port}`)
            .json({ upstream: 'charging', path: '/x' })
            .catch((e: unknown) => e);

        expect(error).toMatchObject({ kind: 'http', status: 409, body: '{"error":"conflict"}' });
    });

    it('returns undefined for an empty body', async () => {
        handler = (_req, res) => reply(res, 204, '');

        await expect(
            clientFor(`http://127.0.0.1:${port}`).json({ upstream: 'charging', path: '/x' })
        ).resolves.toBeUndefined();
    });
});

describe('forwardableHeaders', () => {
    it('drops hop-by-hop headers and the encoding of an already decoded body', async () => {
        handler = (_req, res) =>
            reply(res, 200, gzipSync('{"zipped":true}') as unknown as string, {
                'content-type': 'application/json',
                'content-encoding': 'gzip',
                'x-total-count': '7'
            });

        const response = await clientFor(`http://127.0.0.1:${port}`).send({ upstream: 'charging', path: '/x' });

        expect(response.body).toBe('{"zipped":true}');
        const forwarded = forwardableHeaders(response.headers);
        expect(forwarded).toMatchObject({ 'content-type': 'application/json', 'x-total-count': '7' });
        expect(forwarded).not.toHaveProperty('content-encoding');
        expect(forwarded).not.toHaveProperty('content-length');
        expect(forwarded).not.toHaveProperty('connection');
    });
});

describe('a path that tries to leave its API', () => {
    const base = () => `http://127.0.0.1:${port}/tmf-api/documentManagement/v4`;

    it.each([
        '/../../productCatalogManagement/v4/productOffering',
        '/%2e%2e/%2e%2e/productCatalogManagement/v4/productOffering',
        '/documentSpecification/..%2f..%2fproductCatalogManagement',
        '/..;/productCatalogManagement',
        '/a?x=y'
    ])('never reaches the server: %s', async (path) => {
        seen = undefined;
        await expect(clientFor(base()).send({ upstream: 'charging', path })).rejects.toMatchObject({
            status: 400,
            message: 'Invalid request path'
        });
        expect(seen).toBeUndefined();
    });

    it('applies to what a service builds from a client supplied id', async () => {
        seen = undefined;
        const id = '../../productCatalogManagement/v4/productOffering';
        await expect(
            clientFor(base()).send({ upstream: 'charging', path: `/documentSpecification/${id}` })
        ).rejects.toMatchObject({ status: 400 });
        expect(seen).toBeUndefined();
    });
});
