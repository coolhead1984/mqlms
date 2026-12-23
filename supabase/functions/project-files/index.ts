import { JWT } from 'npm:google-auth-library@10.6.1';
import { createProjectFilesHandler } from './handler.mjs';

let driveAuth: JWT | undefined;

Deno.serve(createProjectFilesHandler({
  url: Deno.env.get('SUPABASE_URL'),
  publicKey: Deno.env.get('SUPABASE_ANON_KEY'),
  serviceKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  origin: Deno.env.get('APP_ORIGIN'),
  oauthClientId: Deno.env.get('PROJECT_FILES_GOOGLE_OAUTH_CLIENT_ID'),
  oauthClientSecret: Deno.env.get('PROJECT_FILES_GOOGLE_OAUTH_CLIENT_SECRET'),
  async driveToken() {
    if (!driveAuth) {
      const email = Deno.env.get('PROJECT_FILES_GOOGLE_CLIENT_EMAIL');
      const key = Deno.env.get('PROJECT_FILES_GOOGLE_PRIVATE_KEY');
      if (!email || !key) throw new Error('Google Drive service account credentials are missing.');
      driveAuth = new JWT({ email, key: key.replace(/\\n/g, '\n'), scopes: ['https://www.googleapis.com/auth/drive'] });
    }
    const { token } = await driveAuth.getAccessToken();
    if (!token) throw new Error('Google did not issue a Drive access token.');
    return token;
  }
}));
