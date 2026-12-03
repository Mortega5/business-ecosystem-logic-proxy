import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CredentialConfigController } from './credential-config.controller';
import { CredentialConfigDefaultsService } from './credential-config-defaults.service';
import { CredentialConfigRepository } from './credential-config.repository';
import { CredentialConfig, CredentialConfigSchema } from './credential-config.schema';
import { CredentialConfigService } from './credential-config.service';

/** The templates of credential configuration of the sellers: `/credentialConfigs`, while the feature is on. */
@Module({
    imports: [MongooseModule.forFeature([{ name: CredentialConfig.name, schema: CredentialConfigSchema }])],
    controllers: [CredentialConfigController],
    providers: [CredentialConfigRepository, CredentialConfigService, CredentialConfigDefaultsService]
})
export class CredentialConfigsModule {}
