import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FoodDiary } from "@/components/FoodDiary";
import { MealScan } from "@/components/MealScan";
const RICK="1fe3ff05-5438-40ba-a02b-fc96ced83984", ME="00000000-0000-0000-0000-000000000002";
const { api, scan, viewState } = vi.hoisted(()=>({viewState:{self:false,role:"client"},scan:{scanMeal:vi.fn()},api:{getDiary:vi.fn(),searchFood:vi.fn(),getFood:vi.fn(),saveFood:vi.fn(),copyMeal:vi.fn(),deleteFood:vi.fn(),favoriteFood:vi.fn()}}));
vi.mock("@tanstack/react-start",()=>({useServerFn:(fn:unknown)=>fn}));
vi.mock("@/lib/food-diary.functions",()=>api);
vi.mock("@/lib/meal-scan.functions",()=>scan);
vi.mock("@/lib/me",()=>({useMe:()=>({data:{id:viewState.self?RICK:ME,role:viewState.role}}),todayISO:()=>"2026-11-08"}));
vi.mock("@/lib/use-training-view",()=>({useTrainingView:()=>({clientView:viewState.role==="client"||viewState.self,selfTraining:viewState.self})}));
vi.mock("@/components/AppShell",()=>({AppShell:({children}:{children:React.ReactNode})=><main>{children}</main>}));
vi.mock("sonner",()=>({toast:{success:vi.fn(),error:vi.fn()}}));
const egg={id:9,name:"Egg, whole",brand:"",source:"Foundation",basis:"100g",values:{calories:155,protein:13,carbs:1.1,fat:11},portions:[{label:"1 large",grams:50}],servingGrams:null};
const item=(o:object={})=>({name:"eggs",amount:2,unit:"1 large",food:egg,candidates:[],estimate:null,...o});
const wrap=(ui:React.ReactNode)=>render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}>{ui}</QueryClientProvider>);
class FakeRecorder{static isTypeSupported=()=>true;state="inactive";mimeType="audio/mp4";ondataavailable:((e:{data:Blob})=>void)|null=null;onstop:(()=>void)|null=null;start(){this.state="recording";}stop(){this.state="inactive";this.ondataavailable?.({data:new Blob(["a"],{type:"audio/mp4"})});this.onstop?.();}}
const stream={getTracks:()=>[{stop:vi.fn()}]};
function mic(impl:()=>Promise<unknown>){Object.defineProperty(window,"isSecureContext",{value:true,configurable:true});Object.defineProperty(navigator,"mediaDevices",{value:{getUserMedia:vi.fn(impl)},configurable:true});(globalThis as {MediaRecorder?:unknown}).MediaRecorder=FakeRecorder;}
const onSaved=vi.fn(async()=>{});
async function voiceTo(result:object){scan.scanMeal.mockResolvedValue(result);mic(async()=>stream);wrap(<MealScan clientId={ME} date="2026-11-08" meal="lunch" onSaved={onSaved}/>);fireEvent.click(screen.getByRole("button",{name:/Log by voice/}));await screen.findByText(/Say what you ate/);fireEvent.click(screen.getByRole("button",{name:"Stop recording"}));}
afterEach(cleanup);
beforeEach(()=>{viewState.self=false;viewState.role="client";vi.clearAllMocks();api.getDiary.mockResolvedValue({entries:[],targets:null,recent:[],favorites:[]});api.saveFood.mockResolvedValue({ok:true});api.searchFood.mockResolvedValue({error:null,foods:[{id:9,name:"Egg, whole",brand:"",source:"Foundation"}]});api.getFood.mockResolvedValue({error:null,food:egg});});
describe("meal scan entry points",()=>{
 it("client own diary shows both buttons",async()=>{wrap(<FoodDiary/>);expect(await screen.findByRole("button",{name:/Scan photo/})).toBeTruthy();expect(screen.getByRole("button",{name:/Log by voice/})).toBeTruthy();});
 it("self-training coach (Rick) sees them on his own diary",async()=>{viewState.self=true;viewState.role="coach";wrap(<FoodDiary/>);expect(await screen.findByRole("button",{name:/Log by voice/})).toBeTruthy();});
 it("coach viewing a client diary does not",async()=>{viewState.role="coach";wrap(<FoodDiary clientId={ME}/>);await waitFor(()=>expect(api.getDiary).toHaveBeenCalled());expect(screen.queryByRole("button",{name:/Log by voice/})).toBeNull();expect(screen.queryByRole("button",{name:/Scan photo/})).toBeNull();});
 it("photo input lets the user pick camera or library (no forced capture)",()=>{wrap(<MealScan clientId={ME} date="2026-11-08" onSaved={onSaved}/>);expect(screen.getByLabelText("Meal photo").hasAttribute("capture")).toBe(false);});
});
describe("voice confirm flow",()=>{
 it("records, processes, confirms, edits and saves only on Log with the signed-in id",async()=>{
  let resolve:(v:object)=>void=()=>{};scan.scanMeal.mockReturnValue(new Promise(r=>{resolve=r;}));mic(async()=>stream);
  wrap(<MealScan clientId={ME} date="2026-11-08" meal="lunch" onSaved={onSaved}/>);
  fireEvent.click(screen.getByRole("button",{name:/Log by voice/}));
  expect(await screen.findByText(/Recording 0:00/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Stop recording"}));
  expect(await screen.findByText("Transcribing your meal…")).toBeTruthy();
  resolve({ok:true,transcript:"two eggs and toast",items:[item(),item({name:"toast",food:{...egg,id:10,name:"Toast"}})]});
  expect(await screen.findByText(/two eggs and toast/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Edit eggs"}));
  fireEvent.change(screen.getByLabelText("Amount"),{target:{value:"3"}});
  fireEvent.click(screen.getByRole("button",{name:"Delete toast"}));
  fireEvent.change(screen.getByLabelText("Meal"),{target:{value:"dinner"}});
  fireEvent.click(screen.getByRole("button",{name:"Add another item"}));
  fireEvent.change(screen.getByLabelText("Search USDA foods for this item"),{target:{value:"egg"}});
  fireEvent.click(screen.getByRole("button",{name:"Search"}));
  fireEvent.click(await screen.findByRole("button",{name:"Egg, whole"}));
  await screen.findByRole("button",{name:"Log 2 items"});
  expect(api.saveFood).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"Log 2 items"}));
  await waitFor(()=>expect(api.saveFood).toHaveBeenCalledTimes(2));
  expect(api.saveFood.mock.calls[0]?.[0]).toMatchObject({data:{clientId:ME,meal:"dinner",amount:3,unit:"1 large"}});
 });
 it("cancel discards without saving",async()=>{await voiceTo({ok:true,transcript:"eggs",items:[item()]});await screen.findByText("Check your meal");fireEvent.click(screen.getByRole("button",{name:"Cancel"}));expect(screen.queryByText("Check your meal")).toBeNull();expect(api.saveFood).not.toHaveBeenCalled();});
 it("unmatched items block logging with a clear message",async()=>{await voiceTo({ok:true,transcript:"mystery",items:[item({name:"mystery stew",food:null,candidates:[{id:9,name:"Egg, whole",brand:"",source:"F"}]})]});expect(await screen.findByText(/couldn't confidently match “mystery stew”/)).toBeTruthy();expect(screen.getByText(/Match or delete 1 item/)).toBeTruthy();expect((screen.getByRole("button",{name:"Log 1 item"}) as HTMLButtonElement).disabled).toBe(true);});
 it.each(["AI credits are used up.","Too many requests. Try again in a minute.","You've reached today's limit of 30 scans.","We didn't catch a meal."])("shows server message: %s",async msg=>{await voiceTo({ok:false,message:msg});expect((await screen.findByRole("alert")).textContent).toBe(msg);});
 it("mic denied shows settings help",async()=>{mic(async()=>{throw new DOMException("no","NotAllowedError");});wrap(<MealScan clientId={ME} date="2026-11-08" onSaved={onSaved}/>);fireEvent.click(screen.getByRole("button",{name:/Log by voice/}));expect((await screen.findByRole("alert")).textContent).toMatch(/Microphone access is off/);});
});
describe("photo flow",()=>{
 it("shows thumbnail and confirm list",async()=>{scan.scanMeal.mockResolvedValue({ok:true,transcript:null,items:[item()]});URL.createObjectURL=vi.fn(()=>"blob:x");URL.revokeObjectURL=vi.fn();vi.stubGlobal("Image",class{onerror:(()=>void)|null=null;set src(_v:string){setTimeout(()=>this.onerror?.(),0);}});
  wrap(<MealScan clientId={ME} date="2026-11-08" onSaved={onSaved}/>);
  fireEvent.change(screen.getByLabelText("Meal photo"),{target:{files:[new File(["x"],"m.jpg",{type:"image/jpeg"})]}});
  expect(await screen.findByAltText("Your meal photo")).toBeTruthy();expect(scan.scanMeal.mock.calls[0]?.[0]).toMatchObject({data:{kind:"photo",clientId:ME}});});
});
