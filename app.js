import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  getFirestore, collection, addDoc, setDoc, getDoc, onSnapshot, updateDoc, deleteDoc, doc,
  query, orderBy, serverTimestamp, increment
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const RESET_EMAIL = "chananepharaim05@gmail.com";
const WA_NUMBER = "6285723060572";
const CHAPTER_QUOTA = 4;
const SUBMIT_COOLDOWN_MS = 45000;
const CLOUDINARY_CLOUD = "";
const CLOUDINARY_PRESET = "";

const MUSIC_CATALOG = [
  { id: "none", genre: "Tanpa Musik", title: "Hening", artist: "Aksara", url: "" },
  { id: "piano-rain", genre: "Piano", title: "Embassy Keys", artist: "Studio Bebas Lisensi", url: "https://cdn.pixabay.com/download/audio/2022/05/27/audio_1808fbf07a.mp3?filename=lo-fi-chill-medium-version-120685.mp3" },
  { id: "piano-night", genre: "Piano", title: "Malam di Pelataran", artist: "Arsip Ambient", url: "https://cdn.pixabay.com/download/audio/2022/03/15/audio_c8c8a73467.mp3?filename=ambient-piano-logo-10800.mp3" },
  { id: "acoustic-dusk", genre: "Akustik", title: "Senja Senar", artist: "Katalog CC", url: "https://cdn.pixabay.com/download/audio/2022/10/25/audio_946b0939c8.mp3?filename=acoustic-guitar-background-124186.mp3" },
  { id: "rain-soft", genre: "Hujan & Alam", title: "Rintik di Atap Seng", artist: "Field Record", url: "https://cdn.pixabay.com/download/audio/2022/03/10/audio_55a29975b9.mp3?filename=soft-rain-ambient-111577.mp3" },
  { id: "lofi-study", genre: "Lo-Fi", title: "Kopi Terakhir", artist: "Beat Ruang", url: "https://cdn.pixabay.com/download/audio/2022/08/02/audio_884fe92c21.mp3?filename=lofi-study-112191.mp3" },
  { id: "cine-pad", genre: "Sinematik", title: "Jejak Jauh", artist: "Score Terbuka", url: "https://cdn.pixabay.com/download/audio/2021/11/23/audio_64b2dd1b8e.mp3?filename=cinematic-ambient-11021.mp3" },
  { id: "orch-calm", genre: "Orkestra", title: "Elegi Kecil", artist: "Chamber Open", url: "https://cdn.pixabay.com/download/audio/2022/02/22/audio_d1718ab41b.mp3?filename=emotional-piano-111015.mp3" }
];
const GENRES = [...new Set(MUSIC_CATALOG.map(m => m.genre))];
const getTrack = (id) => MUSIC_CATALOG.find(m => m.id === id) || MUSIC_CATALOG[0];

