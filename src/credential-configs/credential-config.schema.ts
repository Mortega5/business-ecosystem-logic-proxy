import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { TemplateRecord } from '../templates/template.schema';

/**
 * A credential configuration kept to be used again, as a template: the portal copies what is in it into the product it is
 * making. The copy is not a reference, and nothing here is told which product took it.
 *
 * `configJson` is the configuration as the text that was sent. It is opaque to the proxy, and a text cannot hold a key that
 * Mongo would take as an operator.
 */
@Schema({ collection: 'credentialconfigs', versionKey: false })
export class CredentialConfig extends TemplateRecord {
    @Prop({ type: String, required: true })
    configJson!: string;

    /**
     * The `credentialsType` of `config`, kept as a field of its own so that the templates can be filtered and sorted by it.
     * It is derived from `config` every time the template is saved and never comes from a client; it is empty when the
     * configuration has none (an empty text and not a missing field, which Mongo does not index the same way).
     */
    @Prop({ type: String, default: '' })
    credentialsType!: string;

    /** Loaded from the configuration: the API does not change or remove it. Starts as `false`. */
    @Prop({ type: Boolean, default: false })
    readOnly!: boolean;

    /** The administrator's switch of a template of the platform. The ones of a user are always `true`. */
    @Prop({ type: Boolean, default: true })
    enabled!: boolean;
}

export const CredentialConfigSchema = SchemaFactory.createForClass(CredentialConfig);

// What a template is read by: its owner and id, and the owner's templates of a kind
CredentialConfigSchema.index({ ownerId: 1, id: 1 }, { unique: true });
CredentialConfigSchema.index({ ownerId: 1, credentialsType: 1 });

/** What the templates can be sorted by. */
export const SORT_FIELDS = ['name', 'credentialsType', 'updatedAt'] as const;
export type SortField = (typeof SORT_FIELDS)[number];
