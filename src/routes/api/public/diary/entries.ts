import { createFileRoute } from "@tanstack/react-router";
export const Route=createFileRoute("/api/public/diary/entries")({server:{handlers:{GET:async({request})=>{
 const {assistantRead}=await import("@/lib/assistant-api.server");
 const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
 return assistantRead(request,"diary",supabaseAdmin);
}}}});