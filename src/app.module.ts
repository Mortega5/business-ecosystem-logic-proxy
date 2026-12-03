import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { IdpModule } from './auth/idp/idp.module';
import { LoginModule } from './auth/login/login.module';
import { AppConfigModule } from './config/app-config.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { BlogModule } from './blog/blog.module';
import { ComplianceModule } from './compliance/compliance.module';
import { CredentialConfigsModule } from './credential-configs/credential-configs.module';
import { PolicyTemplatesModule } from './policy-templates/policy-templates.module';
import { DomeModule } from './dome/dome.module';
import { FeaturesModule } from './features/features.module';
import { ContactUsModule } from './contact-us/contact-us.module';
import { CartModule } from './cart/cart.module';
import { PaymentModule } from './payment/payment.module';
import { PortalModule } from './portal/portal.module';
import { FeedbackModule } from './feedback/feedback.module';
import { FilesModule } from './files/files.module';
import { StatsModule } from './stats/stats.module';
import { VersionModule } from './version/version.module';
import { AccountModule } from './tmf/account/account.module';
import { BillingModule } from './tmf/billing/billing.module';
import { CatalogBootstrapModule } from './tmf/catalog/bootstrap/catalog-bootstrap.module';
import { CatalogModule } from './tmf/catalog/catalog.module';
import { ChargingModule } from './tmf/charging/charging.module';
import { DocumentModule } from './tmf/document/document.module';
import { InventoryModule } from './tmf/inventory/inventory.module';
import { InvoicingModule } from './tmf/invoicing/invoicing.module';
import { PartyModule } from './tmf/party/party.module';
import { OrderingModule } from './tmf/ordering/ordering.module';
import { QuoteModule } from './tmf/quote/quote.module';
import { ResourceModule } from './tmf/resource/resource.module';
import { RevenueModule } from './tmf/revenue/revenue.module';
import { SoftwareModule } from './tmf/software/software.module';
import { UsageModule } from './tmf/usage/usage.module';
import { ServiceModule } from './tmf/service/service.module';
import { SearchModule } from './tmf/search/search.module';
import { HealthModule } from './health/health.module';
import { LoggingModule } from './logging/logging.module';
import { MetricsModule } from './metrics/metrics.module';
import { MongoPersistenceModule } from './persistence/mongo-persistence.module';

@Module({
    imports: [
        AppConfigModule,
        VersionModule,
        ContactUsModule,
        StatsModule,
        CartModule,
        PaymentModule,
        PortalModule,
        FeedbackModule,
        FilesModule,
        AuthModule,
        LoginModule,
        IdpModule,
        LoggingModule,
        MongoPersistenceModule,
        FeaturesModule,
        HealthModule,
        MetricsModule,
        DocumentModule,
        RevenueModule,
        SearchModule,
        InvoicingModule,
        QuoteModule,
        InventoryModule,
        AccountModule,
        BillingModule,
        PartyModule,
        ResourceModule,
        ServiceModule,
        ChargingModule,
        SoftwareModule,
        UsageModule,
        OrderingModule,
        CatalogModule,
        CatalogBootstrapModule,
        BlogModule,
        CredentialConfigsModule,
        PolicyTemplatesModule,
        AnalyticsModule,
        ComplianceModule,
        DomeModule
    ]
})
export class AppModule {}
