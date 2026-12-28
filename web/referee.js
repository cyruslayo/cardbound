// The referee, off to one side: a worker with a Blood of its own, so that nothing on the screen waits for it. It is sent { id, file } and answers with the
// eight numbers of `folded_referee_verify`, and how long they took. If there was more to look at than the live referee has time for, it says so with `more`,
// goes on looking, and answers once again. Also supports { id, file, mode: "ablations", checks: [{ key, label, mask }] } for Studio ablation proofs.

const LONG = 8, CAP_REACHED = 3, DEEP = 200000, blood = (async () => {
  const response = await fetch("./cardbound.wasm", { cache: "no-store" });
  if (!response.ok) throw new Error(`HTTP ${response.status} loading cardbound.wasm`);
  const { exports } = (await WebAssembly.instantiate(await response.arrayBuffer(), {})).instance;
  exports.__wasm_call_ctors?.();
  return exports;
})();

self.onmessage = async ({ data: { id, file, mode, checks } }) => {
  try {
    const own = await blood, from = own.blood_alloc(Math.max(file.length, 1), 16) >>> 0, out = own.blood_alloc(LONG * 4, 16) >>> 0, begun = performance.now();
    new Uint8Array(own.memory.buffer, from, file.length).set(file);
    if (mode === "ablations" && Array.isArray(checks)) {
      if (typeof own.folded_referee_verify_laws !== "function") {
        throw new Error("cardbound.wasm does not export folded_referee_verify_laws");
      }
      const results = [];
      for (let i = 0; i < checks.length; i++) {
        const { key, label, mask, masks } = checks[i];
        let result;
        if (Array.isArray(masks) && masks.length === 2) {
          own.folded_referee_verify_laws(from, file.length, DEEP, masks[0] >>> 0, out, LONG);
          const [sA, , pA, stA] = new Uint32Array(own.memory.buffer, out, LONG);
          own.folded_referee_verify_laws(from, file.length, DEEP, masks[1] >>> 0, out, LONG);
          const [sB, , pB, stB] = new Uint32Array(own.memory.buffer, out, LONG);
          const status = sA === 1 || sB === 1 ? 1 : (sA === 3 || sB === 3 ? 3 : 2);
          result = { key, label, status, par: Math.max(pA, pB), states: Math.max(stA, stB) };
        } else {
          own.folded_referee_verify_laws(from, file.length, DEEP, mask >>> 0, out, LONG);
          const [status, , par, states] = new Uint32Array(own.memory.buffer, out, LONG);
          result = { key, label, status, par, states };
        }
        results.push(result);
        self.postMessage({ id, mode: "ablations", progress: { done: i + 1, total: checks.length, result } });
      }
      self.postMessage({ id, mode: "ablations", results, ms: performance.now() - begun });
    } else {
      const tell = (more) => { const verdict = [...new Uint32Array(own.memory.buffer, out, LONG)]; self.postMessage({ id, verdict, ms: performance.now() - begun, more: more && verdict[0] === CAP_REACHED }); return verdict[0]; };
      own.folded_referee_verify(from, file.length, out, LONG);
      if (tell(true) === CAP_REACHED) {
        own.folded_referee_deepen(from, file.length, DEEP, out, LONG);
        tell(false);
      }
    }
    own.blood_free(from, Math.max(file.length, 1));
    own.blood_free(out, LONG * 4);
  } catch (error) {
    self.postMessage({ id, error: String(error?.message ?? error) });
  }
};
