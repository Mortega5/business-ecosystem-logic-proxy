/** What to sort by and which way. */
export interface PageSort<Field extends string = string> {
    field: Field;
    direction: 'asc' | 'desc';
}

/** Which page of a list is wanted: in what order, where it starts and how long it is. */
export interface PageRequest<Field extends string = string> {
    sort: PageSort<Field>;
    offset: number;
    limit: number;
    /** Keeps only what has the text in the field, without regard to case. The text is plain text: nothing in it is a pattern. */
    contains?: { field: Field; text: string };
}

/**
 * One page of a list and how many there are in all. A controller returns it and `PageHeaderInterceptor` sends the items, with the total
 * in `X-Total-Count`, so that no controller sets the header itself.
 */
export class Page<T> {
    constructor(
        readonly items: T[],
        readonly total: number
    ) {}

    map<U>(change: (item: T) => U): Page<U> {
        return new Page(this.items.map(change), this.total);
    }
}
