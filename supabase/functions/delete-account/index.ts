import { createClient } from 'npm:@supabase/supabase-js@2';
const cors = { 'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS' };
Deno.serve(async request => {
  if (request.method==='OPTIONS') return new Response('ok',{headers:cors});
  if (request.method!=='POST') return new Response('Method not allowed',{status:405,headers:cors});
  const url=Deno.env.get('SUPABASE_URL')!;
  const authorization=request.headers.get('Authorization')??'';
  const userClient=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:authorization}}});
  const {data:{user},error}=await userClient.auth.getUser();
  if (error||!user) return Response.json({error:'Sign in to delete your account.'},{status:401,headers:cors});
  const {error:closeError}=await userClient.rpc('hb_close_account');
  if (closeError) return Response.json({error:closeError.message},{status:400,headers:cors});
  const admin=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  // Objects are flat under the user UUID. Repeat batches until all owned images are removed.
  for (;;) {
    const {data:files,error:listError}=await admin.storage.from('listing-photos').list(user.id,{limit:100});
    if (listError) return Response.json({error:'Account closed; photo deletion needs retry.'},{status:503,headers:cors});
    if (!files?.length) break;
    const {error:removeError}=await admin.storage.from('listing-photos').remove(files.map(f=>`${user.id}/${f.name}`));
    if (removeError) return Response.json({error:'Account closed; photo deletion needs retry.'},{status:503,headers:cors});
  }
  const {error:deleteError}=await admin.auth.admin.deleteUser(user.id);
  if(deleteError) return Response.json({error:'Account closed; sign-in deletion needs retry.'},{status:503,headers:cors});
  return Response.json({ok:true},{headers:cors});
});
