import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const app = document.getElementById('app');
const player = document.getElementById('player');
const tabs = document.getElementById('tabs');
const whoEl = document.getElementById('who');

let me = JSON.parse(localStorage.getItem('ft_me') || 'null');
let view = 'week';
let openTapeId = null;
let channel = null;
const rec = { qid: null, mr: null, chunks: [], blob: null, url: null, start: 0, seconds: 0, timer: null, state: 'idle' };

const LIBRARY = [
  ['Growing up', ['What did your street look like when you were ten?', 'What games did you play as a kid?', 'Tell us about the house you grew up in.']],
  ['At my age', ['What were you thinking about when you were my age?', 'What was your first job, and what did it teach you?', 'What scared you most when you were in your twenties?']],
  ['Love and family', ['How did you two meet?', 'What do you remember about the day I was born?', 'What family tradition do you hope we keep?']],
  ['Wishes and advice', ["What's a wish you have for each of us as we grow older?", 'What do you wish someone had told you at 25?', "What's something you're proud of that we might not know?"]],
  ['This week', ['What made you laugh this week?', "What's a song you can't stop listening to?", "What's something small you're grateful for right now?"]],
];

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (s) => `${Math.floor((s || 0) / 60)}:${String((s || 0) % 60).padStart(2, '0')}`;
const audioUrl = (path) => sb.storage.from('answers').getPublicUrl(path).data.publicUrl;
const fail = (e) => { console.error(e); toast(e.message || 'Something went wrong'); };

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3200);
}

const FADED = ['#ffb59f', '#a9d3ef', '#bfe3a0', '#ffd98a', '#d9bdf2', '#ff9fc0'];
const tapeColor = (n) => FADED[((n || 1) - 1) % FADED.length];
function cassette(label, sub, big = false, spinning = false, n = 1) {
  return `<div class="cassette ${big ? 'big' : ''} ${spinning ? 'spin' : ''}" style="--label:${tapeColor(n)}">
    <div class="label"><span class="l1">${esc(label)}</span><span class="l2">${esc(sub)}</span></div>
    <div class="window"><span class="reel"></span><span class="tape-line"></span><span class="reel"></span></div>
  </div>`;
}

// ---------- data ----------
async function currentTape() {
  const { data, error } = await sb.from('tapes').select('*').eq('family_code', me.code).is('released_at', null).order('number', { ascending: false }).limit(1);
  if (error) throw error;
  if (data.length) return data[0];
  const { data: last } = await sb.from('tapes').select('number').eq('family_code', me.code).order('number', { ascending: false }).limit(1);
  const number = last && last.length ? last[0].number + 1 : 1;
  const { data: created, error: e2 } = await sb.from('tapes').insert({ family_code: me.code, number }).select().single();
  if (e2) throw e2;
  return created;
}

async function tapeContents(tapeId) {
  const [q, a] = await Promise.all([
    sb.from('questions').select('*').eq('tape_id', tapeId).order('created_at'),
    sb.from('answers').select('*').eq('tape_id', tapeId).order('created_at'),
  ]);
  if (q.error) throw q.error;
  if (a.error) throw a.error;
  return { questions: q.data, answers: a.data };
}

// ---------- views ----------
function renderJoin() {
  tabs.hidden = true;
  whoEl.innerHTML = '';
  app.innerHTML = `
  <section class="join">
    <div class="join-text">
      <h1>Your family's voices, one tape a week.</h1>
      <p class="lede">Ask each other the questions you never get to on calls. Everyone records an answer. On release day, the tape drops for the whole family.</p>
    </div>
    <div class="join-tape">${cassette('Family Tapes', 'side A')}</div>
    <form id="joinForm" class="card form">
      <label>Family code<span class="code-row"><input name="code" id="codeInput" required placeholder="e.g. DAS-TAPES-4821" autocomplete="off"><button type="button" class="btn small" id="genCode">Make me a code</button></span></label>
      <label>Your name<input name="name" required placeholder="Your first name" autocomplete="off"></label>
      <button class="btn primary">Join the family</button>
      <p class="hint">Starting a new family? Make a code and share it with them. Joining one? Type the code they sent you. Everyone with the same code shares the same tapes.</p>
    </form>
  </section>`;
  document.getElementById('genCode').onclick = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const part = () => Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
    document.getElementById('codeInput').value = `TAPE-${part()}-${part()}`;
  };
  document.getElementById('joinForm').onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    me = { code: f.get('code').trim().toUpperCase(), name: f.get('name').trim() };
    localStorage.setItem('ft_me', JSON.stringify(me));
    start();
  };
}

