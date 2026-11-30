import { z } from 'zod';
import type { PageSort } from '../../persistence/page';

export interface PageQueryOptions<Field extends string, Filters extends z.ZodRawShape> {
    /** What the list can be sorted by. Anything else is a 400, so a client cannot sort by a field it should not know about. */
    sortFields: readonly Field[];
    /** The order when the client does not say: a field, with `-` before it to go down. */
    defaultSort: Field | `-${Field}`;
    /** What the list can be filtered by, as zod types; they are optional and a value that is wrong is a 400. */
    filters?: Filters;
    defaultLimit?: number;
    /** The most one page can have; whoever needs all of them asks page after page. */
    maxLimit?: number;
}

const stripDirection = (sort: string): string => sort.replace(/^-/, '');

/**
 * The query of a paginated list, the same in every one: `limit` and `offset`, `sort` as the other lists of the portal have it (a field,
 * with `-` before it to go down) and the filters of the list. What is not in it is ignored, and what is wrong is a 400.
 */
export const pageQuery = <Field extends string, Filters extends z.ZodRawShape = Record<never, never>>(
    options: PageQueryOptions<Field, Filters>
) =>
    z.object({
        limit: z.coerce
            .number()
            .int()
            .min(1)
            .max(options.maxLimit ?? 200)
            .default(options.defaultLimit ?? 20),
        offset: z.coerce.number().int().min(0).default(0),
        sort: z
            .string()
            .default(options.defaultSort)
            .refine(
                (value) => (options.sortFields as readonly string[]).includes(stripDirection(value)),
                'sort is not a field to sort by'
            )
            .transform((value): PageSort<Field> => ({
                field: stripDirection(value) as Field,
                direction: value.startsWith('-') ? 'desc' : 'asc'
            })),
        ...((options.filters ?? {}) as Filters)
    });
