/** A migration step that cannot proceed; routes answer with `status` (409 by default). */
export class AccountMigrationConflict extends Error {
  status: number;

  constructor(message: string, status = 409) {
    super(message);
    this.status = status;
  }
}
