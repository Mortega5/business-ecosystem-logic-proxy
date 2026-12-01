import { z } from 'zod';
import { pageQuery } from '../common/paging/page-query';
import { baseViewOf, templateFormShape, templateSearchFilter, type TemplateView } from '../templates/template-form';
import { SORT_FIELDS, type PolicyTemplate } from './policy-template.schema';

/** The policy is kept as it is sent, so it has a size of its own. */
export const MAX_POLICY_CHARS = 100_000;

/** The uses a predefined policy can be meant for: where the portal asks for an ODRL policy. */
export const POLICY_USES = ['api', 'dataset', 'authorization', 'dsp-access', 'dsp-contract'] as const;
export type PolicyUse = (typeof POLICY_USES)[number];

/**
 * An ODRL policy: a JSON object that is kept as it was sent. That is the one thing asked of it; what a use needs of a policy (a permission, no
 * assignee…) is checked where it is used, because the user decides what is valid for what.
 */
const policy = z
    .record(z.string(), z.unknown())
    .refine(
        (value) => JSON.stringify(value).length <= MAX_POLICY_CHARS,
        `policy is too long (at most ${MAX_POLICY_CHARS} characters)`
    );

/** What is sent to make or to replace a template: the same, since a template is replaced whole. `appliesTo` left out or empty means all the uses. */
export const policyTemplateForm = z.object({
    ...templateFormShape,
    policy,
    appliesTo: z
        .array(z.enum(POLICY_USES))
        .default([])
        .transform((uses) => POLICY_USES.filter((use) => uses.includes(use)))
});

export type PolicyTemplateForm = z.infer<typeof policyTemplateForm>;

/** What the list is asked with: the query of every paginated list, plus the search by name. */
export const policyTemplateListQuery = pageQuery({
    sortFields: SORT_FIELDS,
    defaultSort: '-updatedAt',
    filters: templateSearchFilter
});

export type PolicyTemplateListQuery = z.infer<typeof policyTemplateListQuery>;

/** What the portal is given: never who owns it. */
export interface PolicyTemplateView extends TemplateView {
    policy: Record<string, unknown>;
    appliesTo: PolicyUse[];
}

export const viewOf = (kept: PolicyTemplate): PolicyTemplateView => ({
    ...baseViewOf(kept),
    policy: JSON.parse(kept.policyJson) as Record<string, unknown>,
    appliesTo: (kept.appliesTo ?? []) as PolicyUse[]
});
