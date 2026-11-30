import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { pageQuery } from './page-query';

const query = pageQuery({
    sortFields: ['name', 'updatedAt'] as const,
    defaultSort: '-updatedAt',
    filters: { kind: z.string().max(5).optional() }
});

describe('pageQuery', () => {
    it('asks for the first 20, in the default order, when nothing is said', () => {
        expect(query.parse({})).toEqual({ limit: 20, offset: 0, sort: { field: 'updatedAt', direction: 'desc' } });
    });

    it('reads limit, offset, sort and the filters from the text of a query string', () => {
        expect(query.parse({ limit: '50', offset: '100', sort: 'name', kind: 'A' })).toEqual({
            limit: 50,
            offset: 100,
            sort: { field: 'name', direction: 'asc' },
            kind: 'A'
        });
    });

    it('goes down with a - before the field', () => {
        expect(query.parse({ sort: '-name' }).sort).toEqual({ field: 'name', direction: 'desc' });
    });

    it('ignores what it does not know', () => {
        expect(Object.keys(query.parse({ other: 'x', ownerId: 'someone' })).toSorted()).toEqual([
            'limit',
            'offset',
            'sort'
        ]);
    });

    it('refuses a field that is not one to sort by, so that a client cannot sort by what it should not know', () => {
        for (const sort of ['password', '-ownerId', '', '--name', 'name,updatedAt', '$natural']) {
            expect(query.safeParse({ sort }).success, sort).toBe(false);
        }
    });

    it('refuses a limit or an offset that is not a whole number in range, and a filter that is wrong', () => {
        for (const bad of [
            { limit: '0' },
            { limit: '201' },
            { limit: '2.5' },
            { limit: 'many' },
            { offset: '-1' },
            { kind: 'toolong' },
            { kind: ['a'] },
            { sort: { $ne: 1 } }
        ]) {
            expect(query.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
        }
    });

    it('takes its own default and maximum page size when it is given them', () => {
        const small = pageQuery({ sortFields: ['name'] as const, defaultSort: 'name', defaultLimit: 5, maxLimit: 10 });

        expect(small.parse({}).limit).toBe(5);
        expect(small.safeParse({ limit: '11' }).success).toBe(false);
        expect(small.safeParse({ limit: '10' }).success).toBe(true);
    });
});
