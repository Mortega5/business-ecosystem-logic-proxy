import { DomainError } from '../../common/domain-error';
import { isRecord } from '../related-party';

export const SUPPORT_SPECIFICATION_TYPE = 'SoftwareSupportPackageSpecification';
export const SUPPORT_SPECIFICATION_NAME = 'Global Software Support Package Specification';

const SUPPORT_CHARACTERISTICS: Record<string, unknown>[] = [
    {
        name: 'deploymentDefinition',
        description:
            "Deployment descriptor. 'type' is the kind of artifact being described (helm, docker or opennebula) and selects the sub-schema that 'properties' must follow. It does not choose the executor: where and how the artifact is deployed is decided by the target environment at deployment time.",
        valueType: 'DeploymentDefinition',
        configurable: false,
        minCardinality: 1,
        maxCardinality: 1
    },
    {
        name: 'artifactType',
        description: 'Nature of the deployment artifact. Determines which BPO executor is used.',
        valueType: 'string',
        configurable: false,
        minCardinality: 1,
        maxCardinality: 1,
        resourceSpecCharacteristicValue: [
            { isDefault: true, value: 'HelmChart' },
            { value: 'DockerCompose' },
            { value: 'DockerImage' },
            { value: 'OpenNebulaResource' }
        ]
    },
    {
        name: 'requiredEnvironmentType',
        description: 'Kind of target environment the artifact must be deployed on.',
        valueType: 'string',
        configurable: false,
        minCardinality: 1,
        maxCardinality: 1,
        resourceSpecCharacteristicValue: [
            { isDefault: true, value: 'kubernetes-cluster' },
            { value: 'docker-host' },
            { value: 'opennebula-cluster' }
        ]
    },
    {
        name: 'minimumRuntimeVersion',
        description: 'Minimum version of the runtime tool required (e.g. Helm >= 3.10, Docker >= 24.0).',
        valueType: 'string',
        configurable: false,
        minCardinality: 0,
        maxCardinality: 1
    }
];

/** The one specification that every software specification's support package refers to, created the first time it is needed. */
export const SUPPORT_SPECIFICATION = {
    name: SUPPORT_SPECIFICATION_NAME,
    '@type': SUPPORT_SPECIFICATION_TYPE,
    '@baseType': 'ResourceSpecification',
    lifecycleStatus: 'Launched',
    resourceSpecCharacteristic: structuredClone(SUPPORT_CHARACTERISTICS)
};

const valuesOf = (characteristic: Record<string, unknown>): Record<string, unknown>[] =>
    Array.isArray(characteristic['resourceSpecCharacteristicValue'])
        ? (characteristic['resourceSpecCharacteristicValue'] as Record<string, unknown>[])
        : [];

/**
 * The characteristics of a support package spec that was made before the current ones, with what it lacks added: a characteristic that is
 * missing, and the values of one that are missing. What is there is kept as it is, extra characteristics included, and a default of the
 * current ones is taken only by a characteristic that has none, so that it never has two. `undefined` when it lacks nothing.
 */
export const reconcileSupportCharacteristics = (existing: unknown): Record<string, unknown>[] | undefined => {
    const merged = (Array.isArray(existing) ? (existing as Record<string, unknown>[]) : []).map((characteristic) => ({
        ...characteristic
    }));
    let changed = false;
    for (const desired of SUPPORT_CHARACTERISTICS) {
        const current = merged.find((characteristic) => characteristic['name'] === desired['name']);
        if (current === undefined) {
            merged.push(structuredClone(desired));
            changed = true;
            continue;
        }
        const values = [...valuesOf(current)];
        const hasDefault = values.some((value) => value['isDefault'] === true);
        let added = false;
        for (const wanted of valuesOf(desired)) {
            if (values.some((value) => value['value'] === wanted['value'])) {
                continue;
            }
            values.push(
                wanted['isDefault'] === true && !hasDefault
                    ? { value: wanted['value'], isDefault: true }
                    : { value: wanted['value'] }
            );
            added = true;
        }
        if (added) {
            current['resourceSpecCharacteristicValue'] = values;
            changed = true;
        }
    }
    return changed ? merged : undefined;
};

// Release identity left the artifact descriptor: a chart carries no release name and no namespace, both are arguments to helm
// install, and keeping them in the package made every deployment of a product reuse one pair
const REMOVED_HELM_IDENTITY_FIELDS = ['releaseName', 'namespace'];

// The kinds of artifact that a deployment descriptor can describe: the `type` of the deployment definition schema
const DEPLOYMENT_DEFINITION_TYPES = ['helm', 'docker', 'opennebula'];

// Packages published before the schemas moved to their versioned address point their `@schemaLocation` at these gists. They are accepted
// so that those packages can still be edited, but the schema is not fetched
const LEGACY_SCHEMA_PREFIXES = ['https://gist.githubusercontent.com/vramperez/'];

export const isLegacySchemaLocation = (location: unknown): boolean =>
    typeof location === 'string' && LEGACY_SCHEMA_PREFIXES.some((prefix) => location.startsWith(prefix));

/** The deployment descriptor of a package and the schema its characteristic says it follows, when it says one. */
export interface DeploymentDefinition {
    definition: Record<string, unknown>;
    schemaLocation: unknown;
}

/**
 * The deployment descriptor of the characteristics, when there is one: a known type and a properties object, and a helm chart without
 * the release identity. `values` and `enforcedValues` are opaque YAML strings here; that they do not share a key is checked by the
 * portal. It is given back with its `@schemaLocation` so that it can be checked against that schema, which needs the network.
 */
export const validateDeploymentDefinition = (
    specification: Record<string, unknown>
): DeploymentDefinition | undefined => {
    const characteristics = specification['resourceCharacteristic'];
    if (characteristics === undefined || characteristics === null) {
        return undefined;
    }
    if (
        !Array.isArray(characteristics) ||
        characteristics.some((characteristic: unknown) => !isRecord(characteristic))
    ) {
        throw new DomainError('Invalid resourceCharacteristic format', 400);
    }
    const deployment = (characteristics as Record<string, unknown>[]).find(
        (characteristic) => characteristic['name'] === 'deploymentDefinition'
    );
    const definition = deployment?.['value'];
    if (!definition) {
        return undefined;
    }
    const properties = isRecord(definition) ? definition['properties'] : undefined;
    if (!isRecord(definition) || !definition['type'] || !isRecord(properties)) {
        throw new DomainError('deploymentDefinition must contain a type and a properties object', 422);
    }
    if (typeof definition['type'] !== 'string' || !DEPLOYMENT_DEFINITION_TYPES.includes(definition['type'])) {
        throw new DomainError(
            `deploymentDefinition.type must be one of ${DEPLOYMENT_DEFINITION_TYPES.join(', ')}`,
            422
        );
    }
    if (definition['type'] === 'helm') {
        const offending = REMOVED_HELM_IDENTITY_FIELDS.filter((field) => field in properties);
        if (offending.length > 0) {
            throw new DomainError(
                `deploymentDefinition.properties must not contain ${offending.join(' or ')}: the release identity is chosen per deployment and travels in the deployment order, not in the package`,
                422
            );
        }
    }
    return { definition, schemaLocation: deployment?.['@schemaLocation'] };
};
