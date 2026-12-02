import { describe, expect, it } from 'vitest';
import { hasRole, sameRole } from './roles';

describe('sameRole', () => {
    it('ignores the case', () => {
        expect(sameRole('Seller', 'seller')).toBe(true);
        expect(sameRole('seller', 'customer')).toBe(false);
    });
});

describe('hasRole', () => {
    const roles = [{ name: 'Seller' }, { name: 'orgAdmin' }];

    it('finds a role whatever its case', () => {
        expect(hasRole(roles, 'seller')).toBe(true);
        expect(hasRole(roles, 'ORGADMIN')).toBe(true);
    });

    it('does not find the one that is not there', () => {
        expect(hasRole(roles, 'admin')).toBe(false);
        expect(hasRole([], 'admin')).toBe(false);
    });

    it('has no role when there is no list', () => {
        expect(hasRole(undefined, 'admin')).toBe(false);
    });
});
