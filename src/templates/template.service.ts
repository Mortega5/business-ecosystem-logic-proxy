import { randomUUID } from 'node:crypto';
import { DomainError, NotFoundError } from '../common/domain-error';
import type { Page } from '../persistence/page';
import type { Filter, Repository } from '../persistence/repository';
import type { TemplateForm, TemplateListQuery } from './template-form';
import type { TemplateRecord } from './template.schema';

/**
 * What every kind of template does, the same for all: the templates of whoever makes the request. Every read and every write is by the
 * owner, so what somebody else owns is a 404, as if it did not exist; the name is unique among the templates of one owner.
 *
 * A kind says what it holds: how its view is made (`viewOf`), what of a form is stored (`contentOf`: the content and the fields derived
 * from it) and, if the list can be filtered, what to filter by (`filterOf`).
 */
export abstract class TemplateService<
    Doc extends TemplateRecord,
    Form extends TemplateForm,
    View,
    Query extends TemplateListQuery<keyof Doc & string>
> {
    /** @param noun What one is called in the messages, as a name: "Credential configuration". */
    protected constructor(
        protected readonly kept: Repository<Doc>,
        private readonly noun: string
    ) {}

    protected abstract viewOf(kept: Doc): View

    protected abstract contentOf(form: Form): Partial<Doc>

    protected filterOf(_query: Query): Filter<Doc> {
        return {};
    }

    /** One page of the templates of the owner, in the order asked for, with how many there are in all (of what the filters keep). */
    async list(ownerId: string, query: Query): Promise<Page<View>> {
        const page = await this.kept.page({ ownerId, ...this.filterOf(query) } as Filter<Doc>, {
            sort: query.sort,
            offset: query.offset,
            limit: query.limit,
            ...(query.q ? { contains: { field: 'name' as keyof Doc & string, text: query.q } } : {})
        });
        return page.map((item) => this.viewOf(item));
    }

    async get(ownerId: string, id: string): Promise<View> {
        return this.viewOf(await this.owned(ownerId, id));
    }

    async create(ownerId: string, form: Form): Promise<View> {
        await this.assertNameFree(ownerId, form.name);
        const now = new Date().toISOString();
        return this.viewOf(
            await this.kept.create({
                id: randomUUID(),
                ownerId,
                name: form.name,
                ...(form.description === undefined ? {} : { description: form.description }),
                ...this.contentOf(form),
                version: 1,
                createdAt: now,
                updatedAt: now
            } as unknown as Doc)
        );
    }

    /** Replaces what the template has, whole, and goes up a version. */
    async replace(ownerId: string, id: string, form: Form): Promise<View> {
        const current = await this.owned(ownerId, id);
        await this.assertNameFree(ownerId, form.name, id);
        await this.kept.updateOne(
            { ownerId, id } as Filter<Doc>,
            {
                name: form.name,
                // An unset field is not removed by a merge, so a description that is left out is kept as the empty text
                description: form.description ?? '',
                ...this.contentOf(form),
                version: current.version + 1,
                updatedAt: new Date().toISOString()
            } as unknown as Partial<Doc>
        );
        return this.get(ownerId, id);
    }

    async remove(ownerId: string, id: string): Promise<void> {
        await this.owned(ownerId, id);
        await this.kept.deleteMany({ ownerId, id } as Filter<Doc>);
    }

    private async owned(ownerId: string, id: string): Promise<Doc> {
        const found = await this.kept.findOne({ ownerId, id } as Filter<Doc>);
        if (found === undefined) {
            throw new NotFoundError(`${this.noun} not found`);
        }
        return found;
    }

    private async assertNameFree(ownerId: string, name: string, exceptId?: string): Promise<void> {
        const lower = name.toLowerCase();
        const taken = (await this.kept.find({ ownerId } as Filter<Doc>)).some(
            (other) => other.id !== exceptId && other.name.toLowerCase() === lower
        );
        if (taken) {
            throw new DomainError(`There is already a ${this.noun.toLowerCase()} with that name`, 409);
        }
    }
}
