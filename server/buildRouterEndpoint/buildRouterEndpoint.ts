import { validateRouterUrl } from '../validateRouterUrl/validateRouterUrl.ts';

/** Turns a router base URL into its OpenAI-style chat completions endpoint. */
export function buildRouterEndpoint(rawUrl: string): string {
  const baseUrl = validateRouterUrl(rawUrl);
  return baseUrl.pathname.endsWith('/chat/completions')
    ? baseUrl.toString()
    : `${baseUrl.toString().replace(/\/+$/, '')}/chat/completions`;
}
