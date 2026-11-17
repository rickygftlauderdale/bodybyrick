export const RICK_ID = "1fe3ff05-5438-40ba-a02b-fc96ced83984";
export const SELF_VIEW_KEY = "bbr-self-training";
export function canSelfTrain(me: { id: string; role: string | null } | null | undefined) {
  return me?.id === RICK_ID && me.role === "coach";
}
export function selfClientName(id: string, name: string) {
  return id === RICK_ID ? `${name} (me)` : name;
}