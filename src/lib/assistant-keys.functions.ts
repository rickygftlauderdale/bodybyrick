import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { assistantScopes, hashAssistantKey } from "./assistant-key";
import { RICK_ID } from "./self-training";
async function authorize(context: any) {
 const role=await context.supabase.rpc("has_role",{_user_id:context.userId,_role:"coach"});
 if(context.userId!==RICK_ID || role.error || !role.data) throw new Error("Assistant access is only available to Ricardo.");
}
export const createAssistantKey=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.object({label:z.string().trim().min(1).max(100),scopes:z.array(z.enum(assistantScopes)).min(1).max(assistantScopes.length)})).handler(async({data,context})=>{
 await authorize(context);
 const bytes=crypto.getRandomValues(new Uint8Array(32));
 const raw="bbr_"+Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
 const result=await context.supabase.from("assistant_api_keys").insert({client_id:context.userId,key_hash:await hashAssistantKey(raw),last_four:raw.slice(-4),label:data.label,scopes:data.scopes});
 if(result.error) throw new Error("Couldn't create an assistant key.");
 return {raw};
});
export const revokeAssistantKey=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.string().uuid()).handler(async({data,context})=>{
 await authorize(context);
 const result=await context.supabase.from("assistant_api_keys").update({revoked_at:new Date().toISOString()}).eq("id",data).eq("client_id",context.userId);
 if(result.error) throw new Error("Couldn't revoke this key.");
 return {ok:true};
});