import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, ArrowUp, ArrowDown } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { saveWorkout, type WorkoutTree, type BlockRow, type SetTarget } from "@/lib/programs";
import { formatPrescription, parsePrescription } from "@/lib/program-prescriptions";
import { displayWeight, toKg } from "@/lib/units";
import { useMe } from "@/lib/me";
import type { Exercise } from "@/lib/library";

const sections = ["Strength/Power", "Hypertrophy", "Conditioning", "Warm-up", "Mobility"];
function target(exerciseId: string, n: number, value = "12"): SetTarget {
  return { id: crypto.randomUUID(), exercise_row_id:exerciseId, set_number:n, ...parsePrescription(value), target_weight_kg:null,rpe:null,rir:null,pct_1rm:null };
}
export function WorkoutEditor({ initial, library, client = false }: { initial: WorkoutTree; library: Exercise[]; client?: boolean }) {
  const [workout,setWorkout]=useState(initial);
  const [baseline,setBaseline]=useState(initial);
  const [busy,setBusy]=useState(false);
  const qc=useQueryClient();
  const {data:me}=useMe(); const unit=me?.unit ?? "lb";
  const block = (id:string, patch:Partial<BlockRow>) => setWorkout(w=>({...w,blocks:w.blocks.map(b=>b.id===id?{...b,...patch}:b)}));
  const move = (i:number,d:number)=>setWorkout(w=>{const items=[...w.blocks]; const current=items[i],other=items[i+d]; if(!current||!other)return w; items[i]=other;items[i+d]=current;return {...w,blocks:items};});
  async function save() { setBusy(true); try {await saveWorkout(baseline,workout,client); setBaseline(structuredClone(workout)); await qc.invalidateQueries();toast.success("Workout saved");} catch(e){toast.error(e instanceof Error?e.message:"Couldn't save workout");} finally{setBusy(false);} }
  return <div className="space-y-5">
    <h2 className="text-2xl font-bold text-primary">Week {workout.week} Day {workout.day}</h2>
    <div className="space-y-2"><Label>Workout title</Label><Input value={workout.title} onChange={e=>setWorkout(w=>({...w,title:e.target.value}))}/><Label>Coach instructions</Label><Textarea value={workout.instructions} onChange={e=>setWorkout(w=>({...w,instructions:e.target.value}))}/></div>
    {workout.blocks.map((b,i)=><section key={b.id} className="border-t pt-4">
      <div className="mb-3 flex items-center gap-2"><h3 className="mr-auto text-3xl font-bold text-primary">{String.fromCharCode(65+i)}</h3><Button size="icon" variant="ghost" title="Move block up" aria-label="Move block up" onClick={()=>move(i,-1)}><ArrowUp/></Button><Button size="icon" variant="ghost" title="Move block down" aria-label="Move block down" onClick={()=>move(i,1)}><ArrowDown/></Button><Button size="icon" variant="ghost" aria-label="Delete block" onClick={()=>setWorkout(w=>({...w,blocks:w.blocks.filter(x=>x.id!==b.id)}))}><Trash2/></Button></div>
      <div className="mb-3 grid grid-cols-2 gap-2"><Select value={b.section_type} onValueChange={v=>block(b.id,{section_type:v})}><SelectTrigger aria-label="Section type"><SelectValue/></SelectTrigger><SelectContent>{sections.map(v=><SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent></Select><Select value={b.kind} onValueChange={v=>block(b.id,{kind:v})}><SelectTrigger aria-label="Block type"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="straight">Straight sets</SelectItem><SelectItem value="superset">Superset</SelectItem><SelectItem value="circuit">Circuit</SelectItem></SelectContent></Select></div>
      {b.exercises.map((e,j)=>{
        const update=(patch:Partial<typeof e>)=>block(b.id,{exercises:b.exercises.map(x=>x.id===e.id?{...x,...patch}:x)});
        const set=(id:string,patch:Partial<SetTarget>)=>update({sets:e.sets.map(s=>s.id===id?{...s,...patch}:s)});
        return <div key={e.id} className="mb-4 rounded-lg border bg-card p-3">
          <div className="flex items-center gap-2"><span className="font-display text-xl font-bold text-primary">{String.fromCharCode(65+i)}{b.kind!=="straight"?j+1:""}</span><span className="min-w-0 flex-1 font-bold">{e.name}</span><Button size="icon" variant="ghost" aria-label={`Remove ${e.name}`} onClick={()=>block(b.id,{exercises:b.exercises.filter(x=>x.id!==e.id)})}><Trash2/></Button></div>
          <Textarea className="mt-2" aria-label={`${e.name} instructions`} placeholder="Exercise instructions" value={e.instructions} onChange={ev=>update({instructions:ev.target.value})}/>
          <Textarea className="mt-2" aria-label={`${e.name} coach note`} placeholder="Coach note" value={e.notes} onChange={ev=>update({notes:ev.target.value})}/>
          <QuickSets onFill={(count,value)=>update({sets:Array.from({length:count},(_,n)=>({...target(e.id,n+1,value),...e.sets[n],...parsePrescription(value),id:e.sets[n]?.id??crypto.randomUUID()}))})}/>
          <div className="space-y-3">{e.sets.map((s,n)=><div key={s.id} className="border-t pt-3">
            <div className="mb-2 flex items-center justify-between text-sm font-semibold"><span>Set {n+1}</span><Button size="icon" variant="ghost" aria-label={`Remove set ${n+1}`} onClick={()=>update({sets:e.sets.filter(x=>x.id!==s.id)})}><Trash2/></Button></div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <TargetInput key={`${s.id}-${formatPrescription(s)}`} value={formatPrescription(s)} onChange={value=>set(s.id,parsePrescription(value))}/>
              <WeightTarget key={`${s.id}-${unit}-${s.target_weight_kg}`} value={displayWeight(s.target_weight_kg,unit)} unit={unit} onChange={v=>set(s.id,{target_weight_kg:v===""?null:toKg(Number(v),unit)})}/>
              {(["rpe","rir","pct_1rm"] as const).map(field=><div key={field}><Label className="text-xs">{field==="pct_1rm"?"% of max":field.toUpperCase()}</Label><Input type="number" step="0.5" min={0} max={field==="rpe"?10:field==="pct_1rm"?200:undefined} aria-label={`Set ${n+1} ${field}`} value={s[field]??""} onChange={ev=>set(s.id,{[field]:ev.target.value===""?null:Number(ev.target.value)})}/></div>)}
            </div><Input className="mt-2" placeholder="Set note" aria-label={`Set ${n+1} note`} value={s.note} onChange={ev=>set(s.id,{note:ev.target.value})}/>
          </div>)}</div>
          <Button className="mt-2" variant="ghost" onClick={()=>update({sets:[...e.sets,target(e.id,e.sets.length+1)]})}><Plus/> Add set</Button>
        </div>;
      })}
      {(b.kind!=="straight"||b.exercises.length===0)&&<Select value="" onValueChange={id=>{const picked=library.find(e=>e.id===id);if(!picked)return;const eid=crypto.randomUUID();block(b.id,{exercises:[...b.exercises,{id:eid,block_id:b.id,position:b.exercises.length,exercise_id:picked.id,name:picked.name,instructions:picked.instructions,notes:picked.cues,sets:[1,2,3].map(n=>target(eid,n))}]});}}><SelectTrigger aria-label="Pick library exercise"><SelectValue placeholder="Add library exercise"/></SelectTrigger><SelectContent>{library.map(e=><SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent></Select>}
    </section>)}
    <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={()=>setWorkout(w=>({...w,blocks:[...w.blocks,{id:crypto.randomUUID(),workout_id:w.id,position:w.blocks.length,label:String.fromCharCode(65+w.blocks.length),section_type:"Strength/Power",kind:"straight",exercises:[]}]}))}><Plus/> Add block</Button><Button className="ml-auto" disabled={busy} onClick={save}>{busy?"Saving…":"Save workout"}</Button></div>
  </div>;
}
function TargetInput({value,onChange}:{value:string;onChange:(v:string)=>void}) {const [text,setText]=useState(value);return <div><Label className="text-xs">Reps / time</Label><Input aria-label="Set reps or time" placeholder="4-7 / 00:21" value={text} onChange={e=>setText(e.target.value)} onBlur={()=>onChange(text)}/></div>;}
function WeightTarget({value,unit,onChange}:{value:string;unit:string;onChange:(v:string)=>void}) {const [text,setText]=useState(value);return <div><Label className="text-xs">Target {unit}</Label><Input inputMode="decimal" aria-label="Set target weight" value={text} onChange={e=>setText(e.target.value)} onBlur={()=>{const value=text.replace(",",".");if(value!==""&&(!Number.isFinite(Number(value))||Number(value)<0)){toast.error("Enter a valid target weight");return;}onChange(value);}}/></div>;}
function QuickSets({onFill}:{onFill:(n:number,v:string)=>void}) {const [count,setCount]=useState(3),[value,setValue]=useState("12");return <div className="my-3 flex items-center gap-2"><Input className="w-16" type="number" min={1} max={50} aria-label="Quick set count" value={count} onChange={e=>setCount(Number(e.target.value))}/><span>×</span><Input className="w-24" aria-label="Quick set target" value={value} onChange={e=>setValue(e.target.value)}/><Button variant="outline" size="sm" onClick={()=>{if(count>=1&&count<=50)onFill(count,value);}}>Fill sets</Button></div>;}