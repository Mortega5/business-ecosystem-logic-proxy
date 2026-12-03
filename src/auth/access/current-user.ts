import type { Request } from 'express';
import { UnauthorizedError } from '../../common/domain-error';
import '../request-user';
import type { AuthenticatedUser } from '../request-authenticator';

/** The caller of a route that only a logged-in user reaches: the authentication guard has put them in the request. */
export const requireUser = (req: Request): AuthenticatedUser => {
    if (req.user === undefined) {
        throw new UnauthorizedError('You need to be authenticated to perform this request');
    }
    return req.user;
};
