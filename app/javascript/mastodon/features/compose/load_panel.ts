function importComposerPanel() {
  return import('./panel').then(({ ComposerPanel }) => ({
    default: ComposerPanel,
  }));
}

let pendingPanel: ReturnType<typeof importComposerPanel> | undefined;

export function loadComposerPanel() {
  pendingPanel ??= importComposerPanel().catch((error: unknown) => {
    pendingPanel = undefined;
    throw error;
  });
  return pendingPanel;
}

export function prepareComposerPanel() {
  void loadComposerPanel().catch(() => {
    // Opening the composer can retry a failed speculative download.
  });
}
