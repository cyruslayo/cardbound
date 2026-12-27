// The referee, off to one side: a worker with a Blood of its own, so that nothing on the screen waits for it. It is sent { id, file } and answers with the
// eight numbers of `folded_referee_verify`, and how long they took. If there was more to look at than the live referee has time for, it says so with `more`,
// goes on looking, and answers once again.

const LONG = 8, CAP_REACHED = 3, DEEP = 200000, blood = (async () => {
  const response = await fetch("./cardbound.wasm", { cache: "no-store" });
  if (!response.ok) throw new Error(`HTTP ${response.status} loading cardbound.wasm`);
  const { exports } = (await WebAssembly.instantiate(await response.arrayBuffer(), {})).instance;
  exports.__wasm_call_ctors?.();
  return exports;
})();

self.onmessage = async ({ data: { id, file } }) => {
  try {
    const own = await blood, from = own.blood_alloc(Math.max(file.length, 1), 16) >>> 0, out = own.blood_alloc(LONG * 4, 16) >>> 0, begun = performance.now();
    new Uint8Array(own.memory.buffer, from, file.length).set(file);
    const tell = (more) => { const verdict = [...new Uint32Array(own.memory.buffer, out, LONG)]; self.postMessage({ id, verdict, ms: performance.now() - begun, more: more && verdict[0] === CAP_REACHED }); return verdict[0]; };
    own.folded_referee_verify(from, file.length, out, LONG);
    if (tell(true) === CAP_REACHED) {
      own.folded_referee_deepen(from, file.length, DEEP, out, LONG);
      tell(false);
    }
    own.blood_free(from, Math.max(file.length, 1));
    own.blood_free(out, LONG * 4);
  } catch (error) {
    self.postMessage({ id, error: String(error?.message ?? error) });
  }
};
