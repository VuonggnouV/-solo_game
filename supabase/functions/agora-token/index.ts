import { RtcRole, RtcTokenBuilder } from 'npm:agora-token@2.0.3';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const appId = Deno.env.get('AGORA_APP_ID') ?? '';
    const appCertificate = Deno.env.get('AGORA_APP_CERTIFICATE') ?? '';

    if (!appId || !appCertificate) {
      return new Response(
        JSON.stringify({ error: 'Missing AGORA_APP_ID or AGORA_APP_CERTIFICATE in Supabase Secrets' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const body = await req.json().catch(() => ({}));
    const channelName = String(body?.channelName ?? '').trim();
    const uid = String(body?.uid ?? '').trim();

    if (!channelName || !uid) {
      return new Response(
        JSON.stringify({ error: 'channelName and uid are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const expireSeconds = 3600 * 6; // 6 hours
    const token = RtcTokenBuilder.buildTokenWithUserAccount(
      appId,
      appCertificate,
      channelName,
      uid,
      RtcRole.PUBLISHER,
      expireSeconds,
      expireSeconds
    );

    return new Response(
      JSON.stringify({ token, appId }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Unknown error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
