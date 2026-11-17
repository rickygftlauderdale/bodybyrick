import { createFileRoute } from "@tanstack/react-router";
export const Route=createFileRoute("/api/public/workouts/plan")({server:{handlers:{POST:async({request})=>{
 const {assistantWorkoutPlan}=await import("@/lib/assistant-plan.server");
 const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
 return assistantWorkoutPlan(request,supabaseAdmin);
}}}});