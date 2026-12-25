import { createProjectFilesHandler } from './handler.mjs';
import { projectDriveToken } from '../_shared/project-drive.ts';

Deno.serve(createProjectFilesHandler({
  url: Deno.env.get('SUPABASE_URL'),
  publicKey: Deno.env.get('SUPABASE_ANON_KEY'),
  serviceKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  origin: Deno.env.get('APP_ORIGIN'),
  oauthClientId: Deno.env.get('PROJECT_FILES_GOOGLE_OAUTH_CLIENT_ID'),
  oauthClientSecret: Deno.env.get('PROJECT_FILES_GOOGLE_OAUTH_CLIENT_SECRET'),
  driveToken: projectDriveToken
}));
