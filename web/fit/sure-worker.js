// A worker that always answers: from its text (a page in one file has no worker file to point at), and in the page itself where the browser
// does not start one. An iPhone app shows its pages under an address of its own (hm://local/), where nobody has tried workers yet; without one
// the picture stands still while a hand is built, but everything works.
window.SureWorker = text => {
  const out = {onmessage: null, onerror: null, postMessage: null, kind: 'worker'}, waiting = [];
  let worker = null, alive = false;
  function here() {                                          // the same code, run in the page
    out.kind = 'page'; const self = {postMessage: m => setTimeout(() => out.onmessage && out.onmessage({data: m}))};
    new Function('self', 'postMessage', text)(self, self.postMessage);
    out.postMessage = m => setTimeout(() => self.onmessage({data: m}), 30);      // time to draw in between
    waiting.splice(0).forEach(out.postMessage);
  }
  const give = () => { if (alive || out.kind === 'page') return; try { if (worker) worker.terminate(); } catch { /* it never ran */ } here(); };
  out.postMessage = m => { waiting.push(m); worker.postMessage(m); };
  try {
    worker = new Worker(URL.createObjectURL(new Blob([`self.postMessage({awake: true});\n${text}`], {type: 'text/javascript'})));
    worker.onmessage = e => { if (e.data && e.data.awake) { alive = true; waiting.length = 0; out.postMessage = m => worker.postMessage(m); return; } if (out.kind === 'worker' && out.onmessage) out.onmessage(e); };
    worker.onerror = e => { if (alive) { if (out.onerror) out.onerror(e); } else { e.preventDefault && e.preventDefault(); give(); } };
    setTimeout(give, 4000);
  } catch { here(); }
  return out;
};
