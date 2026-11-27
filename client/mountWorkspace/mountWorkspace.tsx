import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RenderWorkspaceShell } from '../renderWorkspaceShell/renderWorkspaceShell.tsx';
import '../styles/workspaceStyles.css';

export function mountWorkspace(): void {
  const rootElement = document.getElementById('root');
  if (!rootElement) {
    throw new Error('Root element #root was not found.');
  }

  createRoot(rootElement).render(
    <StrictMode>
      <RenderWorkspaceShell />
    </StrictMode>
  );
}

mountWorkspace();
