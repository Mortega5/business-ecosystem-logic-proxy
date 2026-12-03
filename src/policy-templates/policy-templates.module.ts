import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PolicyTemplateController } from './policy-template.controller';
import { PolicyTemplateDefaultsService } from './policy-template-defaults.service';
import { PolicyTemplateRepository } from './policy-template.repository';
import { PolicyTemplate, PolicyTemplateSchema } from './policy-template.schema';
import { PolicyTemplateService } from './policy-template.service';

/** The templates of ODRL policy of the sellers, the predefined policies: `/policyTemplates`, while the feature is on. */
@Module({
    imports: [MongooseModule.forFeature([{ name: PolicyTemplate.name, schema: PolicyTemplateSchema }])],
    controllers: [PolicyTemplateController],
    providers: [PolicyTemplateRepository, PolicyTemplateService, PolicyTemplateDefaultsService]
})
export class PolicyTemplatesModule {}
