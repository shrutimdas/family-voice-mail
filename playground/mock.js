// Playground stand-in for Supabase: same calls, sample data kept in memory.
const safeLS = (() => {
  const mem = {};
  try { localStorage.setItem('__t', '1'); localStorage.removeItem('__t'); return localStorage; }
  catch { return { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } }; }
})();

function makeWav(seconds, notes) {
  const rate = 22050, n = Math.floor(seconds * rate);
  const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const t = i / rate, f = notes[Math.floor(t / (seconds / notes.length)) % notes.length];
    const env = Math.min(1, t * 8) * Math.min(1, (seconds - t) * 4);
    v.setInt16(44 + i * 2, Math.sin(2 * Math.PI * f * t) * 6000 * env, true);
  }
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}

const PHOTO = 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#d8c3a0"/><rect x="0" y="190" width="400" height="110" fill="#b48e62"/><circle cx="320" cy="70" r="34" fill="#f4dca8"/><rect x="70" y="110" width="120" height="90" fill="#8a5a3c"/><polygon points="60,112 130,60 200,112" fill="#6e3f2a"/><rect x="115" y="150" width="30" height="50" fill="#3d2618"/><circle cx="250" cy="170" r="16" fill="#5b3a2a"/><rect x="236" y="186" width="28" height="44" rx="10" fill="#c9521f"/><text x="200" y="285" font-family="monospace" font-size="14" text-anchor="middle" fill="#3d2618">sample photo</text></svg>`);

const t0 = Date.parse('2026-11-30T12:00:00Z');
const at = (min) => new Date(t0 + min * 60000).toISOString();
const files = {
  'DEMO/photos/house.svg': PHOTO,
  a1: makeWav(4, [262, 330, 392]), a2: makeWav(3, [294, 370]), a3: makeWav(5, [220, 277, 330, 277]),
  a4: makeWav(3, [349, 440]), a5: makeWav(4, [196, 247, 294]), a6: makeWav(3, [330, 262]),
};
const DB = {
  tapes: [
    { id: 't1', family_code: 'DEMO', number: 1, released_at: '2026-12-07T23:00:00Z', created_at: at(0) },
    { id: 't2', family_code: 'DEMO', number: 2, released_at: null, created_at: at(10000) },
  ],
  questions: [
    { id: 'q1', family_code: 'DEMO', tape_id: 't1', asked_by: 'Anu', text: 'How did you two meet?', photo_path: null, created_at: at(1) },
    { id: 'q2', family_code: 'DEMO', tape_id: 't1', asked_by: 'Ravi', text: "What's a song you can't stop listening to?", photo_path: null, created_at: at(2) },
    { id: 'q3', family_code: 'DEMO', tape_id: 't1', asked_by: 'Meera', text: 'Tell us about the house you grew up in.', photo_path: 'DEMO/photos/house.svg', created_at: at(3) },
    { id: 'q4', family_code: 'DEMO', tape_id: 't2', asked_by: 'Anu', text: 'What were you thinking about when you were my age?', photo_path: null, created_at: at(10001) },
    { id: 'q5', family_code: 'DEMO', tape_id: 't2', asked_by: 'Meera', text: 'Can you tell us some stories from this birthday?', photo_path: 'DEMO/photos/house.svg', created_at: at(10002) },
  ],
  answers: [
    { id: 'x1', family_code: 'DEMO', tape_id: 't1', question_id: 'q1', name: 'Meera', audio_path: 'a1', seconds: 254, created_at: at(4) },
    { id: 'x2', family_code: 'DEMO', tape_id: 't1', question_id: 'q1', name: 'Ravi', audio_path: 'a2', seconds: 131, created_at: at(5) },
    { id: 'x3', family_code: 'DEMO', tape_id: 't1', question_id: 'q2', name: 'Kiran', audio_path: 'a3', seconds: 48, created_at: at(6) },
    { id: 'x4', family_code: 'DEMO', tape_id: 't1', question_id: 'q2', name: 'Meera', audio_path: 'a4', seconds: 75, created_at: at(7) },
    { id: 'x5', family_code: 'DEMO', tape_id: 't1', question_id: 'q3', name: 'Ravi', audio_path: 'a5', seconds: 312, created_at: at(8) },
    { id: 'x6', family_code: 'DEMO', tape_id: 't2', question_id: 'q4', name: 'Ravi', audio_path: 'a6', seconds: 96, created_at: at(10003) },
  ],
};

function query(table) {
  const filters = [];
  let ord = null, lim = null, single = false, op = 'select', payload = null;
  const run = () => {
    const T = DB[table];
    if (op === 'insert') {
      const row = { id: crypto.randomUUID(), created_at: new Date().toISOString(), released_at: null, photo_path: null, ...payload };
      T.push(row);
      return { data: single ? row : [row], error: null };
    }
    let r = T.filter((x) => filters.every((f) => f(x)));
    if (op === 'update') { r.forEach((x) => Object.assign(x, payload)); return { data: r, error: null }; }
    if (ord) r = [...r].sort((a, b) => (a[ord[0]] > b[ord[0]] ? 1 : a[ord[0]] < b[ord[0]] ? -1 : 0) * (ord[1] ? 1 : -1));
    if (lim != null) r = r.slice(0, lim);
    return single ? { data: r[0] ?? null, error: r[0] ? null : new Error('Not found') } : { data: r, error: null };
  };
  const b = {
    select: () => b,
    eq: (k, v) => (filters.push((r) => r[k] === v), b),
    is: (k, v) => (filters.push((r) => (r[k] ?? null) === v), b),
    not: (k) => (filters.push((r) => (r[k] ?? null) !== null), b),
    order: (k, o) => ((ord = [k, !o || o.ascending !== false]), b),
    limit: (n) => ((lim = n), b),
    single: () => ((single = true), b),
    insert: (obj) => ((op = 'insert'), (payload = obj), b),
    update: (obj) => ((op = 'update'), (payload = obj), b),
    then: (res) => { try { res(run()); } catch (e) { res({ data: null, error: e }); } },
  };
  return b;
}

const sb = {
  from: query,
  storage: { from: () => ({
    upload: async (path, blob) => { files[path] = URL.createObjectURL(blob); return { data: { path }, error: null }; },
    getPublicUrl: (path) => ({ data: { publicUrl: files[path] || '' } }),
  }) },
  channel: () => { const c = { on: () => c, subscribe: () => c }; return c; },
  removeChannel: () => {},
};

// The viewer's frame blocks the microphone, so recording falls back to a simulated voice.
async function getMic() {
  try { return await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator(), gain = ctx.createGain(), dest = ctx.createMediaStreamDestination();
    osc.frequency.value = 180; osc.connect(gain).connect(dest); osc.start();
    const wobble = setInterval(() => { gain.gain.value = Math.random() < 0.25 ? 0.02 : 0.2 + Math.random() * 0.8; osc.frequency.value = 140 + Math.random() * 120; }, 120);
    const stream = dest.stream;
    const tr = stream.getAudioTracks()[0], stop = tr.stop.bind(tr);
    tr.stop = () => { clearInterval(wobble); osc.stop(); ctx.close(); stop(); };
    return stream;
  }
}