async function renderWeek() {
  const tape = await currentTape();
  const { questions, answers } = await tapeContents(tape.id);
  const byQ = (qid) => answers.filter((a) => a.question_id === qid);
  const total = answers.length;
  app.innerHTML = `
  <section class="hero">
    ${cassette(`Tape #${tape.number}`, 'recording now…', true, false, tape.number)}
    <div>
      <p class="eyebrow">This week</p>
      <h1>Tape #${tape.number} is recording</h1>
      <p class="lede">${questions.length} question${questions.length === 1 ? '' : 's'} · ${total} answer${total === 1 ? '' : 's'} in. Nobody hears anything until the tape is released.</p>
    </div>
  </section>

  <form id="askForm" class="card form ask">
    <label>Ask the family a question<textarea name="text" id="askText" rows="2" required placeholder="What were you thinking about when you were my age?"></textarea></label>
    <details class="library">
      <summary>Need an idea? Open the question library</summary>
      ${LIBRARY.map(([theme, qs]) => `<div class="lib-theme"><p class="lib-name">${esc(theme)}</p>
        ${qs.map((q) => `<button type="button" class="lib-q" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>`).join('')}
    </details>
    <div class="photo-row">
      <label class="btn file">Add a photo<input type="file" name="photo" id="askPhoto" accept="image/*" hidden></label>
      <img id="photoPreview" class="photo-preview" alt="Photo to ask about" hidden>
      <span class="muted" id="photoHint">Optional: ask about a photo</span>
    </div>
    <button class="btn primary" id="askBtn">Add to this week's tape</button>
  </form>

  <section class="questions jcard">
    <div class="jcard-head"><span>Side A</span><span>Tape #${tape.number}</span></div>
    ${questions.length === 0 ? `<p class="empty">No questions yet. Ask the first one.</p>` : ''}
    ${questions.map((q, i) => {
      const ans = byQ(q.id);
      const mine = ans.find((a) => a.name === me.name);
      return `<article class="q">
        <p class="track">Track ${i + 1} · asked by ${esc(q.asked_by)}</p>
        <h3>${esc(q.text)}</h3>
        ${q.photo_path ? `<button type="button" class="photo-btn" data-full="${esc(audioUrl(q.photo_path))}" aria-label="View the full photo"><img class="q-photo" src="${esc(audioUrl(q.photo_path))}" alt="Photo shared with this question" loading="lazy"><span class="expand">from ${esc(q.asked_by)} · tap to open</span></button>` : ''}
        <div class="chips">${ans.length ? ans.map((a) => `<span class="chip">${esc(a.name)} answered</span>`).join('') : '<span class="muted">No answers yet</span>'}</div>
        ${mine ? `<p class="done">Your answer is saved (${fmt(mine.seconds)}). Everyone hears it when the tape is released.</p>`
          : `<div class="recorder" data-q="${q.id}">${recorderUI(q.id)}</div>`}
      </article>`;
    }).join('')}
  </section>

  ${questions.length ? `<section class="release card">
    <div><h3>Release Tape #${tape.number}</h3><p class="muted">In the real app this happens every Sunday evening. For now, press it when everyone's in.</p></div>
    <button id="releaseBtn" class="btn primary">Release to the family</button>
  </section>` : ''}`;

  const askText = document.getElementById('askText');
  app.querySelectorAll('.lib-q').forEach((b) => (b.onclick = () => {
    askText.value = b.dataset.q;
    b.closest('details').open = false;
    askText.focus();
  }));
  const photoInput = document.getElementById('askPhoto');
  photoInput.onchange = () => {
    const f = photoInput.files[0];
    const img = document.getElementById('photoPreview');
    if (!f) { img.hidden = true; return; }
    img.src = URL.createObjectURL(f);
    img.hidden = false;
    document.getElementById('photoHint').textContent = f.name;
  };
  document.getElementById('askForm').onsubmit = async (e) => {
    e.preventDefault();
    const text = askText.value.trim();
    if (!text) return;
    const btn = document.getElementById('askBtn');
    btn.disabled = true;
    btn.textContent = 'Adding…';
    let photo_path = null;
    const f = photoInput.files[0];
    if (f) {
      const ext = (f.name.split('.').pop() || 'jpg').toLowerCase();
      photo_path = `${me.code}/photos/${crypto.randomUUID()}.${ext}`;
      const up = await sb.storage.from('answers').upload(photo_path, f, { contentType: f.type || 'image/jpeg' });
      if (up.error) { btn.disabled = false; btn.textContent = "Add to this week's tape"; return fail(up.error); }
    }
    const { error } = await sb.from('questions').insert({ family_code: me.code, tape_id: tape.id, asked_by: me.name, text, photo_path });
    if (error) return fail(error);
    renderWeek().catch(fail);
  };
  const rb = document.getElementById('releaseBtn');
  if (rb) rb.onclick = async () => {
    rb.disabled = true;
    const { error } = await sb.from('tapes').update({ released_at: new Date().toISOString() }).eq('id', tape.id);
    if (error) return fail(error);
    await currentTape();
    openTapeId = tape.id;
    setView('tape');
    toast(`Tape #${tape.number} is out`);
  };
  bindRecorders(tape.id);
}

function recorderUI(qid) {
  const active = rec.qid === qid;
  const st = active ? rec.state : 'idle';
  const spinning = st === 'recording';
  const status = st === 'recording' ? `<span class="pulse"></span><span class="timer">REC ${fmt(rec.seconds)}</span>`
    : st === 'ready' ? `<span class="timer">Your answer · ${fmt(rec.seconds)}</span>` : `<span class="timer">Press REC and just talk</span>`;
  return `<div class="deck-rec ${spinning ? 'spin' : ''}">
    <div class="deck-top">
      <div class="deck-window"><span class="reel"></span><span class="tape-line"></span><span class="reel"></span></div>
      <div class="deck-status">${status}</div>
    </div>
    ${st === 'recording' ? `<canvas class="wave" width="640" height="72" aria-label="Live voice level"></canvas>` : ''}
    <div class="keys">
      <button class="key rec-key" data-act="start" ${st === 'recording' ? 'disabled aria-pressed="true"' : ''}><span class="kdot"></span>${st === 'ready' ? 'Redo' : 'Rec'}</button>
      <button class="key" data-act="stop" ${st === 'recording' ? '' : 'disabled'}>■ Stop</button>
      <button class="key" data-act="preview" ${st === 'ready' ? '' : 'disabled'}>▶ Play</button>
    </div>
    ${st === 'ready' ? `<audio class="rec-audio" src="${rec.url}"></audio><button class="btn primary add" data-act="send">Add my answer to the tape</button>` : ''}
  </div>`;
}

function refreshRecorder(qid) {
  const el = document.querySelector(`.recorder[data-q="${qid}"]`);
  if (el) el.innerHTML = recorderUI(qid);
}

function bindRecorders(tapeId) {
  app.querySelectorAll('.recorder').forEach((el) => {
    el.onclick = async (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (!act) return;
      const qid = el.dataset.q;
      if (act === 'start') startRec(qid).catch(fail);
      if (act === 'stop') stopRec();
      if (act === 'send') sendRec(tapeId).catch(fail);
      if (act === 'preview') {
        const a = el.querySelector('.rec-audio');
        const deck = el.querySelector('.deck-rec');
        if (!a) return;
        if (a.paused) { a.play(); deck.classList.add('spin'); a.onended = () => deck.classList.remove('spin'); }
        else { a.pause(); deck.classList.remove('spin'); }
      }
    };
  });
}

function pickMime() {
  const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
  return types.find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';
}

async function startRec(qid) {
  if (rec.mr && rec.state === 'recording') stopRec();
  const prev = rec.qid;
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mime = pickMime();
  rec.mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  Object.assign(rec, { qid, chunks: [], blob: null, url: null, start: Date.now(), seconds: 0, state: 'recording' });
  rec.mr.ondataavailable = (e) => e.data.size && rec.chunks.push(e.data);
  rec.mr.onstop = () => {
    stream.getTracks().forEach((t) => t.stop());
    if (rec.ctx) { rec.ctx.close(); rec.ctx = null; }
    rec.blob = new Blob(rec.chunks, { type: rec.mr.mimeType || 'audio/webm' });
    rec.url = URL.createObjectURL(rec.blob);
    rec.state = 'ready';
    refreshRecorder(rec.qid);
  };
  rec.mr.start();
  startWave(stream);
  clearInterval(rec.timer);
  rec.timer = setInterval(() => { rec.seconds = Math.round((Date.now() - rec.start) / 1000); const t = document.querySelector('.recorder .timer'); if (t) t.textContent = `Recording ${fmt(rec.seconds)}`; }, 500);
  if (prev && prev !== qid) refreshRecorder(prev);
  refreshRecorder(qid);
}

function startWave(stream) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const data = new Uint8Array(analyser.fftSize);
    const history = [];
    rec.ctx = ctx;
    const draw = () => {
      if (rec.state !== 'recording') return;
      const c = document.querySelector('.recorder canvas.wave');
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) { const v = (data[i] - 128) / 128; sum += v * v; }
      history.push(Math.min(1, Math.sqrt(sum / data.length) * 4));
      if (c) {
        const g = c.getContext('2d');
        const bars = 64, bw = c.width / bars;
        while (history.length > bars) history.shift();
        g.clearRect(0, 0, c.width, c.height);
        g.fillStyle = '#c9521f';
        history.forEach((lvl, i) => {
          const h = Math.max(4, lvl * c.height);
          const x = c.width - (history.length - i) * bw;
          g.fillRect(x + 2, (c.height - h) / 2, bw - 4, h);
        });
      }
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
  } catch (e) { console.warn('wave', e); }
}