const firebaseConfig = {
  apiKey: "AIzaSyCX8ttFki3XgyuXDzmZpNde0mIjJQD7Le0",
  authDomain: "arsip-tulisan-aing.firebaseapp.com",
  projectId: "arsip-tulisan-aing",
  storageBucket: "arsip-tulisan-aing.firebasestorage.app",
  messagingSenderId: "586693402740",
  appId: "1:586693402740:web:95bc4199e1f2047cd8b121",
  measurementId: "G-2REBJ7R09T"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

let user = null, authReady = false, posts = [], flatList = [], comments = [], queue = [];
let catFilter = "Semua", authorFilter = "", searchTerm = "", editingId = null, activeSubmissionId = null;
let uploadedMedia = { url: "", type: "" };
let currentPost = null, replyTarget = null, unsubComments = null, unsubQueue = null;
let initialPosts = false, initialComments = false, openMenuId = null;
let collapsedChapters = JSON.parse(localStorage.getItem("aa-collapsed") || "{}");

const getDeviceId = () => {
  let id = localStorage.getItem("aa-device-id");
  if (!id) {
    const cookieMatch = document.cookie.match(/(?:^|;\s*)aa_dev=([^;]+)/);
    id = cookieMatch ? cookieMatch[1] : `DEV-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
    localStorage.setItem("aa-device-id", id);
  }
  document.cookie = `aa_dev=${id}; max-age=31536000; path=/; SameSite=Lax`;
  return id;
};
const DEVICE_ID = getDeviceId();

const isPublicPost = (p) => (p.status || "published") === "published";

const audioEl = new Audio();
audioEl.loop = true; audioEl.volume = 0;
let fadeTimer = null, playingTrackId = null;

const fadeAudioTo = (targetVol, onDone) => {
  clearInterval(fadeTimer);
  fadeTimer = setInterval(() => {
    const diff = targetVol - audioEl.volume;
    if (Math.abs(diff) < 0.05) { audioEl.volume = targetVol; clearInterval(fadeTimer); if (onDone) onDone(); return; }
    audioEl.volume = Math.max(0, Math.min(1, audioEl.volume + Math.sign(diff) * 0.06));
  }, 50);
};
const stopMusic = () => { playingTrackId = null; fadeAudioTo(0, () => { audioEl.pause(); }); };

const toast = (msg) => {
  const el = document.getElementById("toast");
  el.textContent = msg; el.classList.remove("hidden");
  clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.add("hidden"), 2600);
};
const copyText = async (txt, label = "Disalin.") => {
  try { await navigator.clipboard?.writeText(txt); } catch {}
  toast(label);
};
const normIg = (val) => (val || "").trim().replace(/^@+/, "").replace(/[^a-zA-Z0-9._]/g, "");
const getTimeGreeting = (h = new Date().getHours()) => h >= 4 && h < 11 ? "Selamat pagi" : h < 15 ? "Selamat siang" : h < 19 ? "Selamat sore" : "Selamat malam";
const genTicketCode = () => {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let part = ""; for (let i = 0; i < 4; i++) part += chars[Math.floor(Math.random() * chars.length)];
  return `AA-${part}`;
};
const statusLabel = (st) => st === "approved" ? "Disetujui & Terbit" : st === "revision" ? "Perlu Revisi" : st === "rejected" ? "Ditolak" : "Sedang Ditinjau";

const getMyTickets = () => JSON.parse(localStorage.getItem(`aa-tickets-${DEVICE_ID}`) || "[]");
const saveMyTicket = (ticket) => {
  const next = [ticket, ...getMyTickets().filter(t => t.code !== ticket.code)].slice(0, 20);
  localStorage.setItem(`aa-tickets-${DEVICE_ID}`, JSON.stringify(next));
};

const populateMusicSelects = (genreSelect, trackSelect, selectedMusicId = "none") => {
  const track = getTrack(selectedMusicId);
  genreSelect.innerHTML = GENRES.map(g => `<option value="${esc(g)}" ${g === track.genre ? "selected" : ""}>Genre: ${esc(g)}</option>`).join("");
  const fillTracks = (selectedId) => {
    const g = genreSelect.value;
    const list = MUSIC_CATALOG.filter(m => m.genre === g);
    trackSelect.innerHTML = list.map(m => `<option value="${esc(m.id)}" ${m.id === selectedId ? "selected" : ""}>${esc(m.title)} — ${esc(m.artist)}</option>`).join("");
  };
  fillTracks(track.id);
  genreSelect.onchange = () => fillTracks(MUSIC_CATALOG.find(m => m.genre === genreSelect.value)?.id || "none");
};

const editorGenreEl = document.getElementById("post-genre");
const editorMusicEl = document.getElementById("post-music");
populateMusicSelects(editorGenreEl, editorMusicEl, "none");

const moods = ["auto", "morning", "noon", "dusk", "night"];
const moodNames = { morning: "Pagi", noon: "Siang", dusk: "Senja", night: "Malam" };
let moodMode = localStorage.getItem("aa-mood") || "auto";
const applyMood = () => {
  const h = new Date().getHours();
  const autoMood = h >= 5 && h < 10 ? "morning" : h < 15 ? "noon" : h < 18 ? "dusk" : "night";
  const active = moodMode === "auto" ? autoMood : moodMode;
  document.documentElement.setAttribute("data-mood", active);
  document.getElementById("greeting-label").textContent = `${getTimeGreeting(h)} • Aksara-Aing`;
  document.getElementById("mood-label").textContent = `Imprint Karya Tunggal • ${moodNames[active]}`;
};
applyMood(); setInterval(applyMood, 60000);
document.getElementById("btn-mood").onclick = () => { moodMode = moods[(moods.indexOf(moodMode) + 1) % moods.length]; localStorage.setItem("aa-mood", moodMode); applyMood(); };

const setStandaloneView = (pageKey) => {
  closeCommentDrawer(); stopMusic(); currentPost = null;
  history.pushState({ page: pageKey }, "", `?page=${pageKey}`);
  document.getElementById("admin-queue-pane").classList.add("hidden");
  document.getElementById("toc-list").classList.add("hidden");
  document.getElementById("toc-bar").classList.add("hidden");
  document.getElementById("author-strip").classList.add("hidden");
  document.getElementById("book-pane").classList.remove("hidden");
  document.getElementById("reader-actions").classList.add("hidden");
  document.getElementById("reader-menu-wrap").classList.add("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
};

const showPreface = () => {
  setStandaloneView("prakata");
  document.getElementById("book-spread").innerHTML = `
    <div class="editorial-box">
      <div class="eyebrow">Prakata</div>
      <h2 class="book-title" style="text-align:center;">Aksara-Aing</h2>
      <blockquote>“Satu karya per terbitan, tersusun dalam bab berkuota.”</blockquote>
      <p class="book-body">Setiap bab memuat maksimal ${CHAPTER_QUOTA} sub-bab. Kirim naskah tanpa login lengkap dengan musik/genre; redaksi akan meninjau sebelum diterbitkan.</p>
    </div>
  `;
};
document.getElementById("btn-preface").onclick = showPreface;

const showGuidePage = (prefillCode = "") => {
  setStandaloneView("panduan");
  const myTickets = getMyTickets();
  document.getElementById("book-spread").innerHTML = `
    <div class="editorial-box">
      <div class="eyebrow">Pengajuan Tanpa Login</div>
      <h2 class="book-title">Kirim Naskah &amp; Kotak Pengajuan Saya</h2>
      <p class="sub" style="margin-top:0;">Perangkat ini tercatat sebagai <strong>${esc(DEVICE_ID)}</strong>. Salin kode tiket untuk mengecek atau merevisi naskah.</p>

      <input id="s-hp" class="hp-field" type="text" tabindex="-1" autocomplete="off">
      <div class="form-grid">
        <input id="s-name" type="text" placeholder="Nama Penulis / Pena">
        <input id="s-ig" type="text" placeholder="Instagram (mis. @nama_pena)">
      </div>
      <div class="form-grid">
        <select id="s-cat">
          <option value="Puisi">Puisi</option>
          <option value="Cerpen">Cerpen</option>
          <option value="Catatan">Catatan</option>
          <option value="Diskusi">Diskusi</option>
        </select>
        <input id="s-title" type="text" placeholder="Judul karya">
      </div>
      <div class="form-grid">
        <select id="s-genre"></select>
        <select id="s-music"></select>
      </div>
      <textarea id="s-body" style="min-height:180px;" placeholder="Tulis naskah lengkap di sini..."></textarea>

      <div class="preview-box">
        <div class="eyebrow">Pratinjau Format Naskah</div>
        <div id="s-preview-title" style="font-weight:700; margin-top:4px;">Tanpa Judul</div>
        <div id="s-preview-body" class="preview-body">Belum ada isi.</div>
      </div>

      <div style="display:flex; flex-wrap:wrap; gap:10px; align-items:center;">
        <button id="s-submit-btn" type="button" class="accent">Kirim Naskah</button>
        <button id="s-save-rev-btn" type="button" class="primary hidden">Kirim Revisi Tiket</button>
      </div>

      <div id="s-result" class="ticket-card hidden"></div>

      <div class="status-box">
        <div class="eyebrow" style="margin-bottom:6px;">Kotak Pengajuan Saya (Perangkat Ini)</div>
        <div class="track-row">
          <input id="track-code" type="text" placeholder="Masukkan / tempel kode tiket (mis. AA-7K3M)">
          <button id="track-btn" type="button" class="primary">Lihat Tiket</button>
        </div>
        <div id="track-result"></div>
        <div id="my-box-list" class="my-box-list"></div>
      </div>
    </div>
  `;

  const sGenre = document.getElementById("s-genre");
  const sMusic = document.getElementById("s-music");
  populateMusicSelects(sGenre, sMusic, "none");

  const titleEl = document.getElementById("s-title");
  const bodyEl = document.getElementById("s-body");
  const revBtn = document.getElementById("s-save-rev-btn");
  let editingTicketCode = null;

  const syncPreview = () => {
    document.getElementById("s-preview-title").textContent = titleEl.value.trim() || "Tanpa Judul";
    document.getElementById("s-preview-body").textContent = bodyEl.value.trim() || "Belum ada isi.";
  };
  titleEl.oninput = syncPreview; bodyEl.oninput = syncPreview;

  const renderTicketCard = (targetEl, data) => {
    const cls = data.status === "approved" ? "approved" : data.status === "rejected" ? "rejected" : "";
    const tr = getTrack(data.musicId);
    const sameDevice = data.deviceId === DEVICE_ID;
    targetEl.classList.remove("hidden");
    targetEl.innerHTML = `
      <div style="display:flex; justify-content:space-between; gap:8px; align-items:center; flex-wrap:wrap;">
        <strong>Kode: ${esc(data.code)}</strong>
        <span class="status-badge ${cls}">${esc(statusLabel(data.status))}</span>
      </div>
      <div class="sub" style="margin-top:6px;">${esc(data.title || "Tanpa Judul")} • ${esc(data.author || "Anonim")} • ${esc(data.category || "")} • Musik: ${esc(tr.title)}</div>
      ${data.reviewNote ? `<p style="margin:8px 0 0; font-size:0.84rem;"><strong>Catatan Redaksi:</strong> ${esc(data.reviewNote)}</p>` : ""}
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:10px;">
        <button type="button" class="copy-code-btn" data-code="${esc(data.code)}">Salin Kode Tiket</button>
        ${data.status === "revision" && sameDevice ? `<button type="button" class="primary load-rev-btn">Revisi di Form</button>` : ""}
      </div>
    `;
    targetEl.querySelector(".copy-code-btn")?.addEventListener("click", () => copyText(data.code, `Kode ${data.code} disalin.`));
    targetEl.querySelector(".load-rev-btn")?.addEventListener("click", () => {
      editingTicketCode = data.code;
      document.getElementById("s-name").value = data.author || "";
      document.getElementById("s-ig").value = data.instagram || "";
      document.getElementById("s-cat").value = data.category || "Puisi";
      titleEl.value = data.title || ""; bodyEl.value = data.content || "";
      populateMusicSelects(sGenre, sMusic, data.musicId || "none");
      revBtn.classList.remove("hidden"); syncPreview();
      toast(`Mode revisi aktif untuk ${data.code}.`);
    });
  };

  const renderMyBox = async () => {
    const listEl = document.getElementById("my-box-list");
    if (!myTickets.length) { listEl.innerHTML = `<span class="sub">Belum ada pengajuan di perangkat ini.</span>`; return; }
    const rows = await Promise.all(myTickets.map(async (t) => {
      try {
        const snap = await getDoc(doc(db, "submissions", t.code));
        if (!snap.exists()) return { ...t, status: "pending" };
        const d = snap.data();
        return d.deviceId === DEVICE_ID ? d : null;
      } catch { return { ...t, status: "pending" }; }
    }));
    const mine = rows.filter(Boolean);
    if (!mine.length) { listEl.innerHTML = `<span class="sub">Belum ada tiket milik perangkat ini.</span>`; return; }
    listEl.innerHTML = mine.map(d => `
      <div class="my-box-item">
        <div>
          <strong>${esc(d.code)}</strong> • ${esc(d.title || "Tanpa Judul")}
          <div class="sub" style="margin:2px 0 0;">${esc(d.category || "")} • ${d.reviewNote ? `Catatan: ${esc(d.reviewNote)}` : "Menunggu redaksi"}</div>
        </div>
        <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
          <span class="status-badge ${d.status === "approved" ? "approved" : d.status === "rejected" ? "rejected" : ""}">${esc(statusLabel(d.status))}</span>
          <button type="button" class="copy-mine" data-code="${esc(d.code)}">Salin</button>
          <button type="button" class="open-mine" data-code="${esc(d.code)}">Detail</button>
        </div>
      </div>
    `).join("");
    listEl.querySelectorAll(".copy-mine").forEach(b => b.onclick = () => copyText(b.dataset.code, `Kode ${b.dataset.code} disalin.`));
    listEl.querySelectorAll(".open-mine").forEach(b => b.onclick = () => { document.getElementById("track-code").value = b.dataset.code; lookupTicket(b.dataset.code); });
  };

  document.getElementById("s-submit-btn").onclick = async () => {
    if (document.getElementById("s-hp").value.trim()) return;
    const lastSubmit = Number(localStorage.getItem("aa-last-submit") || "0");
    if (Date.now() - lastSubmit < SUBMIT_COOLDOWN_MS) return toast("Tunggu sebentar sebelum mengirim naskah lagi.");
    const author = (document.getElementById("s-name").value || "Anonim").trim();
    const instagram = normIg(document.getElementById("s-ig").value);
    const category = document.getElementById("s-cat").value;
    const title = titleEl.value.trim();
    const content = bodyEl.value.trim();
    const musicId = sMusic.value || "none";
    if (content.length < 10) return toast("Isi naskah minimal 10 karakter.");

    const code = genTicketCode();
    const payload = { code, deviceId: DEVICE_ID, author, instagram, category, title, content, musicId, status: "pending", reviewNote: "", createdAt: serverTimestamp() };
    try {
      await setDoc(doc(db, "submissions", code), payload);
      localStorage.setItem("aa-last-submit", String(Date.now()));
      saveMyTicket({ code, title: title || "Tanpa Judul" });
      renderTicketCard(document.getElementById("s-result"), { ...payload, status: "pending" });
      titleEl.value = ""; bodyEl.value = ""; syncPreview();
      myTickets.unshift({ code, title: title || "Tanpa Judul" });
      renderMyBox();
      toast(`Terkirim. Kode: ${code}`);
    } catch (e) { toast(`Gagal mengirim: ${e.message}`); }
  };

  revBtn.onclick = async () => {
    if (!editingTicketCode) return;
    const author = (document.getElementById("s-name").value || "Anonim").trim();
    const instagram = normIg(document.getElementById("s-ig").value);
    const category = document.getElementById("s-cat").value;
    const title = titleEl.value.trim();
    const content = bodyEl.value.trim();
    const musicId = sMusic.value || "none";
    if (content.length < 10) return toast("Isi naskah minimal 10 karakter.");
    try {
      await updateDoc(doc(db, "submissions", editingTicketCode), { author, instagram, category, title, content, musicId, status: "pending", revisedAt: serverTimestamp() });
      saveMyTicket({ code: editingTicketCode, title: title || "Tanpa Judul" });
      toast(`Revisi ${editingTicketCode} dikirim ulang.`);
      editingTicketCode = null; revBtn.classList.add("hidden");
      renderMyBox();
    } catch (e) { toast(`Gagal revisi: ${e.message}`); }
  };

  const lookupTicket = async (rawCode) => {
    const code = (rawCode || "").trim().toUpperCase();
    const out = document.getElementById("track-result");
    if (!code) return toast("Masukkan kode tiket.");
    try {
      const snap = await getDoc(doc(db, "submissions", code));
      if (!snap.exists()) { out.innerHTML = `<div class="ticket-card"><span class="sub">Kode tiket tidak ditemukan.</span></div>`; return; }
      const wrap = document.createElement("div");
      renderTicketCard(wrap, snap.data());
      out.innerHTML = ""; out.appendChild(wrap);
    } catch (e) { out.innerHTML = `<div class="ticket-card"><span class="sub">Gagal mengecek: ${esc(e.message)}</span></div>`; }
  };

  document.getElementById("track-btn").onclick = () => lookupTicket(document.getElementById("track-code").value);
  renderMyBox();
  if (prefillCode) { document.getElementById("track-code").value = prefillCode; lookupTicket(prefillCode); }
};
document.getElementById("btn-guide").onclick = () => showGuidePage();

const chapterModeEl = document.getElementById("post-chapter-mode");
const chapterInputEl = document.getElementById("post-chapter");
chapterModeEl.onchange = () => { chapterInputEl.classList.toggle("hidden", chapterModeEl.value !== "custom"); };

const getAutoChapter = (publishedPosts) => {
  const counts = new Map();
  for (const p of publishedPosts) { const ch = (p.chapter || "Jilid I").trim(); counts.set(ch, (counts.get(ch) || 0) + 1); }
  let idx = 1;
  while (true) { const label = `Jilid ${toRoman(idx)}`; if ((counts.get(label) || 0) < CHAPTER_QUOTA) return label; idx++; }
};

const getNotifs = () => JSON.parse(localStorage.getItem("aa-notifs") || "[]");
const pushNotif = (item) => { localStorage.setItem("aa-notifs", JSON.stringify([item, ...getNotifs()].slice(0, 30))); renderNotifs(); };
const renderNotifs = () => {
  const list = getNotifs();
  document.getElementById("notif-dot").classList.toggle("hidden", !list.some(n => !n.read));
  const box = document.getElementById("notif-list");
  box.innerHTML = list.length ? list.map(n => `
    <div class="notif-item ${n.read ? "" : "unread"}" data-id="${esc(n.postId)}">
      <strong>${esc(n.title)}</strong>: ${esc(n.preview)}
      <div style="color:var(--muted); font-size:0.7rem;">${timeAgo(n.ts)}</div>
    </div>
  `).join("") : `<div style="color:var(--muted); font-size:0.8rem;">Belum ada pemberitahuan.</div>`;
  box.querySelectorAll(".notif-item").forEach(el => {
    el.onclick = () => { const p = posts.find(x => x.id === el.dataset.id); document.getElementById("notif-panel").classList.add("hidden"); if (p) openBook(p); };
  });
};
document.getElementById("btn-notif").onclick = (e) => { e.stopPropagation(); renderNotifs(); document.getElementById("notif-panel").classList.toggle("hidden"); };
document.getElementById("btn-clear-notif").onclick = () => { localStorage.setItem("aa-notifs", JSON.stringify(getNotifs().map(n => ({ ...n, read: true })))); renderNotifs(); };
document.addEventListener("click", (e) => {
  if (!e.target.closest(".notif-panel") && e.target.id !== "btn-notif") document.getElementById("notif-panel").classList.add("hidden");
  if (!e.target.closest(".menu-wrap")) { openMenuId = null; renderTOC(); syncReaderMenu(); }
});
renderNotifs();

let lastAuthVer = localStorage.getItem("aa-auth-ver");
onSnapshot(doc(db, "meta", "auth"), (snap) => {
  const ver = snap.exists() ? String(snap.data().version || "") : "";
  if (!ver) return;
  if (lastAuthVer && lastAuthVer !== ver && auth.currentUser) signOut(auth);
  lastAuthVer = ver; localStorage.setItem("aa-auth-ver", ver);
});

const loginPanel = document.getElementById("login-panel");
const editorPanel = document.getElementById("editor-panel");
const openLogin = () => { loginPanel.classList.remove("hidden"); loginPanel.scrollIntoView({ behavior: "smooth" }); };

let taps = 0, tapTimer = null;
document.getElementById("brand-title").onclick = () => {
  taps++; const pulse = document.getElementById("tap-pulse"); pulse.classList.add("active"); setTimeout(() => pulse.classList.remove("active"), 180);
  clearTimeout(tapTimer); tapTimer = setTimeout(() => { taps = 0; }, 1100);
  if (taps >= 3 && !user) { taps = 0; openLogin(); }
};

document.getElementById("btn-login-cancel").onclick = () => loginPanel.classList.add("hidden");
document.getElementById("btn-logout").onclick = () => signOut(auth);
document.getElementById("btn-login").onclick = async () => {
  try { await signInWithEmailAndPassword(auth, email.value.trim(), password.value); loginPanel.classList.add("hidden"); document.getElementById("auth-msg").textContent = ""; }
  catch (e) { document.getElementById("auth-msg").textContent = e.message; }
};
const triggerReset = async (outEl) => {
  try { await sendPasswordResetEmail(auth, RESET_EMAIL); await setDoc(doc(db, "meta", "auth"), { version: Date.now() }, { merge: true }); outEl.textContent = `Verifikasi ganti sandi dikirim ke ${RESET_EMAIL}.`; }
  catch (e) { outEl.textContent = e.message; }
};
document.getElementById("btn-reset-pw").onclick = () => triggerReset(document.getElementById("auth-msg"));
document.getElementById("btn-reset-pw-admin").onclick = () => triggerReset(document.getElementById("admin-msg"));

function subscribeQueue() {
  if (unsubQueue) { unsubQueue(); unsubQueue = null; }
  if (!user) { queue = []; return; }
  unsubQueue = onSnapshot(query(collection(db, "submissions"), orderBy("createdAt", "desc")), (snap) => {
    queue = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    const pendingCount = queue.filter(q => q.status === "pending" || q.status === "revision").length;
    document.getElementById("queue-count").textContent = String(pendingCount);
    renderQueue();
  }, () => { document.getElementById("queue-list").innerHTML = `<span class="sub">Gagal memuat antrean.</span>`; });
}

function renderQueue() {
  const pending = queue.filter(q => q.status === "pending" || q.status === "revision");
  const box = document.getElementById("queue-list");
  if (!pending.length) { box.innerHTML = `<span class="sub">Tidak ada naskah menunggu tinjauan.</span>`; return; }
  box.innerHTML = pending.map(item => `
    <div class="queue-item">
      <div>
        <strong>${esc(item.title || "Tanpa Judul")}</strong>
        <span class="status-badge" style="margin-left:6px;">${esc(item.code || item.id)}</span>
        <div class="sub" style="margin:2px 0 0;">${esc(item.author || "Anonim")} • ${esc(item.category || "")} • ${esc(statusLabel(item.status))}</div>
      </div>
      <div class="queue-actions">
        <button type="button" class="primary q-load" data-id="${esc(item.id)}">Muat ke Editor</button>
        <button type="button" class="q-revise" data-id="${esc(item.id)}">Revisi</button>
        <button type="button" class="q-reject" data-id="${esc(item.id)}" style="color:#b91c1c;">Tolak</button>
      </div>
    </div>
  `).join("");

  box.querySelectorAll(".q-load").forEach(btn => {
    btn.onclick = () => {
      const item = queue.find(q => q.id === btn.dataset.id); if (!item) return;
      activeSubmissionId = item.id; editingId = null;
      document.getElementById("editor-heading").textContent = `Tinjau Naskah (${item.code || item.id})`;
      document.getElementById("btn-cancel-edit").classList.remove("hidden");
      document.getElementById("post-author").value = item.author || ""; document.getElementById("post-ig").value = item.instagram || "";
      chapterModeEl.value = "auto"; chapterInputEl.classList.add("hidden");
      document.getElementById("post-cat").value = item.category || "Puisi"; document.getElementById("post-status").value = "published";
      populateMusicSelects(editorGenreEl, editorMusicEl, item.musicId || "none");
      document.getElementById("post-title").value = item.title || ""; document.getElementById("post-body").value = item.content || "";
      editorPanel.scrollIntoView({ behavior: "smooth" }); toast("Naskah dimuat ke editor.");
    };
  });
  box.querySelectorAll(".q-revise").forEach(btn => {
    btn.onclick = async () => {
      const note = prompt("Catatan revisi untuk penulis:") || "Perlu penyesuaian format/isi.";
      try { await updateDoc(doc(db, "submissions", btn.dataset.id), { status: "revision", reviewNote: note }); toast("Status diubah ke Perlu Revisi."); } catch (e) { toast(e.message); }
    };
  });
  box.querySelectorAll(".q-reject").forEach(btn => {
    btn.onclick = async () => {
      if (!confirm("Tolak naskah ini?")) return;
      const note = prompt("Alasan penolakan (opsional):") || "Belum sesuai kurasi terbitan saat ini.";
      try { await updateDoc(doc(db, "submissions", btn.dataset.id), { status: "rejected", reviewNote: note }); toast("Naskah ditolak."); } catch (e) { toast(e.message); }
    };
  });
}

onAuthStateChanged(auth, (u) => {
  user = u; authReady = true;
  editorPanel.classList.toggle("hidden", !u);
  document.getElementById("btn-logout").classList.toggle("hidden", !u);
  document.getElementById("tab-review").classList.toggle("hidden", !u);
  document.getElementById("tab-queue").classList.toggle("hidden", !u);
  if (!u && (catFilter === "Tinjauan" || catFilter === "Antrean")) catFilter = "Semua";
  subscribeQueue(); renderAuthorStrip(); renderTOC(); syncReaderMenu();
  if (initialPosts) syncFromUrl();
});

document.getElementById("file-picker").onchange = async (e) => {
  const file = e.target.files?.[0]; if (!file) return;
  const status = document.getElementById("upload-status"); const preview = document.getElementById("upload-preview");
  status.textContent = "Memproses...";
  try {
    if (CLOUDINARY_CLOUD && CLOUDINARY_PRESET) {
      const fd = new FormData(); fd.append("file", file); fd.append("upload_preset", CLOUDINARY_PRESET);
      const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD}/auto/upload`, { method: "POST", body: fd });
      const data = await res.json(); if (!data.secure_url) throw new Error(data.error?.message || "Gagal");
      uploadedMedia = { url: data.secure_url, type: file.type.startsWith("video/") ? "video" : "image" };
    } else {
      if (file.type.startsWith("video/")) throw new Error("Upload video butuh Cloudinary.");
      uploadedMedia = { url: await compressImage(file, 960, 0.72), type: "image" };
    }
    status.textContent = "Siap.";
    preview.innerHTML = uploadedMedia.type === "video" ? `<video src="${uploadedMedia.url}" controls style="max-width:100%; max-height:200px; border-radius:8px;"></video>` : `<img src="${uploadedMedia.url}" style="max-width:100%; max-height:200px; border-radius:8px;">`;
  } catch (err) { status.textContent = err.message; preview.innerHTML = ""; }
};

