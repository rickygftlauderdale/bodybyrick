import { createFileRoute } from "@tanstack/react-router";
export const Route=createFileRoute("/api/public/workouts/log")({server:{handlers:{POST:async({request})=>{
 const {assistantWorkoutLog}=await import("@/lib/assistant-workout.server");
 const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
 return assistantWorkoutLog(request,supabaseAdmin);
}}}});