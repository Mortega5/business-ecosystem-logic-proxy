/**
 * The owner of the templates that belong to the platform, not to a user or an organisation: everybody can use them, and only an administrator
 * writes them. No identity can be this one: a request that acts as it is refused (`ownerOf`), so that nobody can read or write as the platform.
 */
export const SYSTEM_OWNER = 'system:platform';