function compressImage(file, maxW, q) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => { const img = new Image(); img.onload = () => { const s = Math.min(1, maxW / img.width); const c = document.createElement("canvas"); c.width = img.width * s; c.height = img.height * s; c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); res(c.toDataURL("image/jpeg", q)); }; img.onerror = rej; img.src = r.result; };
    r.onerror = rej; r.readAsDataURL(file);
  });
}

document.getElementById("btn-publish").onclick = async () => {
  const author = (document.getElementById("post-author").value || "Anonim").trim();
  const instagram = normIg(document.getElementById("post-ig").value);
  const status = document.getElementById("post-status").value;
  const publishedOnly = posts.filter(p => isPublicPost(p) && p.id !== editingId);
  const chapter = chapterModeEl.value === "custom" ? (chapterInputEl.value || getAutoChapter(publishedOnly)).trim() : getAutoChapter(publishedOnly);
  const category = document.getElementById("post-cat").value;
  const musicId = editorMusicEl.value || "none";
  const title = document.getElementById("post-title").value.trim();
  const content = document.getElementById("post-body").value.trim();
  const pinned = document.getElementById("post-pinned").checked;
  if (!content) return toast("Isi karya belum diisi.");

  const payload = { author, instagram, status, chapter, category, musicId, title, content, pinned, mediaUrl: uploadedMedia.url || "", mediaType: uploadedMedia.type || "" };
  try {
    if (editingId) await updateDoc(doc(db, "posts", editingId), payload);
    else await addDoc(collection(db, "posts"), { ...payload, views: 0, shares: 0, createdAt: serverTimestamp() });
    if (activeSubmissionId && status === "published") await updateDoc(doc(db, "submissions", activeSubmissionId), { status: "approved", reviewNote: `Diterbitkan di ${chapter}.` });
  } catch (e) { return toast(`Gagal simpan: ${e.message}`); }

  editingId = null; activeSubmissionId = null; uploadedMedia = { url: "", type: "" };
  ["post-author", "post-ig", "post-chapter", "post-title", "post-body", "file-picker"].forEach(id => document.getElementById(id).value = "");
  chapterModeEl.value = "auto"; chapterInputEl.classList.add("hidden");
  document.getElementById("post-status").value = "published"; document.getElementById("post-pinned").checked = false;
  document.getElementById("upload-preview").innerHTML = ""; document.getElementById("btn-cancel-edit").classList.add("hidden");
  document.getElementById("editor-heading").textContent = "Kurasi & Terbitkan Karya";
  populateMusicSelects(editorGenreEl, editorMusicEl, "none");
  toast(status === "review" ? "Disimpan ke Tinjauan." : `Terbit di ${chapter}.`);
};

