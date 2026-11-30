import { All, Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Req, UseInterceptors } from '@nestjs/common';
import type { Request } from 'express';
import { NotFoundError } from '../common/domain-error';
import { RequireFeature } from '../features/require-feature';
import { BodyTextInterceptor } from '../tmf/body-text.interceptor';
import { JsonObjectBodyPipe } from '../tmf/json-body.pipe';
import { parseRequest } from '../tmf/schemas/parse';
import type { UpstreamUser } from '../tmf/upstream-headers';
import { credentialConfigForm, type CredentialConfigView } from './credential-config-form';
import { CredentialConfigService } from './credential-config.service';

/** The owner of what a request makes or reads: who it acts as. The route is private, so the authentication has put the user there. */
const ownerOf = (req: Request): string => (req as Request & { user: UpstreamUser }).user.id;

/**
 * The templates of credential configuration of the user, or of the organisation they act for. Only while the feature is on;
 * a template is private to its owner. Anything else under it is closed.
 */
@RequireFeature('credentialTemplates')
@UseInterceptors(BodyTextInterceptor)
@Controller('credentialConfigs')
export class CredentialConfigController {
    constructor(private readonly templates: CredentialConfigService) {}

    @Get()
    list(@Req() req: Request): Promise<CredentialConfigView[]> {
        return this.templates.list(ownerOf(req));
    }

    @Get(':id')
    get(@Req() req: Request, @Param('id') id: string): Promise<CredentialConfigView> {
        return this.templates.get(ownerOf(req), id);
    }

    @Post()
    @HttpCode(201)
    async create(@Req() req: Request, @Body(JsonObjectBodyPipe) body: string): Promise<CredentialConfigView> {
        return this.templates.create(ownerOf(req), parseRequest(credentialConfigForm, JSON.parse(body), 'Validation failed'));
    }

    @Put(':id')
    async replace(@Req() req: Request, @Param('id') id: string, @Body(JsonObjectBodyPipe) body: string): Promise<CredentialConfigView> {
        return this.templates.replace(ownerOf(req), id, parseRequest(credentialConfigForm, JSON.parse(body), 'Validation failed'));
    }

    @Delete(':id')
    @HttpCode(204)
    remove(@Req() req: Request, @Param('id') id: string): Promise<void> {
        return this.templates.remove(ownerOf(req), id);
    }

    // Nothing else is under /credentialConfigs
    @All(['', '{*path}'])
    closed(): never {
        throw new NotFoundError('Not found');
    }
}
