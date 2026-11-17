import { z } from "zod";
export const assistantScopes = ["diary:write", "diary:read", "workouts:read", "workouts:plan", "workouts:log"] as const;
export async function hashAssistantKey(raw: string) {
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw));
 return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
}
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>{const d=new Date(s);return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10)===s;});
export const assistantWindow=z.object({from:date,to:date}).refine(d=>d.from<=d.to && (Date.parse(d.to)-Date.parse(d.from))/86400000<93,"Use an inclusive window of at most 93 days.");