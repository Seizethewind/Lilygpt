import { manageProviderPools } from '../manageProviderPools/manageProviderPools.ts';

/** The verify router pool when it has entries for this user, otherwise the main router pool. */
export function resolveVerifierPool(uid?: string): 'router' | 'verifier' {
  return manageProviderPools({ mode: 'count', provider: 'verifier', uid }).count > 0
    ? 'verifier'
    : 'router';
}
