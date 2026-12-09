import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Copy, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, Loading, pageHead } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { WorkoutEditor } from "@/components/WorkoutEditor";
import { libraryQuery } from "@/lib/library";
import { loadWorkout } from "@/lib/programs";
import { sideWorkLogo as logo } from "@/lib/brand";
export const Route=createFileRoute("/_authenticated/coach/templates/$templateId")({head:()=>pageHead("Program builder"),component:ProgramEditor});
function ProgramEditor(){
 const {templateId}=Route.useParams();const qc=useQueryClient();const [selected,setSelected]=useState("");
 const {data,isLoading}=useQuery({queryKey:["program",templateId],queryFn:async()=>{const r=await supabase.from("programs").select("*, program_workouts(*)").eq("id",templateId).single();if(r.error)throw r.error;return r.data;}});
 const {data:library}=useQuery(libraryQuery);
 const [name,setName]=useState(""),[description,setDescription]=useState(""),[cover,setCover]=useState(""),[week,setWeek]=useState(1),[day,setDay]=useState(1),[weeks,setWeeks]=useState(1);
 useEffect(()=>{if(data){setName(data.name);setDescription(data.description);setCover(data.cover_url);setWeeks(Math.max(1,...data.program_workouts.map(w=>w.week)));}},[data]);
 const {data:workout}=useQuery({queryKey:["workout-tree",selected],enabled:!!selected,queryFn:()=>loadWorkout(selected)});
 const back=<Link to="/coach/templates" aria-label="Back"><ArrowLeft/></Link>;
 async function action(fn:()=>PromiseLike<{error:unknown}>){try{const r=await fn();if(r.error)throw r.error;await qc.invalidateQueries();toast.success("Saved");}catch(e){toast.error(e instanceof Error?e.message:"Could not save. That day may already have a workout.");}}
 if(isLoading||!data)return <AppShell title="Program" back={back}><Loading/></AppShell>;
 return <AppShell title="Program builder" back={back}>
 <div className="mb-5 flex items-center gap-3"><img src={cover||logo} alt="Program cover" className="h-20 w-20 rounded-lg object-cover"/><div className="min-w-0 flex-1"><Label>Program name</Label><Input value={name} onChange={e=>setName(e.target.value)}/></div></div>
 <div className="space-y-2"><Label>Description</Label><Textarea value={description} onChange={e=>setDescription(e.target.value)}/><Label>Cover image URL</Label><Input type="url" value={cover} onChange={e=>setCover(e.target.value)} placeholder="https://"/><Button onClick={()=>action(()=>supabase.from("programs").update({name,description,cover_url:cover}).eq("id",templateId))}>Save program</Button></div>
 <div className="my-5 flex flex-wrap gap-2"><Button variant="outline" onClick={()=>action(()=>supabase.rpc("duplicate_program",{_program:templateId}))}><Copy/> Duplicate program</Button><Button variant="ghost" onClick={async()=>{if(!confirm("Delete this program? Client copies and logs will be kept."))return;const r=await supabase.from("programs").delete().eq("id",templateId);if(r.error){toast.error(r.error.message);return;}window.location.assign("/coach/templates");}}><Trash2/> Delete</Button></div>
 <section className="border-t py-4"><div className="flex items-center justify-between"><h2 className="text-2xl font-bold">Weeks & days</h2><Button variant="outline" onClick={()=>{setWeeks(w=>w+1);setWeek(weeks+1);setDay(1);}}><Plus/> Week</Button></div>
 {Array.from({length:weeks},(_,i)=>i+1).map(n=><div key={n} className="mt-3"><h3 className="mb-2 font-bold">Week {n}</h3><div className="flex flex-wrap gap-2">{data.program_workouts.filter(w=>w.week===n).sort((a,b)=>a.day-b.day).map(w=><Button key={w.id} variant={selected===w.id?"default":"outline"} onClick={()=>setSelected(w.id)}>Day {w.day}{w.title?` · ${w.title}`:""}</Button>)}</div></div>)}
 <div className="mt-4 flex flex-wrap items-end gap-2"><div><Label>Week</Label><Input className="w-20" type="number" min={1} value={week} onChange={e=>setWeek(Number(e.target.value))}/></div><div><Label>Day</Label><Input className="w-20" type="number" min={1} max={7} value={day} onChange={e=>setDay(Number(e.target.value))}/></div><Button variant="outline" onClick={()=>action(()=>supabase.from("program_workouts").insert({program_id:templateId,week,day}).select("id").single().then(r=>{if(r.data)setSelected(r.data.id);return r;}))}><Plus/> Day</Button>{selected&&<Button variant="outline" onClick={()=>action(()=>supabase.rpc("duplicate_program_workout",{_workout:selected,_program:templateId,_week:week,_day:day}))}><Copy/> Copy to day</Button>}</div>
 </section>
 {workout&&<><WorkoutEditor key={workout.id} initial={workout} library={library?.exercises??[]}/><Button className="mt-4" variant="ghost" onClick={()=>{if(confirm("Delete this workout? Client copies will be kept."))void action(()=>supabase.from("program_workouts").delete().eq("id",selected)).then(()=>setSelected(""));}}><Trash2/> Delete workout</Button></>}
 </AppShell>;
}
