import { All, Body, Delete, Get, HttpCode, Param, Post, Put, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import type { z } from 'zod';
import { NotFoundError } from '../common/domain-error';
import type { Page } from '../persistence/page';
import { JsonObjectBodyPipe } from '../tmf/json-body.pipe';
import { parseRequest } from '../tmf/schemas/parse';
import type { UpstreamUser } from '../tmf/upstream-headers';

/** The owner of what a request makes or reads: who it acts as. The route is private, so the authentication has put the user there. */
export const ownerOf = (req: Request): string => (req as Request & { user: UpstreamUser }).user.id;

/** What the controller asks of the service of its kind. */
export interface TemplateOperations<Form, ListQuery, View> {
    list(ownerId: string, query: ListQuery): Promise<Page<View>>;
    get(ownerId: string, id: string): Promise<View>;
    create(ownerId: string, form: Form): Promise<View>;
    replace(ownerId: string, id: string, form: Form): Promise<View>;
    remove(ownerId: string, id: string): Promise<void>;
}

/**
 * The routes that every kind of template has, the same for all: a page of the list, one template, make, replace whole and remove. The
 * template is private to its owner. A kind extends this, names its route and feature with `@Controller` and `@RequireFeature`, and says
 * how a form and a list query look; what it adds (a route of its own) goes in its class, so it comes before `:id` and not after it.
 * It also puts `@UseInterceptors(BodyTextInterceptor, PageHeaderInterceptor)` on its class, which is what reads the body as text
 * and sends the total of the list in `X-Total-Count`.
 */
export abstract class TemplateController<Form, ListQuery, View> {
    protected abstract readonly formSchema: z.ZodType<Form>;
    protected abstract readonly listQuerySchema: z.ZodType<ListQuery>;

    protected constructor(protected readonly templates: TemplateOperations<Form, ListQuery, View>) {}

    /** One page, as `limit`, `offset`, `sort` and the filters of the kind ask; the interceptor puts how many there are in all in `X-Total-Count`. */
    @Get()
    async list(@Req() req: Request, @Query() query: Record<string, unknown>): Promise<Page<View>> {
        return this.templates.list(ownerOf(req), parseRequest(this.listQuerySchema, query, 'Validation failed') as ListQuery);
    }

    @Get(':id')
    get(@Req() req: Request, @Param('id') id: string): Promise<View> {
        return this.templates.get(ownerOf(req), id);
    }

    @Post()
    @HttpCode(201)
    async create(@Req() req: Request, @Body(JsonObjectBodyPipe) body: string): Promise<View> {
        return this.templates.create(ownerOf(req), parseRequest(this.formSchema, JSON.parse(body), 'Validation failed') as Form);
    }

    @Put(':id')
    async replace(@Req() req: Request, @Param('id') id: string, @Body(JsonObjectBodyPipe) body: string): Promise<View> {
        return this.templates.replace(ownerOf(req), id, parseRequest(this.formSchema, JSON.parse(body), 'Validation failed') as Form);
    }

    @Delete(':id')
    @HttpCode(204)
    remove(@Req() req: Request, @Param('id') id: string): Promise<void> {
        return this.templates.remove(ownerOf(req), id);
    }

    // Nothing else is under the route of the kind
    @All(['', '{*path}'])
    closed(): never {
        throw new NotFoundError('Not found');
    }
}
