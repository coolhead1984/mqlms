import { createWhatsAppGroupsHandler } from './handler.mjs';

Deno.serve(createWhatsAppGroupsHandler({
  url: Deno.env.get('SUPABASE_URL'),
  publicKey: Deno.env.get('SUPABASE_ANON_KEY'),
  origin: Deno.env.get('APP_ORIGIN'),
  phoneId: Deno.env.get('WHATSAPP_PHONE_NUMBER_ID'),
  accessToken: Deno.env.get('WHATSAPP_ACCESS_TOKEN'),
  graphVersion: Deno.env.get('WHATSAPP_GRAPH_VERSION'),
  templateName: Deno.env.get('WHATSAPP_INVITE_TEMPLATE_NAME'),
  templateLanguage: Deno.env.get('WHATSAPP_INVITE_TEMPLATE_LANGUAGE')
}));
