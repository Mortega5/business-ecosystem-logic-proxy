import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { MongooseRepository } from '../persistence/mongoose.repository';
import { CredentialConfig } from './credential-config.schema';

@Injectable()
export class CredentialConfigRepository extends MongooseRepository<CredentialConfig> {
    constructor(@InjectModel(CredentialConfig.name) model: Model<CredentialConfig>) {
        super(model);
    }
}