function stopRec() {
  clearInterval(rec.timer);
  rec.seconds = Math.max(1, Math.round((Date.now() - rec.start) / 1000));
  if (rec.mr && rec.mr.state !== 'inactive') rec.mr.stop();
}

async function sendRec(tapeId) {
  const btn = document.querySelector('.recorder [data-act="send"]');
  if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
  const type = rec.blob.type || 'audio/webm';
  const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
  const path = `${me.code}/${tapeId}/${crypto.randomUUID()}.${ext}`;
  const up = await sb.storage.from('answers').upload(path, rec.blob, { contentType: type });
  if (up.error) throw up.error;
  const { error } = await sb.from('answers').insert({ family_code: me.code, tape_id: tapeId, question_id: rec.qid, name: me.name, audio_path: path, seconds: rec.seconds });
  if (error) throw error;
  Object.assign(rec, { qid: null, mr: null, chunks: [], blob: null, url: null, state: 'idle' });
  toast('Saved. Everyone hears it when the tape is released.');
  renderWeek().catch(fail);
}

async function renderShelf() {
  const { data: tapes, error } = await sb.from('tapes').select('*').eq('family_code', me.code).not('released_at', 'is', null).order('number', { ascending: false });
  if (error) throw error;
  app.innerHTML = `
  <section class="shelf-head"><p class="eyebrow">Shelf</p><h1>Every tape your family has made</h1></section>
  ${tapes.length === 0 ? `<p class="empty">No tapes released yet. Record this week's, then release it.</p>` : ''}
  <section class="shelf">
    ${tapes.map((t, i) => `<button class="spine" data-tape="${t.id}" style="--label:${tapeColor(t.number)};--tilt:${[0.4, -0.3, 0.2, -0.5, 0.3][i % 5]}deg">
      <span class="spine-hole"></span>
      <span class="spine-label"><span class="spine-title">Tape #${t.number}</span><span class="spine-date">${new Date(t.released_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span></span>
      <span class="spine-hole"></span>
    </button>`).join('')}
  </section>`;
  app.querySelectorAll('[data-tape]').forEach((b) => (b.onclick = () => { openTapeId = b.dataset.tape; setView('tape'); }));
}

async function renderTape() {
  const { data: tape, error } = await sb.from('tapes').select('*').eq('id', openTapeId).single();
  if (error) throw error;
  const { questions, answers } = await tapeContents(tape.id);
  const date = new Date(tape.released_at).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });
  app.innerHTML = `
  <button class="back" id="backBtn">← Shelf</button>
  <section class="deck">
    <div id="deckCassette">${cassette(`Tape #${tape.number}`, date, true, false, tape.number)}</div>
    <p id="nowPlaying" class="now">Press play on any answer</p>
  </section>
  <section class="questions jcard">
    <div class="jcard-head"><span>Side A</span><span>Tape #${tape.number}</span></div>
    ${questions.map((q, i) => {
      const ans = answers.filter((a) => a.question_id === q.id);
      return `<article class="q">
        <p class="track">Track ${i + 1} · asked by ${esc(q.asked_by)}</p>
        <h3>${esc(q.text)}</h3>
        ${q.photo_path ? `<button type="button" class="photo-btn" data-full="${esc(audioUrl(q.photo_path))}" aria-label="View the full photo"><img class="q-photo" src="${esc(audioUrl(q.photo_path))}" alt="Photo shared with this question" loading="lazy"><span class="expand">from ${esc(q.asked_by)} · tap to open</span></button>` : ''}
        ${ans.length ? ans.map((a) => `<div class="answer">
          <button class="play" data-src="${esc(audioUrl(a.audio_path))}" data-who="${esc(a.name)}" data-q="${esc(q.text)}" aria-label="Play ${esc(a.name)}'s answer">▶</button>
          <span class="who-name">${esc(a.name)}</span><span class="muted">${fmt(a.seconds)}</span>
        </div>`).join('') : '<p class="muted">Nobody answered this one in time.</p>'}
      </article>`;
    }).join('')}
  </section>`;
  document.getElementById('backBtn').onclick = () => setView('shelf');
  app.querySelectorAll('.play').forEach((b) => (b.onclick = () => togglePlay(b)));
}

function togglePlay(btn) {
  const playing = btn.classList.contains('on');
  app.querySelectorAll('.play.on').forEach((p) => { p.classList.remove('on'); p.textContent = '▶'; });
  const deck = document.querySelector('#deckCassette .cassette');
  if (playing) { player.pause(); deck?.classList.remove('spin'); return; }
  player.src = btn.dataset.src;
  player.play().catch(fail);
  btn.classList.add('on');
  btn.textContent = '❚❚';
  deck?.classList.add('spin');
  document.getElementById('nowPlaying').textContent = `${btn.dataset.who}: "${btn.dataset.q}"`;
}
player.onended = () => {
  app.querySelectorAll('.play.on').forEach((p) => { p.classList.remove('on'); p.textContent = '▶'; });
  document.querySelector('#deckCassette .cassette')?.classList.remove('spin');
};

// ---------- photo viewer ----------
app.addEventListener('click', (e) => {
  const b = e.target.closest('.photo-btn');
  if (!b) return;
  const box = document.createElement('div');
  box.className = 'lightbox';
  box.innerHTML = `<img src="${b.dataset.full}" alt="Full photo"><button class="btn" aria-label="Close photo">Close</button>`;
  box.onclick = () => box.remove();
  document.body.appendChild(box);
});

// ---------- shell ----------
function setView(v) {
  if (!me) return renderJoin();
  view = v;
  player.pause();
  tabs.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.view === (v === 'tape' ? 'shelf' : v)));
  const r = v === 'week' ? renderWeek : v === 'shelf' ? renderShelf : renderTape;
  r().catch(fail);
}
tabs.onclick = (e) => { const v = e.target.dataset.view; if (v) setView(v); };

let refreshT = null;
function liveRefresh() {
  if (rec.state !== 'idle') return; // don't wipe an in-progress recording
  clearTimeout(refreshT);
  refreshT = setTimeout(() => { if (view !== 'tape' || player.paused) setView(view); }, 400);
}

function start() {
  if (!me) return renderJoin();
  tabs.hidden = false;
  whoEl.innerHTML = `<span>${esc(me.name)} · ${esc(me.code)}</span> <button id="switchBtn" class="link">switch</button>`;
  document.getElementById('switchBtn').onclick = () => { localStorage.removeItem('ft_me'); me = null; if (channel) sb.removeChannel(channel); renderJoin(); };
  if (channel) sb.removeChannel(channel);
  channel = sb.channel(`family-${me.code}`);
  ['tapes', 'questions', 'answers'].forEach((table) =>
    channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `family_code=eq.${me.code}` }, liveRefresh));
  channel.subscribe();
  setView('week');
}

start();