document.querySelectorAll(".tab").forEach(t => t.onclick = () => {
  document.querySelectorAll(".tab").forEach(x => x.classList.remove("active"));
  t.classList.add("active"); catFilter = t.dataset.cat; renderTOC();
});
document.getElementById("search-input").oninput = (e) => { searchTerm = e.target.value.toLowerCase().trim(); renderTOC(); };

function renderAuthorStrip() {
  const strip = document.getElementById("author-strip");
  if (currentPost) return;
  const pool = posts.filter(p => user || isPublicPost(p));
  const counts = new Map();
  for (const p of pool) { const name = (p.author || "Anonim").trim(); counts.set(name, (counts.get(name) || 0) + 1); }
  const names = [...counts.keys()];
  if (!names.length) { strip.classList.add("hidden"); return; }

  strip.classList.remove("hidden");
  strip.innerHTML = `
    <span class="eyebrow" style="margin-right:4px;">Penulis:</span>
    <button class="author-chip ${!authorFilter ? "active" : ""}" data-author="">Semua</button>
    ${names.map(n => `<button class="author-chip ${authorFilter === n ? "active" : ""}" data-author="${esc(n)}">Karya: ${esc(n)} (${counts.get(n)})</button>`).join("")}
  `;
  strip.querySelectorAll(".author-chip").forEach(btn => { btn.onclick = () => { authorFilter = btn.dataset.author; renderAuthorStrip(); renderTOC(); }; });
}

