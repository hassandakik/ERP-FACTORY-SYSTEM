interface Queryable {
  query(text: string, values?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>;
}
export declare const PEOPLE_SESSIONS_SQL: string;
export declare function sealCookie(secret: string, cookie: string): string;
export declare function openCookie(secret: string, text: string): string | null;
export declare function savePersonSession(
  client: Queryable,
  secret: string,
  userId: string,
  cookie: string
): Promise<void>;
export declare function readPeopleSessions(
  client: Queryable,
  secret: string
): Promise<Array<{ userId: string; cookie: string }>>;
export declare function markPersonSessionExpired(client: Queryable, userId: string): Promise<void>;
