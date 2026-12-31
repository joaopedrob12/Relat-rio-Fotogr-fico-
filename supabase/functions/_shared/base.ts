import { createClient } from 'npm:@supabase/supabase-js@2'

const segredo = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
export const admin = createClient(Deno.env.get('SUPABASE_URL')!, segredo, {
  auth: { persistSession: false, autoRefreshToken: false },
})
export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
export const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
