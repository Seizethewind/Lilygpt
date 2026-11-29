import { manageProviderPools } from '../manageProviderPools/manageProviderPools.ts';

/** The verify router pool when it has entries, otherwise the main router pool. */
export function resolveVerifierPool(): 'router' | 'verifier' {
  return manageProviderPools({ mode: 'count', provider: 'verifier' }).count > 0
    ? 'verifier'
    : 'router';
}
