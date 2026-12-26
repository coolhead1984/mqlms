import { createWhatsAppHandler } from './handler.mjs';

Deno.serve(createWhatsAppHandler({
  url: Deno.env.get('SUPABASE_URL'),
  publicKey: Deno.env.get('SUPABASE_ANON_KEY'),
  serviceKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  origin: Deno.env.get('APP_ORIGIN'),
  phoneId: Deno.env.get('WHATSAPP_PHONE_NUMBER_ID'),
  accessToken: Deno.env.get('WHATSAPP_ACCESS_TOKEN'),
  graphVersion: Deno.env.get('WHATSAPP_GRAPH_VERSION')
}));
