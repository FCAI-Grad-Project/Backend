export interface IGoogleTokenPayload {
  sub: string;
  email: string;
  name?: string;
}

export interface IGoogleAuthClient {
  verifyIdToken(opts: {
    idToken: string;
    audience: string;
  }): Promise<{ getPayload(): IGoogleTokenPayload | null | undefined }>;

  generateAuthUrl(opts: {
    access_type: string;
    scope: string[];
    state?: string;
  }): string;

  getToken(code: string): Promise<{ tokens: { id_token?: string | null } }>;

  setCredentials(tokens: { id_token?: string | null }): void;
}
