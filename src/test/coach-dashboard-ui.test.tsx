import { render, screen, fireEvent } from "@testing-library/react";
import { expect, it, vi } from "vitest";
const state=vi.hoisted(()=>({component:null as any,data:{links:[{client_id:"a",status:"active",checkin_interval_weeks:1}],pending:[],names:{a:"Client A"},billing:{},covered:{},diary:[],allCheckins:[],checkins:[],allAssignments:[{client_id:"a",status:"assigned",scheduled_date:"2026-11-19"},{client_id:"a",status:"assigned",scheduled_date:"2026-11-18"}],assignments:[],sessions:[]}}));
vi.mock("@tanstack/react-router",()=>({createFileRoute:()=> (options:any)=>{state.component=options.component;return {};},Link:({children,params}:any)=><a href={params?.clientId?`/coach/clients/${params.clientId}`:"#"}>{children}</a>}));
vi.mock("@tanstack/react-start",()=>({useServerFn:()=>vi.fn(),createServerFn:()=>{const b:any={middleware:()=>b,inputValidator:()=>b,handler:()=>vi.fn()};return b;}}));
vi.mock("@/lib/me",()=>({useMe:()=>({data:{id:"coach"}}),todayISO:()=>"2026-11-19",fmtDate:(v:string)=>v,checkinDue:()=>({due:false})}));
vi.mock("@tanstack/react-query",()=>({useQuery:({queryKey}:any)=>({data:queryKey[0]==="coach-dashboard"?state.data:null}),useQueryClient:()=>({})}));
vi.mock("@/components/AppShell",()=>({AppShell:({children}:any)=><main>{children}</main>,Section:({title,action,children}:any)=><section><h2>{title}</h2>{action}{children}</section>,Empty:({children}:any)=><p>{children}</p>,Loading:()=>null,pageHead:()=>({})}));
vi.mock("@/components/Billing",()=>({BillingBadge:()=>null,paymentsEnv:()=>"live"}));
vi.mock("@/integrations/supabase/auth-middleware",()=>({requireSupabaseAuth:{}}));
import "@/routes/_authenticated/coach.index";
it("defaults to client list with workload/nutrition and reaches existing inbox",()=>{
 const Dashboard=state.component;render(<Dashboard/>);
 expect(screen.getByText("1 due today · 1 overdue")).toBeTruthy();expect(screen.getByText("No diary yet · No check-in yet")).toBeTruthy();
 expect(screen.getByText("Client A").closest("a")?.getAttribute("href")).toBe("/coach/clients/a");
 expect(screen.queryByText("Not yet submitted")).toBeNull();
 fireEvent.mouseDown(screen.getByRole("tab",{name:"Inbox"}),{button:0,ctrlKey:false});
 expect(screen.getByText("Not yet submitted")).toBeTruthy();expect(screen.getByText("Upcoming assigned")).toBeTruthy();
});