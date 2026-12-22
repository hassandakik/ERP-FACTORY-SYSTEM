// Extracted from ./remoteControlSessionService.ts

export class RemoteControlSessionError extends Error {
  constructor(
    readonly code: string,
    readonly statusCode: number,
    message: string
  ) {
    super(message);
    this.name = "RemoteControlSessionError";
  }
}
