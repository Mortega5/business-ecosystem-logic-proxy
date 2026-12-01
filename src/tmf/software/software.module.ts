import { Module } from '@nestjs/common';
import { TmfModule } from '../tmf.module';
import { DeploymentSchemas } from './deployment-schemas';
import { SoftwareController } from './software.controller';

@Module({ imports: [TmfModule], controllers: [SoftwareController], providers: [DeploymentSchemas] })
export class SoftwareModule {}
