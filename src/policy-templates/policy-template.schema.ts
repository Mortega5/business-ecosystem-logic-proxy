import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { TemplateRecord } from '../templates/template.schema';

/**
 * An ODRL policy kept to be used again, as a template (the portal calls them predefined policies): the portal copies what is in it into the
 * field that is being filled. The copy is not a reference, and nothing here is told where it was used.
 *
 * `policyJson` is the policy as the text that was sent. It is opaque to the proxy, and a text cannot hold a key that Mongo would take as an
 * operator.
 */
@Schema({ collection: 'policytemplates', versionKey: false })
export class PolicyTemplate extends TemplateRecord {
    @Prop({ type: String, required: true })
    policyJson!: string;

    /** Which uses the policy is meant for (see `POLICY_USES`); empty means all of them. A hint for the pickers, not a rule. */
    @Prop({ type: [String], default: [] })
    appliesTo!: string[];
}

export const PolicyTemplateSchema = SchemaFactory.createForClass(PolicyTemplate);

// What a template is read by: its owner and id
PolicyTemplateSchema.index({ ownerId: 1, id: 1 }, { unique: true });

/** What the templates can be sorted by. */
export const SORT_FIELDS = ['name', 'updatedAt'] as const;
export type SortField = (typeof SORT_FIELDS)[number];
