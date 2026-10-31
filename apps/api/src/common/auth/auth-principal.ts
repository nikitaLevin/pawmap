/**
 * Who is calling, as proven by a valid access token. Read from the token's claims alone, with
 * no DB lookup; anything that must be current (the admin role) is read from the DB instead.
 */
export interface AuthPrincipal {
  readonly userId: string;
  /** The `ev` claim; checked by the verified-email gate (step 10). */
  readonly emailVerified: boolean;
}
