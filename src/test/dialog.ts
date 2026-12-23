// jsdom has <dialog> but neither showModal() nor close(). These stand-ins do
// what the tests look at: the open state and handing focus back on close.

export function installDialogStub(): void {
  const openers = new WeakMap<HTMLDialogElement, Element | null>();
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement): void {
      openers.set(this, document.activeElement);
      this.open = true;
      this.querySelector<HTMLElement>("button")?.focus();
    },
    close(this: HTMLDialogElement): void {
      this.open = false;
      (openers.get(this) as HTMLElement | null)?.focus();
    },
  });
}
