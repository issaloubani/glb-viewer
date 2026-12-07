// JS -> Kotlin side of docs/bridge.md. Messages queue until the plugin injects
// window.__glbBridge and calls window.glbViewer.bridgeReady().

export type Theme = { bg?: string; fg?: string; dark?: boolean };
export type HighlightTarget = { kind: 'material' | 'mesh' | 'node'; index: number } | null;

declare global {
  interface Window {
    __glbBridge?: (json: string) => void;
    glbViewer: { bridgeReady(): void; reload(): void; setTheme(theme: Theme): void; highlight(target: HighlightTarget): void };
  }
}

type Message = { type: string } & Record<string, unknown>;

const queue: string[] = [];
let ready = false;

export function send(message: Message): void {
  const json = JSON.stringify(message);
  if (ready && window.__glbBridge) return window.__glbBridge(json);
  queue.push(json);
  // No plugin (plain browser during development): the console is the only output.
  console.debug('[glb-viewer]', message);
}

export function bridgeReady(): void {
  const bridge = window.__glbBridge;
  if (typeof bridge !== 'function') return;
  ready = true;
  for (const json of queue.splice(0)) bridge(json);
}

addEventListener('error', (e) => send({ type: 'log', level: 'error', message: String(e.message) }));
addEventListener('unhandledrejection', (e) => send({ type: 'log', level: 'error', message: String(e.reason?.message ?? e.reason) }));