const getBM = () => JSON.parse(localStorage.getItem("aa-bm") || "[]");
const lastId = localStorage.getItem("aa-last-post");

onSnapshot(query(collection(db, "posts"), orderBy("createdAt", "desc")), (snap) => {
  if (initialPosts) {
    snap.docChanges().forEach(ch => {
      if (ch.type === "added") {
        const p = { id: ch.doc.id, ...ch.doc.data() };
        if (isPublicPost(p)) pushNotif({ postId: p.id, title: `Terbit: ${p.title || p.category}`, preview: `${p.author || "Anonim"} • ${(p.content || "").slice(0, 50)}`, ts: Date.now(), read: false });
      }
    });
  }
  posts = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  document.getElementById("chapter-suggestions").innerHTML = [...new Set(posts.map(p => p.chapter).filter(Boolean))].map(c => `<option value="${esc(c)}">`).join("");
  renderAuthorStrip(); renderTOC();
  if (!initialPosts) { initialPosts = true; if (authReady) syncFromUrl(); }
}, () => {
  document.getElementById("toc-list").innerHTML = `<div class="editorial-box"><blockquote>Gagal memuat daftar isi. Periksa Firestore Rules.</blockquote></div>`;
});

function syncFromUrl() {
  const params = new URLSearchParams(location.search);
  const page = params.get("page");
  if (page === "panduan") { showGuidePage(params.get("ticket") || ""); return; }
  if (page === "prakata") { showPreface(); return; }
  const qId = params.get("id");
  if (!qId) return;
  const found = posts.find(p => p.id === qId && (user || isPublicPost(p)));
  if (found) openBook(found);
  else { toast("Karya tidak tersedia atau butuh akses redaksi."); backToTOC(true); }
}
window.addEventListener("popstate", () => {
  if (!posts.length) return;
  const qId = new URLSearchParams(location.search).get("id");
  const page = new URLSearchParams(location.search).get("page");
  if (!qId && !page) { backToTOC(false); return; }
  syncFromUrl();
});

function buildChapters(items) {
  const map = new Map();
  const sorted = [...items].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
  for (const p of sorted) { const ch = (p.chapter || "Jilid I").trim(); if (!map.has(ch)) map.set(ch, []); map.get(ch).push(p); }
  return [...map.entries()].map(([name, subs], idx) => ({ name, roman: toRoman(idx + 1), subs: subs.map((s, sIdx) => ({ ...s, code: `${idx + 1}.${sIdx + 1}` })) }));
}

