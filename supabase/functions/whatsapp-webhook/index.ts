import { createWhatsAppWebhookHandler } from './handler.mjs';

Deno.serve(createWhatsAppWebhookHandler({
  url: Deno.env.get('SUPABASE_URL'),
  serviceKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  phoneId: Deno.env.get('WHATSAPP_PHONE_NUMBER_ID'),
  verifyToken: Deno.env.get('WHATSAPP_WEBHOOK_VERIFY_TOKEN'),
  appSecret: Deno.env.get('WHATSAPP_APP_SECRET')
}));
