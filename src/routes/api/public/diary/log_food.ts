import { createFileRoute } from "@tanstack/react-router";
export const Route=createFileRoute("/api/public/diary/log_food")({server:{handlers:{POST:async({request})=>{
 const {assistantFoodLog}=await import("@/lib/assistant-food.server");
 const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
 return assistantFoodLog(request,supabaseAdmin);
}}}});