function renderTOC() {
  const queuePane = document.getElementById("admin-queue-pane");
  const list = document.getElementById("toc-list");

  if (catFilter === "Antrean" && user) {
    queuePane.classList.remove("hidden");
    list.classList.add("hidden");
    renderQueue();
    return;
  }
  queuePane.classList.add("hidden");
  list.classList.remove("hidden");

  const bm = getBM();
  const visible = posts.filter(p => {
    const st = p.status || "published";
    if (catFilter === "Tinjauan") return !!user && st === "review";
    if (!user && st !== "published") return false;
    if (authorFilter && (p.author || "Anonim").trim() !== authorFilter) return false;
    const okCat = catFilter === "Semua" ? true : catFilter === "Penanda" ? bm.includes(p.id) : p.category === catFilter;
    const okSearch = !searchTerm || (p.title || "").toLowerCase().includes(searchTerm) || (p.author || "").toLowerCase().includes(searchTerm) || (p.instagram || "").toLowerCase().includes(searchTerm) || (p.chapter || "").toLowerCase().includes(searchTerm) || (p.content || "").toLowerCase().includes(searchTerm);
    return okCat && okSearch;
  });

  const chapters = buildChapters(visible);
  flatList = chapters.flatMap(c => c.subs);

  const contBtn = document.getElementById("btn-continue");
  const lastPost = posts.find(p => p.id === lastId && (user || isPublicPost(p)));
  contBtn.classList.toggle("hidden", !lastPost);
  contBtn.onclick = () => lastPost && openBook(lastPost);

  if (!chapters.length) { list.innerHTML = `<div class="editorial-box"><blockquote>Belum ada karya pada bagian ini.</blockquote></div>`; return; }

  list.innerHTML = chapters.map(ch => {
    const isCollapsed = !!collapsedChapters[ch.name];
    const overQuota = ch.subs.length > CHAPTER_QUOTA;
    return `
      <div class="chapter-box">
        <div class="chapter-head" data-ch="${esc(ch.name)}">
          <div><div class="eyebrow">Bab ${ch.roman}</div><div class="chapter-title">${esc(ch.name)}</div></div>
          <div class="chapter-count">${ch.subs.length}/${CHAPTER_QUOTA} sub-bab ${overQuota ? "• Penuh+" : ""} ${isCollapsed ? "▸" : "▾"}</div>
        </div>
        <div class="${isCollapsed ? "hidden" : ""}">
          ${ch.subs.map(s => {
            const ig = normIg(s.instagram); const isReview = (s.status || "published") === "review"; const tr = getTrack(s.musicId);
            return `
              <div class="sub-row" data-id="${s.id}">
                <div class="sub-no">${s.code}</div>
                <div>
                  <div class="sub-title">${esc(s.title || "Tanpa Judul")} ${s.pinned ? `<span class="pill">Pin</span>` : ""} ${isReview ? `<span class="pill review">Tinjauan</span>` : ""}</div>
                  <div class="sub-meta">
                    <span>${esc(s.author || "Anonim")}</span>
                    ${ig ? `<a class="ig-link" href="https://instagram.com/${esc(ig)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">@${esc(ig)}</a>` : ""}
                    <span>• ${esc(s.category || "Tulisan")}</span>
                    ${tr.url ? `<span>♪ ${esc(tr.title)}</span>` : ""}
                    <span>👁 ${s.views || 0}</span><span>↗ ${s.shares || 0}</span>
                  </div>
                </div>
                <div style="display:flex; align-items:center; gap:6px;">
                  ${s.mediaUrl && s.mediaType === "image" ? `<img class="toc-thumb" src="${esc(s.mediaUrl)}" alt="">` : ""}
                  ${user ? `<div class="menu-wrap"><button class="ghost btn-dots" data-id="${s.id}">•••</button><div class="menu-pop ${openMenuId === s.id ? "" : "hidden"}"><button class="act-status" data-id="${s.id}">${isReview ? "Terbitkan" : "Tarik ke Tinjauan"}</button><button class="act-edit" data-id="${s.id}">Edit</button><button class="act-pin" data-id="${s.id}">${s.pinned ? "Lepas Pin" : "Sematkan"}</button><button class="act-del" data-id="${s.id}" style="color:#b91c1c;">Hapus</button></div></div>` : ""}
                </div>
              </div>
            `;
          }).join("")}
        </div>
      </div>
    `;
  }).join("");

  list.querySelectorAll(".chapter-head").forEach(h => { h.onclick = () => { const k = h.dataset.ch; collapsedChapters[k] = !collapsedChapters[k]; localStorage.setItem("aa-collapsed", JSON.stringify(collapsedChapters)); renderTOC(); }; });
  list.querySelectorAll(".sub-row").forEach(row => { row.onclick = (e) => { if (e.target.closest(".menu-wrap")) return; const p = posts.find(x => x.id === row.dataset.id); if (p) openBook(p); }; });
  list.querySelectorAll(".btn-dots").forEach(b => b.onclick = (e) => { e.stopPropagation(); openMenuId = openMenuId === b.dataset.id ? null : b.dataset.id; renderTOC(); });
  list.querySelectorAll(".act-status").forEach(b => b.onclick = async () => { const p = posts.find(x => x.id === b.dataset.id); const next = (p.status || "published") === "review" ? "published" : "review"; try { await updateDoc(doc(db, "posts", p.id), { status: next }); toast(next === "published" ? "Diterbitkan." : "Dipindah ke tinjauan."); } catch (e) { toast(e.message); } });
  list.querySelectorAll(".act-edit").forEach(b => b.onclick = () => startEdit(posts.find(x => x.id === b.dataset.id)));
  list.querySelectorAll(".act-pin").forEach(b => b.onclick = async () => { const p = posts.find(x => x.id === b.dataset.id); try { await updateDoc(doc(db, "posts", p.id), { pinned: !p.pinned }); } catch (e) { toast(e.message); } });
  list.querySelectorAll(".act-del").forEach(b => b.onclick = async () => { if (!confirm("Hapus karya ini?")) return; try { await deleteDoc(doc(db, "posts", b.dataset.id)); toast("Dihapus."); } catch (e) { toast(e.message); } });
}

function startEdit(p) {
  if (!p) return;
  editingId = p.id; activeSubmissionId = null; uploadedMedia = { url: p.mediaUrl || "", type: p.mediaType || "" };
  document.getElementById("editor-heading").textContent = "Edit Karya"; document.getElementById("btn-cancel-edit").classList.remove("hidden");
  document.getElementById("post-author").value = p.author || ""; document.getElementById("post-ig").value = p.instagram || "";
  chapterModeEl.value = "custom"; chapterInputEl.classList.remove("hidden"); chapterInputEl.value = p.chapter || "";
  document.getElementById("post-cat").value = p.category || "Puisi"; document.getElementById("post-status").value = p.status || "published";
  populateMusicSelects(editorGenreEl, editorMusicEl, p.musicId || "none");
  document.getElementById("post-title").value = p.title || ""; document.getElementById("post-body").value = p.content || "";
  document.getElementById("post-pinned").checked = !!p.pinned; editorPanel.classList.remove("hidden"); editorPanel.scrollIntoView({ behavior: "smooth" });
}
document.getElementById("btn-cancel-edit").onclick = () => { editingId = null; activeSubmissionId = null; document.getElementById("btn-cancel-edit").classList.add("hidden"); document.getElementById("editor-heading").textContent = "Kurasi & Terbitkan Karya"; };

function syncReaderMenu() {
  const wrap = document.getElementById("reader-menu-wrap");
  if (!user || !currentPost) { wrap.classList.add("hidden"); return; }
  const isReview = (currentPost.status || "published") === "review";
  wrap.classList.remove("hidden");
  wrap.innerHTML = `<button class="ghost" id="r-dots">•••</button><div class="menu-pop ${openMenuId === "reader" ? "" : "hidden"}"><button id="r-status">${isReview ? "Terbitkan" : "Tarik ke Tinjauan"}</button><button id="r-edit">Edit</button><button id="r-pin">${currentPost.pinned ? "Lepas Pin" : "Sematkan"}</button><button id="r-del" style="color:#b91c1c;">Hapus</button></div>`;
  document.getElementById("r-dots").onclick = (e) => { e.stopPropagation(); openMenuId = openMenuId === "reader" ? null : "reader"; syncReaderMenu(); };
  document.getElementById("r-status").onclick = async () => { try { await updateDoc(doc(db, "posts", currentPost.id), { status: isReview ? "published" : "review" }); } catch (e) { toast(e.message); } };
  document.getElementById("r-edit").onclick = () => startEdit(currentPost);
  document.getElementById("r-pin").onclick = async () => { try { await updateDoc(doc(db, "posts", currentPost.id), { pinned: !currentPost.pinned }); } catch (e) { toast(e.message); } };
  document.getElementById("r-del").onclick = async () => { if (!confirm("Hapus karya ini?")) return; try { await deleteDoc(doc(db, "posts", currentPost.id)); backToTOC(); } catch (e) { toast(e.message); } };
}

