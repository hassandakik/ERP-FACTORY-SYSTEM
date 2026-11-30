/** Shared between asynchronous scanner lookup and checkout. A scope token
 * identifies an exact company/location/currency selection instance, including
 * an A -> B -> A switch. An old response can never enter a later cart. */
export class RefSacCheckoutGate {
  private scopeToken: object | null = null;
  private readonly requests = new Set<string>();
  private saving = false;

  activate(): object {
    const token = {};
    this.scopeToken = token;
    this.requests.clear();
    return token;
  }

  deactivate(token: object): void {
    if (this.scopeToken === token) {
      this.scopeToken = null;
      this.requests.clear();
    }
  }

  get pending(): boolean { return this.requests.size > 0; }
  get checkoutLocked(): boolean { return this.saving; }

  beginScan(reference: string): object | null {
    if (this.saving || !this.scopeToken || this.requests.has(reference)) return null;
    this.requests.add(reference);
    return this.scopeToken;
  }

  accepts(token: object): boolean {
    return !this.saving && this.scopeToken === token;
  }

  finishScan(token: object, reference: string): void {
    if (this.scopeToken === token) this.requests.delete(reference);
  }

  beginCheckout(): boolean {
    if (this.pending || this.saving) return false;
    this.saving = true;
    return true;
  }

  finishCheckout(): void {
    this.saving = false;
  }
}
