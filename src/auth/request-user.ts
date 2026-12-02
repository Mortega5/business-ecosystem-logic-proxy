import type { AuthenticatedUser } from './request-authenticator';

declare module 'express' {
    interface Request {
        /** Who is calling, set by the authentication guard: absent on a public route and on an anonymous call to an optional one. */
        user?: AuthenticatedUser;
    }
}
