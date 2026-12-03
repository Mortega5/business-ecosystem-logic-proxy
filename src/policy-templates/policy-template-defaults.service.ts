import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { z } from 'zod';
import { AppConfigService } from '../config/app-config.service';
import { SYSTEM_OWNER } from '../templates/system-owner';
import { contentOf, policyTemplateForm, type PolicyTemplateForm } from './policy-template-form';
import { PolicyTemplateRepository } from './policy-template.repository';
import type { PolicyTemplate } from './policy-template.schema';

/** What starts the id of a template that comes from the configuration, so that start-up knows which ones are its own. */
export const DEFAULT_ID_PREFIX = 'default:';

/** The part of an entry that is not the template: `enabled`, which is `true` unless it says otherwise. */
const entryShape = z.object({ enabled: z.boolean().default(true) }).passthrough();

/**
 * Loads the predefined policies that the platform ships (`policyTemplates.defaults`, by key) every time the proxy starts: each one is a template of
 * the platform (`SYSTEM_OWNER`) with the id `default:<key>`, read-only, that every user sees. It is a reconciliation, not an addition:
 * - an entry is made if it is not there, and updated if its content changed (the version goes up then); the administrator's switch of the record
 *   (`enabled`) is kept, so that a restart does not switch on what an administrator switched off;
 * - what the configuration does not have any more (the entry was removed, `enabled: false` or `null`) is deleted, whatever its switch was;
 * - nothing else is touched: a template that an administrator made has a uuid for an id and is never looked at.
 * An entry that is not valid stops the start-up, with the key in the message (a wrong policy is the mistake of whoever deploys it). An entry that
 * is `{}` and has nothing under it is ignored, with a warning.
 */
@Injectable()
export class PolicyTemplateDefaultsService implements OnApplicationBootstrap {
    constructor(
        private readonly config: AppConfigService,
        private readonly kept: PolicyTemplateRepository,
        private readonly logger: PinoLogger
    ) {
        this.logger.setContext(PolicyTemplateDefaultsService.name);
    }

    async onApplicationBootstrap(): Promise<void> {
        await this.apply(this.config.policyTemplates.defaults);
    }

    /** Makes what is in the platform's templates match the entries: see the class. */
    async apply(entries: Record<string, unknown>): Promise<void> {
        const wanted = this.wantedFrom(entries);
        const now = new Date().toISOString();
        for (const [key, form] of wanted) {
            await this.upsert(`${DEFAULT_ID_PREFIX}${key}`, form, now);
        }
        await this.removeWhatIsNotWanted(new Set([...wanted.keys()].map((key) => `${DEFAULT_ID_PREFIX}${key}`)));
    }

    /** The entries that are to be there, checked: the ones that are taken away or empty are not in it. */
    private wantedFrom(entries: Record<string, unknown>): Map<string, PolicyTemplateForm> {
        const wanted = new Map<string, PolicyTemplateForm>();
        const names = new Map<string, string>();
        for (const [key, entry] of Object.entries(entries)) {
            if (entry === null || entry === undefined) {
                continue;
            }
            const head = entryShape.safeParse(entry);
            if (!head.success) {
                throw new Error(
                    `policyTemplates.defaults.${key} is not valid: ${head.error.issues.map((issue) => issue.message).join('; ')}`
                );
            }
            const { enabled, ...content } = head.data;
            if (!enabled) {
                continue;
            }
            if (Object.keys(content).length === 0) {
                this.logger.warn(`policyTemplates.defaults.${key} is empty, so it is ignored`);
                continue;
            }
            const parsed = policyTemplateForm.safeParse(content);
            if (!parsed.success) {
                const why = parsed.error.issues
                    .map((issue) => `${issue.path.join('.') || 'entry'}: ${issue.message}`)
                    .join('; ');
                throw new Error(`policyTemplates.defaults.${key} is not valid: ${why}`);
            }
            const taken = names.get(parsed.data.name.toLowerCase());
            if (taken !== undefined) {
                throw new Error(`policyTemplates.defaults.${key} has the same name as ${taken}: ${parsed.data.name}`);
            }
            names.set(parsed.data.name.toLowerCase(), key);
            wanted.set(key, parsed.data);
        }
        return wanted;
    }

    private async upsert(id: string, form: PolicyTemplateForm, now: string): Promise<void> {
        const content = { name: form.name, description: form.description ?? '', ...contentOf(form) };
        const current = await this.kept.findOne({ ownerId: SYSTEM_OWNER, id });
        if (current === undefined) {
            await this.kept.create({
                id,
                ownerId: SYSTEM_OWNER,
                ...content,
                readOnly: true,
                // The administrator's switch starts on and is not touched afterwards
                enabled: true,
                version: 1,
                createdAt: now,
                updatedAt: now
            } as PolicyTemplate);
            this.logger.info(`Loaded the predefined policy ${id}`);
            return;
        }
        const changed =
            current.name !== content.name ||
            (current.description ?? '') !== content.description ||
            current.policyJson !== content.policyJson ||
            JSON.stringify(current.placeholders ?? []) !== JSON.stringify(content.placeholders) ||
            (current.naturalLanguage ?? '') !== content.naturalLanguage ||
            JSON.stringify(current.appliesTo ?? []) !== JSON.stringify(content.appliesTo);
        if (changed) {
            await this.kept.updateOne({ ownerId: SYSTEM_OWNER, id }, {
                ...content,
                readOnly: true,
                version: current.version + 1,
                updatedAt: now
            } as Partial<PolicyTemplate>);
            this.logger.info(`Updated the predefined policy ${id}`);
        } else if (current.readOnly !== true) {
            await this.kept.updateOne({ ownerId: SYSTEM_OWNER, id }, { readOnly: true } as Partial<PolicyTemplate>);
        }
    }

    private async removeWhatIsNotWanted(wanted: Set<string>): Promise<void> {
        for (const template of await this.kept.find({ ownerId: SYSTEM_OWNER })) {
            if (template.id.startsWith(DEFAULT_ID_PREFIX) && !wanted.has(template.id)) {
                await this.kept.deleteMany({ ownerId: SYSTEM_OWNER, id: template.id });
                this.logger.info(
                    `Removed the predefined policy ${template.id}, which the configuration does not have any more`
                );
            }
        }
    }
}
