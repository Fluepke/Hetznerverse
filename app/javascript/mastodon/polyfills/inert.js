export async function loadInertPolyfill() {
  if (!('inert' in HTMLElement.prototype)) {
    await import('wicg-inert');
  }
}
