import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { MongooseRepository } from '../persistence/mongoose.repository';
import { PolicyTemplate } from './policy-template.schema';

@Injectable()
export class PolicyTemplateRepository extends MongooseRepository<PolicyTemplate> {
    constructor(@InjectModel(PolicyTemplate.name) model: Model<PolicyTemplate>) {
        super(model);
    }
}
