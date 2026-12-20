const K = { token: "sr.token", name: "sr.name", last: "sr.lastRoom" };

function safeGet(k: string) {
  try { return localStorage.getItem(k); } catch { return null; }
}
function safeSet(k: string, v: string | null) {
  try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {}
}

let memToken: string | null = null;
/** Anonymous device token: identifies you in rooms across reloads. Never shown to others. */
export function getToken(): string {
  let t = safeGet(K.token) ?? memToken;
  if (!t) {
    const b = new Uint8Array(16);
    crypto.getRandomValues(b);
    t = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
    safeSet(K.token, t);
    memToken = t;
  }
  return t;
}

export const getName = () => safeGet(K.name) ?? "";
export const setName = (n: string) => safeSet(K.name, n);
export const getLastRoom = () => safeGet(K.last);
export const setLastRoom = (c: string | null) => safeSet(K.last, c);
