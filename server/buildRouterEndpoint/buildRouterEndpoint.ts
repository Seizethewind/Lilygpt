import { validateRouterUrl } from '../validateRouterUrl/validateRouterUrl.ts';

/** Turns a router base URL into its OpenAI-style chat completions endpoint. */
export function buildRouterEndpoint(rawUrl: string): string {
  const baseUrl = validateRouterUrl(rawUrl);
  const clean = baseUrl.toString().replace(/\/+$/, '');
  const cleanPath = baseUrl.pathname.replace(/\/+$/, '');
  return cleanPath.endsWith('/chat/completions') ? clean : `${clean}/chat/completions`;
}
