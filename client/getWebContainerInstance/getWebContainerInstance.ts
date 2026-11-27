import { WebContainer } from '@webcontainer/api';

let cachedInstance: WebContainer | null = null;
let pendingBoot: Promise<WebContainer | null> | null = null;

export async function getWebContainerInstance(): Promise<WebContainer | null> {
  if (typeof window === 'undefined' || !window.crossOriginIsolated) {
    return null;
  }

  if (cachedInstance) {
    return cachedInstance;
  }

  if (!pendingBoot) {
    pendingBoot = WebContainer.boot({ coep: 'credentialless' })
      .then(async (instance) => {
        await instance.fs.mkdir('/workspace', { recursive: true });
        cachedInstance = instance;
        return instance;
      })
      .catch(() => {
        pendingBoot = null;
        return null;
      });
  }

  return pendingBoot;
}
