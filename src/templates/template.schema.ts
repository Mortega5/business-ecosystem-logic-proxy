import { Prop } from '@nestjs/mongoose';

/**
 * What every kind of template keeps, whatever it holds: who owns it, its name and description, and the bookkeeping. A kind extends it
 * with its content (the text that was sent, opaque to the proxy) and with the fields derived from it that it can be listed by.
 */
export abstract class TemplateRecord {
    @Prop({ type: String, required: true })
    id!: string;

    /** The identity the request acts as: the organisation when the user acts for one, else the user. */
    @Prop({ type: String, required: true })
    ownerId!: string;

    @Prop({ type: String, required: true })
    name!: string;

    @Prop({ type: String })
    description?: string;

    /** Starts at 1 and goes up every time the template is saved, so that a copy can be told from the template that changed. */
    @Prop({ type: Number, required: true })
    version!: number;

    @Prop({ type: String, required: true })
    createdAt!: string;

    @Prop({ type: String, required: true })
    updatedAt!: string;
}