const drawerEl = document.getElementById("comment-drawer");
const openCommentDrawer = () => { if (!currentPost) return; document.getElementById("drawer-post-title").textContent = currentPost.title || "Tanpa Judul"; drawerEl.classList.remove("hidden"); drawerEl.setAttribute("aria-hidden", "false"); document.body.classList.add("drawer-open"); };
const closeCommentDrawer = () => { drawerEl.classList.add("hidden"); drawerEl.setAttribute("aria-hidden", "true"); document.body.classList.remove("drawer-open"); replyTarget = null; document.getElementById("reply-bar").classList.add("hidden"); };
document.getElementById("btn-open-comments").onclick = openCommentDrawer; document.getElementById("btn-close-drawer").onclick = closeCommentDrawer;
drawerEl.onclick = (e) => { if (e.target === drawerEl) closeCommentDrawer(); };
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !drawerEl.classList.contains("hidden")) closeCommentDrawer(); });
document.getElementById("cancel-reply").onclick = () => { replyTarget = null; document.getElementById("reply-bar").classList.add("hidden"); };

document.getElementById("c-send").onclick = async () => {
  if (!currentPost) return;
  const name = document.getElementById("c-name").value.trim(); const text = document.getElementById("c-text").value.trim();
  if (!name || !text) return toast("Isi nama dan komentar.");
  try { await addDoc(collection(db, "posts", currentPost.id, "comments"), { name, text, parentId: replyTarget?.id || null, replyTo: replyTarget?.name || "", isAuthor: !!user, createdAt: serverTimestamp() }); document.getElementById("c-text").value = ""; replyTarget = null; document.getElementById("reply-bar").classList.add("hidden"); } catch (e) { toast(e.message); }
};

async function openBook(post) {
  closeCommentDrawer(); stopMusic(); currentPost = post; replyTarget = null; initialComments = false;
  localStorage.setItem("aa-last-post", post.id); history.pushState({ id: post.id }, "", `?id=${post.id}`);

  document.getElementById("admin-queue-pane").classList.add("hidden");
  document.getElementById("toc-list").classList.add("hidden"); document.getElementById("toc-bar").classList.add("hidden"); document.getElementById("author-strip").classList.add("hidden");
  document.getElementById("book-pane").classList.remove("hidden"); document.getElementById("reader-actions").classList.remove("hidden");
  syncReaderMenu(); window.scrollTo({ top: 0, behavior: "smooth" });

  const seenKey = "aa-seen-" + post.id;
  if (!sessionStorage.getItem(seenKey)) { sessionStorage.setItem(seenKey, "1"); try { await updateDoc(doc(db, "posts", post.id), { views: increment(1) }); } catch {} }

  const bmBtn = document.getElementById("btn-bookmark");
  const syncBM = () => { const saved = getBM().includes(post.id); bmBtn.textContent = saved ? "★ Ditandai" : "Tandai"; bmBtn.classList.toggle("primary", saved); };
  syncBM(); bmBtn.onclick = () => { const list = getBM(); const next = list.includes(post.id) ? list.filter(x => x !== post.id) : [...list, post.id]; localStorage.setItem("aa-bm", JSON.stringify(next)); syncBM(); };

  const idx = flatList.findIndex(x => x.id === post.id);
  const prev = idx > 0 ? flatList[idx - 1] : null; const next = idx >= 0 && idx < flatList.length - 1 ? flatList[idx + 1] : null;
  const authorName = (post.author || "Anonim").trim(); const ig = normIg(post.instagram); const track = getTrack(post.musicId);
  const mediaHtml = post.mediaUrl ? `<div class="media-frame">${post.mediaType === "video" ? `<video src="${esc(post.mediaUrl)}" controls></video>` : `<img src="${esc(post.mediaUrl)}" crossorigin="anonymous" alt="">`}</div>` : "";

  document.getElementById("book-spread").innerHTML = `
    <div class="eyebrow">${esc(post.chapter || "Bab")} • ${esc(post.category || "Tulisan")}</div>
    <h1 class="book-title">${esc(post.title || "Tanpa Judul")}</h1>
    <div class="byline">
      <span>Oleh <button type="button" class="author-link-btn" id="open-author-works">${esc(authorName)}</button></span>
      ${ig ? `<a class="ig-link" href="https://instagram.com/${esc(ig)}" target="_blank" rel="noopener">@${esc(ig)}</a>` : ""}
      <span>• ${timeAgo(post.createdAt)} • 👁 ${post.views || 0} • ↗ <span id="s-count">${post.shares || 0}</span></span>
    </div>
    ${track.url ? `<div class="music-bar"><div class="music-meta"><span class="music-title">♪ ${esc(track.title)}</span><span class="music-sub">${esc(track.genre)} • ${esc(track.artist)}</span></div><button type="button" class="primary" id="btn-play-music">Putar Musik</button></div>` : ""}
    ${mediaHtml}
    <div class="book-body">${esc(post.content)}</div>
    <div class="pager"><button id="prev-chap" ${prev ? "" : "disabled"}>← Sebelumnya</button><button id="next-chap" ${next ? "" : "disabled"}>Berikutnya →</button></div>
  `;

  const playBtn = document.getElementById("btn-play-music");
  if (playBtn && track.url) {
    playBtn.onclick = async () => {
      if (playingTrackId === track.id && !audioEl.paused) { stopMusic(); playBtn.textContent = "Putar Musik"; return; }
      try { clearInterval(fadeTimer); audioEl.src = track.url; audioEl.volume = 0; await audioEl.play(); playingTrackId = track.id; fadeAudioTo(0.45); playBtn.textContent = "Jeda Musik"; }
      catch { toast("Audio gagal diputar di perangkat ini."); }
    };
  }

  document.getElementById("open-author-works").onclick = () => { authorFilter = authorName; backToTOC(true); renderAuthorStrip(); renderTOC(); };
  if (prev) document.getElementById("prev-chap").onclick = () => openBook(prev);
  if (next) document.getElementById("next-chap").onclick = () => openBook(next);
  document.getElementById("btn-share").onclick = () => openShare(post);

  document.getElementById("toolbar-c-count").textContent = "0";
  if (unsubComments) unsubComments();
  unsubComments = onSnapshot(query(collection(db, "posts", post.id, "comments"), orderBy("createdAt", "asc")), (snap) => {
    if (initialComments) snap.docChanges().forEach(ch => { if (ch.type === "added") { const c = ch.doc.data(); pushNotif({ postId: post.id, title: c.replyTo ? `${c.name} balas @${c.replyTo}` : `Komentar ${c.name}`, preview: (c.text || "").slice(0, 60), ts: Date.now(), read: false }); } });
    initialComments = true; comments = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    document.getElementById("toolbar-c-count").textContent = String(comments.length); renderComments();
  });
}

