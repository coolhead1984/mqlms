import { JWT } from 'npm:google-auth-library@10.6.1';

let driveAuth: JWT | undefined;

export async function projectDriveToken() {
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
