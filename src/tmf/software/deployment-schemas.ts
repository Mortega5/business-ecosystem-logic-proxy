import { Injectable, Logger } from '@nestjs/common';
import Ajv, { type ErrorObject, type ValidateFunction } from 'ajv';
import addFormats from 'ajv-formats';
import { DomainError } from '../../common/domain-error';
import { AppConfigService } from '../../config/app-config.service';
import { outboundFetch } from '../../http-client/outbound-fetch';
import { type DeploymentDefinition, isLegacySchemaLocation } from './software-rules';

const FETCH_TIMEOUT_MS = 10_000;
const MAX_SCHEMA_BYTES = 1024 * 1024;
const MAX_REPORTED_ERRORS = 5;
const MAX_SHOWN_LOCATION = 200;

const normalized = (location: string): string | undefined => {
    try {
        return new URL(location).href;
    } catch {
        return undefined;
    }
};

// `https://*.example.org/schemas/`: the first label of the host is free
const WILDCARD_PLACE = /^(https?:)\/\/\*\.([^/?#@:*\s]+)(\/[^?#*\s]*)?$/i;

/**
 * Whether the address, already normalised, is inside the place of the allow list. A place is a directory, not the start of any name:
 * `https://a.example.org/schemas` is not `https://a.example.org/schemas-other`. When its host starts with `*.` that label is free, and it
 * is one label: `*.example.org` is `a.example.org` and neither `example.org` nor `a.b.example.org`.
 */
const isUnder = (location: string, prefix: string): boolean => {
    const wildcard = WILDCARD_PLACE.exec(prefix);
    if (wildcard === null) {
        const place = normalized(prefix);
        return place !== undefined && location.startsWith(place.endsWith('/') ? place : `${place}/`);
    }
    const [, protocol = '', domain = '', path = '/'] = wildcard;
    const directory = new URL(path, 'https://directory.invalid').pathname.replace(/\/?$/, '/');
    const address = new URL(location);
    const label = address.hostname.slice(0, address.hostname.length - domain.length - 1);
    return (
        address.protocol === protocol.toLowerCase() &&
        address.username === '' &&
        address.password === '' &&
        address.port === '' &&
        address.hostname.endsWith(`.${domain.toLowerCase()}`) &&
        label !== '' &&
        !label.includes('.') &&
        address.pathname.startsWith(directory)
    );
};

/** The body of the answer, read until it has more than the schemas of the model can have. */
const readLimited = async (response: Response): Promise<string> => {
    if (Number(response.headers.get('content-length')) > MAX_SCHEMA_BYTES) {
        throw new Error('The schema is too large');
    }
    const reader = response.body?.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (reader !== undefined) {
        const { done, value } = await reader.read();
        if (done) {
            break;
        }
        size += value.byteLength;
        if (size > MAX_SCHEMA_BYTES) {
            await reader.cancel();
            throw new Error('The schema is too large');
        }
        chunks.push(value);
    }
    return Buffer.concat(chunks).toString('utf8');
};

/**
 * The errors worth showing. The schema of the deployment is a `oneOf` keyed on `type`, so ajv also reports every branch that the value
 * was never meant to match: the branches that fail a `const` (the discriminator) go, with the `oneOf` and `if` summaries, and when
 * nothing is left the errors are shown as they are.
 */
const describeErrors = (errors: ErrorObject[]): string => {
    const branchOf = (error: ErrorObject): string | undefined => /^#\/oneOf\/(\d+)\//.exec(error.schemaPath)?.[1];
    const mismatched = new Set(
        errors.filter((error) => error.keyword === 'const' && branchOf(error) !== undefined).map(branchOf)
    );
    const relevant = errors.filter(
        (error) => !['oneOf', 'anyOf', 'if'].includes(error.keyword) && !mismatched.has(branchOf(error))
    );
    return (relevant.length === 0 ? errors : relevant)
        .slice(0, MAX_REPORTED_ERRORS)
        .map((error) => {
            const extra =
                typeof error.params['additionalProperty'] === 'string'
                    ? ` (${error.params['additionalProperty']})`
                    : '';
            return `${error.instancePath || '/'} ${error.message ?? 'is not valid'}${extra}`;
        })
        .join('; ');
};

/**
 * Checks the deployment descriptor of a package against the JSON Schema that its characteristic points to. The proxy fetches that
 * schema, so it is never an address that the client chose: only the one of the configuration and the ones that start with a prefix of
 * the allow list, which are versioned and never rewritten, so that a compiled schema is kept for good.
 */
@Injectable()
export class DeploymentSchemas {
    private readonly log = new Logger(DeploymentSchemas.name);
    // The pending compilation, so that two requests at once make one fetch
    private readonly validators = new Map<string, Promise<ValidateFunction>>();

    constructor(private readonly config: AppConfigService) {}

    async check({ definition, schemaLocation }: DeploymentDefinition): Promise<void> {
        if (schemaLocation === undefined || schemaLocation === null || schemaLocation === '') {
            return;
        }
        if (isLegacySchemaLocation(schemaLocation)) {
            this.log.debug('A deployment definition with a legacy schema location is accepted without the schema');
            return;
        }
        const location = typeof schemaLocation === 'string' ? normalized(schemaLocation) : undefined;
        if (location === undefined || !this.isAllowed(location)) {
            throw new DomainError(
                `deploymentDefinition @schemaLocation ${(typeof schemaLocation === 'string' ? schemaLocation : JSON.stringify(schemaLocation)).slice(0, MAX_SHOWN_LOCATION)} is not an allowed schema location; use ${this.config.catalog.deploymentDefinitionSchema}`,
                422
            );
        }
        const validate = await this.validatorFor(location);
        if (!validate(definition)) {
            throw new DomainError(
                `deploymentDefinition does not match the schema ${location}: ${describeErrors(validate.errors ?? [])}`,
                422
            );
        }
    }

    private isAllowed(location: string): boolean {
        const { deploymentDefinitionSchema, schemaAllowList } = this.config.catalog;
        if (location === normalized(deploymentDefinitionSchema)) {
            return true;
        }
        return schemaAllowList.some((prefix) => isUnder(location, prefix));
    }

    private validatorFor(location: string): Promise<ValidateFunction> {
        let pending = this.validators.get(location);
        if (pending === undefined) {
            pending = this.compile(location);
            this.validators.set(location, pending);
            // A failure is not kept: the next request tries again
            pending.catch(() => {
                if (this.validators.get(location) === pending) {
                    this.validators.delete(location);
                }
            });
        }
        return pending;
    }

    private async compile(location: string): Promise<ValidateFunction> {
        let text: string;
        try {
            const response = await outboundFetch(
                'schemas',
                location,
                {
                    headers: { accept: 'application/json' },
                    redirect: 'error',
                    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
                },
                { passRequestId: false }
            );
            if (!response.ok) {
                throw new Error(`The schema was answered with ${response.status}`);
            }
            text = await readLimited(response);
        } catch (error) {
            this.log.error(
                { err: error, schema: location },
                'The schema of the deployment definition could not be retrieved'
            );
            throw new DomainError(
                `The deploymentDefinition schema ${location} could not be retrieved, try again later`,
                503
            );
        }
        try {
            // One Ajv for each schema: two addresses may serve documents with the same $id
            const ajv = new Ajv({ strict: false, allErrors: true });
            addFormats(ajv);
            return ajv.compile(JSON.parse(text) as object);
        } catch (error) {
            this.log.error(
                { err: error, schema: location },
                'The schema of the deployment definition is not a valid JSON Schema'
            );
            throw new DomainError(`The deploymentDefinition schema ${location} is not a valid JSON Schema`, 500);
        }
    }
}
