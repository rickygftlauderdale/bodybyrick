import { useState } from "react";
import { useQuery,useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy,KeyRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { supabase } from "@/integrations/supabase/client";
import { createAssistantKey,revokeAssistantKey } from "@/lib/assistant-keys.functions";
import { assistantScopes } from "@/lib/assistant-key";
export function AssistantAccess() {
 const [raw,setRaw]=useState<string|null>(null),[label,setLabel]=useState("Assistant"),[busy,setBusy]=useState(false);
 const qc=useQueryClient(),create=useServerFn(createAssistantKey),revoke=useServerFn(revokeAssistantKey);
 const keys=useQuery({queryKey:["assistant-keys"],queryFn:async()=>{const r=await supabase.from("assistant_api_keys").select("id,label,last_four,created_at,scopes,revoked_at").order("created_at",{ascending:false});if(r.error)throw r.error;return r.data;}});
 async function act(fn:()=>Promise<unknown>){setBusy(true);try{await fn();await qc.invalidateQueries({queryKey:["assistant-keys"]});}catch{toast.error("Couldn't update assistant access.");}finally{setBusy(false);}}
 return <section className="mt-6 border-y py-5"><h3 className="mb-3 text-xl font-bold">Assistant access</h3>
 <Label htmlFor="assistant-label">Key name</Label><Input id="assistant-label" value={label} maxLength={100} onChange={e=>setLabel(e.target.value)} />
 <Button className="mt-3" disabled={busy||!label.trim()} onClick={()=>act(async()=>{setRaw(null);const r=await create({data:{label,scopes:[...assistantScopes]}});setRaw(r.raw);})}><KeyRound/>Generate key</Button>
 {raw&&<div className="my-4 space-y-2"><p className="text-sm text-warning">Copy this key now. It is shown only once. Anyone with it can access your permitted data.</p><code className="block break-all text-sm">{raw}</code><Button variant="outline" onClick={async()=>{try{await navigator.clipboard.writeText(raw);toast.success("Key copied");}catch{toast.error("Couldn't copy the key.");}}}><Copy/>Copy key</Button><Button variant="ghost" onClick={()=>setRaw(null)}>Done</Button></div>}
 {keys.isPending?<p role="status">Loading keys…</p>:keys.isError?<p role="alert">Couldn't load keys.</p>:<ul className="mt-4 divide-y">{keys.data?.map(k=><li key={k.id} className="py-3"><p className="font-semibold">{k.label} · …{k.last_four}</p><p className="break-words text-xs text-muted-foreground">{new Date(k.created_at).toLocaleDateString()} · {k.scopes.join(", ")}</p>{k.revoked_at?<p className="text-sm">Revoked</p>:<Button variant="outline" size="sm" disabled={busy} onClick={()=>{if(confirm("Revoke this assistant key?"))void act(async()=>{await revoke({data:k.id});setRaw(null);});}}>Revoke</Button>}</li>)}</ul>}
 </section>;
}