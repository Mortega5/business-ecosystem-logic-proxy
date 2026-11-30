import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

/**
 * A credential configuration kept to be used again, as a template: the portal copies what is in it into the product it is
 * making. The copy is not a reference, and nothing here is told which product took it.
 *
 * `configJson` is the configuration as the text that was sent. It is opaque to the proxy, and a text cannot hold a key that
 * Mongo would take as an operator.
 */
@Schema({ collection: 'credentialconfigs', versionKey: false })
export class CredentialConfig {
    @Prop({ type: String, required: true })
    id!: string;

    /** The identity the request acts as: the organisation when the user acts for one, else the user. */
    @Prop({ type: String, required: true })
    ownerId!: string;

    @Prop({ type: String, required: true })
    name!: string;

    @Prop({ type: String })
    description?: string;

    @Prop({ type: String, required: true })
    configJson!: string;

    /**
     * The `credentialsType` of `config`, kept as a field of its own so that the templates can be filtered and sorted by it.
     * It is derived from `config` every time the template is saved and never comes from a client; it is empty when the
     * configuration has none (an empty text and not a missing field, which Mongo does not index the same way).
     */
    @Prop({ type: String, default: '' })
    credentialsType!: string;

    /** Starts at 1 and goes up every time the template is saved, so that a copy can be told from the template that changed. */
    @Prop({ type: Number, required: true })
    version!: number;

    @Prop({ type: String, required: true })
    createdAt!: string;

    @Prop({ type: String, required: true })
    updatedAt!: string;
}

export const CredentialConfigSchema = SchemaFactory.createForClass(CredentialConfig);

// What a template is read by: its owner and id, and the owner's templates of a kind
CredentialConfigSchema.index({ ownerId: 1, id: 1 }, { unique: true });
CredentialConfigSchema.index({ ownerId: 1, credentialsType: 1 });

/** What the templates can be sorted by. */
export const SORT_FIELDS = ['name', 'credentialsType', 'updatedAt'] as const;
export type SortField = (typeof SORT_FIELDS)[number];