function renderComments() {
  const tree = document.getElementById("c-tree"); if (!tree || !currentPost) return;
  const map = {}; comments.forEach(c => (map[c.parentId || "root"] ||= []).push(c));
  const draw = (c) => `<div class="comment"><div style="font-size:0.8rem;"><strong>${esc(c.name)}</strong>${c.isAuthor ? `<span class="pill">Redaksi</span>` : ""} <span style="color:var(--muted);">${timeAgo(c.createdAt)}</span></div><p style="margin:6px 0; white-space:pre-wrap; font-size:0.88rem;">${c.replyTo ? `<span class="mention">@${esc(c.replyTo)}</span> ` : ""}${esc(c.text)}</p><button class="ghost r-btn" data-id="${c.id}" data-name="${esc(c.name)}">Balas</button>${user ? `<button class="ghost d-btn" data-id="${c.id}" style="color:#b91c1c;">Hapus</button>` : ""}${(map[c.id] || []).length ? `<div class="replies">${map[c.id].map(draw).join("")}</div>` : ""}</div>`;
  tree.innerHTML = (map.root || []).length ? map.root.map(draw).join("") : `<p style="color:var(--muted); font-size:0.86rem;">Belum ada komentar.</p>`;
  tree.querySelectorAll(".r-btn").forEach(b => b.onclick = () => { replyTarget = { id: b.dataset.id, name: b.dataset.name }; document.getElementById("reply-txt").textContent = `Membalas @${replyTarget.name}`; document.getElementById("reply-bar").classList.remove("hidden"); });
  tree.querySelectorAll(".d-btn").forEach(b => b.onclick = async () => { try { await deleteDoc(doc(db, "posts", currentPost.id, "comments", b.dataset.id)); } catch (e) { toast(e.message); } });
}

const shareModal = document.getElementById("share-modal");
document.getElementById("btn-close-share").onclick = () => shareModal.classList.add("hidden");
const promoText = (post) => `Baca karya ${post.author || "penulis"} di Aksara-Aing:\n${location.origin}${location.pathname}?id=${post.id}`;

async function openShare(post) {
  shareModal.classList.remove("hidden");
  const recordShare = async () => { try { await updateDoc(doc(db, "posts", post.id), { shares: increment(1) }); } catch {} };
  document.getElementById("share-card").onclick = async () => {
    await recordShare();
    try { const blob = await buildShareCard(post); const file = new File([blob], "aksara-aing.png", { type: "image/png" }); if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], text: promoText(post) }); else { dlBlob(blob, "aksara-aing.png"); toast("Kartu tersimpan."); } }
    catch { copyText(promoText(post), "Gambar diblokir CORS; tautan disalin."); }
  };
  document.getElementById("share-dl").onclick = async () => { await recordShare(); try { dlBlob(await buildShareCard(post), "aksara-aing.png"); toast("Kartu diunduh."); } catch { toast("Gagal membuat gambar kartu (CORS)."); } };
  document.getElementById("share-link").onclick = async () => { await recordShare(); copyText(promoText(post), "Tautan disalin."); shareModal.classList.add("hidden"); };
}

function dlBlob(blob, name) { const u = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); }

async function buildShareCard(post) {
  const W = 1080, pad = 96, maxW = W - pad * 2;
  const tmp = document.createElement("canvas").getContext("2d"); tmp.font = "italic 44px Georgia, serif";
  const bodyLines = measureLines(tmp, post.content || "", maxW);
  let img = null;
  if (post.mediaUrl && post.mediaType === "image") img = await new Promise((res) => { const im = new Image(); im.crossOrigin = "anonymous"; im.onload = () => res(im); im.onerror = () => res(null); im.src = post.mediaUrl; });
  const imgH = img ? Math.min(540, (img.height / img.width) * maxW) : 0;
  const H = Math.max(1240, 360 + (img ? imgH + 56 : 0) + bodyLines.length * 66 + 250);
  const c = document.createElement("canvas"); c.width = W; c.height = H; const ctx = c.getContext("2d");
  const dark = document.documentElement.getAttribute("data-mood") === "night";
  ctx.fillStyle = dark ? "#181412" : "#f6f0e5"; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = dark ? "#4a3d33" : "#d6c8b4"; ctx.lineWidth = 4; ctx.strokeRect(48, 48, W - 96, H - 96);
  ctx.fillStyle = dark ? "#e08a67" : "#a64b2a"; ctx.font = "bold 30px 'Plus Jakarta Sans', sans-serif"; ctx.fillText(`${(post.chapter || "Bab")} • ${(post.category || "")}`.toUpperCase(), pad, 150);
  ctx.fillStyle = dark ? "#f1e9dc" : "#231d18"; ctx.font = "bold 66px Georgia, serif"; let y = drawLines(ctx, measureLines(ctx, post.title || "Tanpa Judul", maxW), pad, 232, 82);
  if (img) { try { y += 22; ctx.drawImage(img, pad, y, maxW, imgH); y += imgH + 46; } catch { y += 26; } } else { y += 26; }
  ctx.fillStyle = dark ? "#e4dcd0" : "#352d26"; ctx.font = "italic 44px Georgia, serif"; drawLines(ctx, bodyLines, pad, y + 20, 66);
  const authorName = (post.author || "Anonim").trim(); const ig = normIg(post.instagram); const authorLine = ig ? `${authorName}  •  @${ig}` : authorName; const footY = H - 140;
  ctx.strokeStyle = dark ? "#3b322b" : "#ded2c0"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(pad, footY - 38); ctx.lineTo(W - pad, footY - 38); ctx.stroke();
  ctx.fillStyle = dark ? "#f1e9dc" : "#231d18"; ctx.font = "bold 38px Georgia, serif"; ctx.fillText(authorLine, pad, footY);
  ctx.fillStyle = dark ? "#a6998b" : "#6f6257"; ctx.font = "27px 'Plus Jakarta Sans', sans-serif"; ctx.fillText("Baca lainnya di Aksara-Aing", pad, footY + 46);
  return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error("Canvas tainted")), "image/png"));
}

function measureLines(ctx, text, maxW) {
  const out = [];
  for (const para of (text || "").split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { out.push(""); continue; }
    let line = words[0];
    for (let i = 1; i < words.length; i++) { const test = line + " " + words[i]; if (ctx.measureText(test).width <= maxW) line = test; else { out.push(line); line = words[i]; } }
    out.push(line);
  }
  return out;
}
function drawLines(ctx, lines, x, y, lh) { for (const l of lines) { ctx.fillText(l, x, y); y += lh; } return y; }
function toRoman(n) { const map = [[10,"X"],[9,"IX"],[5,"V"],[4,"IV"],[1,"I"]]; let out = ""; for (const [v, s] of map) while (n >= v) { out += s; n -= v; } return out || "I"; }

function backToTOC(updateUrl = true) {
  closeCommentDrawer(); stopMusic(); if (unsubComments) { unsubComments(); unsubComments = null; } currentPost = null;
  if (updateUrl) history.pushState({}, "", location.pathname);
  document.getElementById("book-pane").classList.add("hidden"); document.getElementById("toc-list").classList.remove("hidden"); document.getElementById("toc-bar").classList.remove("hidden");
  syncReaderMenu(); renderAuthorStrip(); renderTOC();
}
document.getElementById("btn-back").onclick = () => backToTOC(true);

function timeAgo(ts) {
  const ms = ts?.toMillis ? ts.toMillis() : (typeof ts === "number" ? ts : Date.now());
  const s = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (s < 45) return "baru saja"; const m = Math.floor(s / 60); if (m < 60) return `${m} mnt lalu`;
  const j = Math.floor(m / 60); if (j < 24) return `${j} jam lalu`; const h = Math.floor(j / 24); if (h < 7) return `${h} hr lalu`;
  return new Date(ms).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
}
function esc(s) { return (s || "").replace(/[&<>"']/g, m => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[m])); }
