import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { lastValueFrom, of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { Page } from '../../persistence/page';
import { PageHeaderInterceptor } from './page-header.interceptor';

const run = async (result: unknown) => {
    const headers: Record<string, string> = {};
    const context = {
        switchToHttp: () => ({
            getResponse: () => ({ setHeader: (name: string, value: string) => (headers[name] = value) })
        })
    } as unknown as ExecutionContext;
    const handler: CallHandler = { handle: () => of(result) };
    return { body: await lastValueFrom(new PageHeaderInterceptor().intercept(context, handler)), headers };
};

describe('PageHeaderInterceptor', () => {
    it('sends the items of a page, with how many there are in all in X-Total-Count', async () => {
        const { body, headers } = await run(new Page([{ id: 'a' }, { id: 'b' }], 42));

        expect(body).toEqual([{ id: 'a' }, { id: 'b' }]);
        expect(headers['X-Total-Count']).toBe('42');
    });

    it('says 0 for an empty page, and not that the header is missing', async () => {
        const { body, headers } = await run(new Page([], 0));

        expect(body).toEqual([]);
        expect(headers['X-Total-Count']).toBe('0');
    });

    it('lets through, untouched and with no header, whatever is not a page', async () => {
        for (const value of [[1, 2], { items: [1], total: 1 }, 'text', undefined]) {
            const { body, headers } = await run(value);

            expect(body).toBe(value);
            expect(headers).toEqual({});
        }
    });
});
