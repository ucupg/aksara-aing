import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  getFirestore, collection, addDoc, setDoc, getDoc, onSnapshot, updateDoc, deleteDoc, doc,
  query, orderBy, serverTimestamp, increment
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const RESET_EMAIL = "chananepharaim05@gmail.com";
const CHAPTER_QUOTA = 4;
const SUBMIT_COOLDOWN_MS = 45000;
const MAX_PAPER_DATA_URL_LEN = 460000;

const PAPER_CHOICES = [
  { id: "default", label: "Kertas Folio" },
  { id: "linen", label: "Linen" },
  { id: "mist", label: "Kabut" },
  { id: "dark", label: "Gelap" }
];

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

let user = null, authReady = false, posts = [], flatList = [], comments = [], queue = [], discussions = [];
let catFilter = "Semua", authorFilter = "", searchTerm = "", editingId = null, activeSubmissionId = null;
let currentPost = null, replyTarget = null, unsubComments = null, unsubQueue = null, unsubDisc = null;
let unsubReplies = new Map(), repliesByDisc = new Map();
let initialPosts = false, initialQueue = false, openMenu = null;
let viewMode = "cover"; // "cover" | "toc" | "reader" | "author" | "submit" | "discussion" | "queue"
let editorCollapsed = false;
let siteTheme = localStorage.getItem("aa-theme") || "light";
let collapsedChapters = JSON.parse(localStorage.getItem("aa-collapsed") || "{}");
let draftPaper = { style: "default", image: "" };

const getDeviceId = () => {
  let id = localStorage.getItem("aa-device-id");
  if (!id) {
    const m = document.cookie.match(/(?:^|;\s*)aa_dev=([^;]+)/);
    id = m ? m[1] : `DEV-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
    localStorage.setItem("aa-device-id", id);
  }
  document.cookie = `aa_dev=${id}; max-age=31536000; path=/; SameSite=Lax`;
  return id;
};
const DEVICE_ID = getDeviceId();
const isPublicPost = (p) => (p.status || "published") === "published";

const toast = (msg) => {
  const el = document.getElementById("toast");
  el.textContent = msg; el.classList.remove("hidden");
  clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.add("hidden"), 2400);
};
const copyText = async (txt, label = "Tautan disalin.") => { try { await navigator.clipboard?.writeText(txt); } catch {} toast(label); };
const normIg = (val) => (val || "").trim().replace(/^@+/, "").replace(/[^a-zA-Z0-9._]/g, "");
const getTimeGreeting = (h = new Date().getHours()) => h < 11 ? "Selamat pagi" : h < 15 ? "Selamat siang" : h < 19 ? "Selamat sore" : "Selamat malam";
const genTicketCode = () => {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = ""; for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return `AA-${out}`;
};
const statusLabel = (st) => st === "approved" ? "Terbit" : st === "revision" ? "Revisi" : st === "rejected" ? "Ditolak" : "Menunggu";
const getMyTickets = () => JSON.parse(localStorage.getItem(`aa-tickets-${DEVICE_ID}`) || "[]");
const saveMyTicket = (t) => {
  const key = `aa-tickets-${DEVICE_ID}`;
  const list = [t, ...getMyTickets().filter(x => x.code !== t.code)].slice(0, 20);
  localStorage.setItem(key, JSON.stringify(list));
  syncTicketStrip(); checkAccTickets();
};
function syncTicketStrip() {
  const strip = document.getElementById("ticket-strip");
  const tickets = getMyTickets();
  strip.classList.toggle("hidden", !tickets.length);
  const input = document.getElementById("mini-ticket-input");
  if (tickets.length && !input.value) input.value = tickets[0].code;
}
syncTicketStrip();

// Notifikasi HANYA untuk ACC naskah (bukan berkala tiap menit)
let accNotices = [];
async function checkAccTickets() {
  const tickets = getMyTickets();
  if (!tickets.length) { accNotices = []; renderAccNotices(); return; }
  const found = [];
  for (const t of tickets.slice(0, 8)) {
    try {
      const snap = await getDoc(doc(db, "submissions", t.code));
      if (snap.exists() && snap.data().status === "approved") {
        found.push({ code: t.code, title: snap.data().title || "Naskah kamu", note: snap.data().reviewNote || "Sudah di-ACC." });
      }
    } catch {}
  }
  accNotices = found;
  renderAccNotices();
}
function renderAccNotices() {
  const dot = document.getElementById("notif-dot");
  const list = document.getElementById("notif-list");
  if (user) {
    const pending = queue.filter(q => q.status === "pending").length + discussions.filter(d => d.status === "pending").length;
    dot.classList.toggle("hidden", pending === 0);
    list.innerHTML = pending ? `<div class="notif-item unread"><strong>${pending}</strong> item menunggu tinjauan redaksi.</div>` : `<div class="muted-note">Tidak ada antrean baru.</div>`;
    return;
  }
  dot.classList.toggle("hidden", accNotices.length === 0);
  list.innerHTML = accNotices.length
    ? accNotices.map(n => `<div class="notif-item unread"><strong>${esc(n.code)} ACC</strong> — ${esc(n.title)}<div class="muted-note">${esc(n.note)}</div></div>`).join("")
    : `<div class="muted-note">Belum ada naskah yang di-ACC.</div>`;
}
checkAccTickets();
document.getElementById("btn-notif").onclick = (e) => { e.stopPropagation(); checkAccTickets(); document.getElementById("notif-panel").classList.toggle("hidden"); };
document.getElementById("btn-clear-notif").onclick = () => document.getElementById("notif-panel").classList.add("hidden");

// Tema situs
function applySiteTheme() { document.documentElement.setAttribute("data-theme", siteTheme); }
applySiteTheme();
document.getElementById("btn-mood").onclick = () => {
  siteTheme = siteTheme === "night" ? "light" : "night";
  localStorage.setItem("aa-theme", siteTheme);
  applySiteTheme();
  toast(siteTheme === "night" ? "Tema: Malam" : "Tema: Terang");
};

// Kertas naskah per karya
function applySheetPaper(el, paperStyle = "default", paperImage = "") {
  const valid = PAPER_CHOICES.some(p => p.id === paperStyle) ? paperStyle : "default";
  el.setAttribute("data-sheet-paper", valid);
  if (paperImage && (paperImage.startsWith("data:image/") || paperImage.startsWith("https://"))) {
    el.style.setProperty("--sheet-img", `url("${paperImage}")`);
  } else {
    el.style.setProperty("--sheet-img", "none");
  }
}

async function compressGalleryImage(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => {
      const img = new Image();
      img.onload = () => {
        let maxW = 720, quality = 0.65, dataUrl = "";
        for (let attempt = 0; attempt < 4; attempt++) {
          const s = Math.min(1, maxW / img.width);
          const c = document.createElement("canvas");
          c.width = Math.max(1, Math.round(img.width * s)); c.height = Math.max(1, Math.round(img.height * s));
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          dataUrl = c.toDataURL("image/jpeg", quality);
          if (dataUrl.length <= MAX_PAPER_DATA_URL_LEN) break;
          maxW = Math.round(maxW * 0.72); quality = Math.max(0.4, quality - 0.1);
        }
        if (dataUrl.length > MAX_PAPER_DATA_URL_LEN) rej(new Error("Ukuran foto terlalu besar."));
        else res(dataUrl);
      };
      img.onerror = rej; img.src = r.result;
    };
    r.onerror = rej; r.readAsDataURL(file);
  });
}

function mountPaperPicker(container, stateObj, onChange) {
  container.innerHTML = `
    <span class="kicker">Kertas naskah</span>
    ${PAPER_CHOICES.map(p => `<button type="button" class="paper-swatch ${stateObj.style === p.id ? "active" : ""}" data-s="${p.id}">${p.label}</button>`).join("")}
    <label class="file-chip">Foto galeri<input type="file" accept="image/*" class="paper-file-input" hidden></label>
    <button type="button" class="link-btn paper-clear-btn ${stateObj.image ? "" : "hidden"}">Hapus foto</button>
    <span class="muted-note paper-status">${stateObj.image ? "Foto kertas terpasang" : ""}</span>
  `;
  container.querySelectorAll(".paper-swatch").forEach(btn => {
    btn.onclick = () => { stateObj.style = btn.dataset.s; mountPaperPicker(container, stateObj, onChange); if (onChange) onChange(stateObj); };
  });
  container.querySelector(".paper-file-input").onchange = async (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    const statusEl = container.querySelector(".paper-status"); statusEl.textContent = "Mengompres...";
    try { stateObj.image = await compressGalleryImage(f); mountPaperPicker(container, stateObj, onChange); if (onChange) onChange(stateObj); toast("Foto kertas siap."); }
    catch (err) { statusEl.textContent = err.message; }
  };
  container.querySelector(".paper-clear-btn").onclick = () => { stateObj.image = ""; mountPaperPicker(container, stateObj, onChange); if (onChange) onChange(stateObj); };
}
mountPaperPicker(document.getElementById("editor-paper-box"), draftPaper);

function setViewMode(mode, push = null) {
  viewMode = mode;
  closeCommentDrawer();
  closeFloatingMenu();
  if (mode !== "reader" && unsubComments) { unsubComments(); unsubComments = null; }
  if (mode !== "reader") currentPost = null;
  if (push) history.pushState(push.state, "", push.url);

  document.getElementById("cover-pane").classList.toggle("hidden", mode !== "cover");
  document.getElementById("open-toc-pane").classList.toggle("hidden", mode !== "toc");
  document.getElementById("admin-queue-pane").classList.toggle("hidden", mode !== "queue");
  document.getElementById("discussion-pane").classList.toggle("hidden", mode !== "discussion");
  document.getElementById("reader-pane").classList.toggle("hidden", !["reader", "author", "submit"].includes(mode));

  const activeBookEl = {
    toc: document.getElementById("open-toc-pane"),
    reader: document.getElementById("reader-pane"),
    author: document.getElementById("reader-pane"),
    submit: document.getElementById("reader-pane"),
    discussion: document.getElementById("discussion-pane"),
    queue: document.getElementById("admin-queue-pane")
  }[mode];
  if (activeBookEl) { activeBookEl.classList.remove("page-flip"); void activeBookEl.offsetWidth; activeBookEl.classList.add("page-flip"); }

  const spread = document.getElementById("book-spread");
  if (mode !== "reader") applySheetPaper(spread, "default", "");

  const isReader = mode === "reader";
  document.getElementById("reader-actions").classList.toggle("hidden", !isReader);
  if (isReader) syncReaderMenu();

  syncHeaderContext();
  window.scrollTo({ top: 0, behavior: "instant" });
}

function openBookFromCover() {
  const cover = document.getElementById("book-cover-trigger");
  cover.classList.add("opening");
  setTimeout(() => {
    cover.classList.remove("opening");
    renderTOC();
    setViewMode("toc", { state: { view: "toc" }, url: "?view=toc" });
  }, 360);
}

function syncHeaderContext() {
  const primary = document.getElementById("btn-header-primary");
  const toggleEd = document.getElementById("btn-toggle-editor");
  const editorPanel = document.getElementById("editor-panel");

  if (user) {
    const pending = queue.filter(q => q.status === "pending" || q.status === "revision").length + discussions.filter(d => d.status === "pending").length;
    primary.textContent = `Tinjauan (${pending})`; primary.className = "solid";
    toggleEd.classList.remove("hidden");
    toggleEd.textContent = editorCollapsed ? "Buka Editor" : "Sembunyikan Editor";
    editorPanel.classList.toggle("hidden", editorCollapsed);
    document.getElementById("notif-heading").textContent = "Antrean Redaksi";
  } else {
    primary.textContent = "Kirim Naskah"; primary.className = "";
    toggleEd.classList.add("hidden"); editorPanel.classList.add("hidden");
    document.getElementById("notif-heading").textContent = "Status ACC";
  }
}

document.getElementById("btn-cover-home").onclick = () => setViewMode("cover", { state: {}, url: location.pathname });
document.getElementById("btn-open-book").onclick = (e) => { e.stopPropagation(); openBookFromCover(); };
document.getElementById("book-cover-trigger").onclick = () => openBookFromCover();
document.getElementById("btn-discussion-page").onclick = () => openDiscussionPage();
document.getElementById("btn-cover-discuss").onclick = (e) => { e.stopPropagation(); openDiscussionPage(); };
document.getElementById("btn-disc-back").onclick = () => setViewMode("cover", { state: {}, url: location.pathname });

document.getElementById("btn-header-primary").onclick = () => {
  if (user) { renderQueue(); renderDiscussionQueue(); setViewMode("queue", { state: { view: "queue" }, url: "?view=queue" }); }
  else showSubmitPage();
};
document.getElementById("btn-toggle-editor").onclick = () => { editorCollapsed = !editorCollapsed; syncHeaderContext(); };
document.getElementById("btn-collapse-editor").onclick = () => { editorCollapsed = true; syncHeaderContext(); };
document.getElementById("greeting-label").textContent = `${getTimeGreeting()} • Aksara-Aing`;

document.getElementById("btn-preface").onclick = () => {
  setViewMode("submit", { state: { page: "prakata" }, url: "?page=prakata" });
  document.getElementById("book-spread").innerHTML = `
    <div class="preface-sheet">
      <div class="kicker">Prakata</div>
      <p class="preface-quote">“Tulisan yang sungguh-sungguh tidak butuh keramaian; ia hanya butuh halaman yang jujur untuk disinggahi.”</p>
      <p class="preface-body">Aksara-Aing dibuka seperti buku utuh: sampul keras, daftar isi berjilid, lembaran baca dengan kertas pilihan, dan ruang diskusi terbuka untuk rasa ingin tahu.</p>
    </div>
  `;
};

function showSubmitPage() {
  const submitPaper = { style: "default", image: "" };
  setViewMode("submit", { state: { page: "kirim" }, url: "?page=kirim" });
  const spread = document.getElementById("book-spread");
  spread.innerHTML = `
    <div class="preface-sheet">
      <div class="kicker">Pengajuan naskah</div>
      <h2 class="reader-title">Kirim Naskah</h2>
      <div class="form-row">
        <input id="s-name" type="text" placeholder="Nama penulis">
        <input id="s-ig" type="text" placeholder="Instagram (@akun)">
      </div>
      <div class="form-row">
        <select id="s-cat">
          <option value="Puisi">Puisi</option>
          <option value="Cerpen">Cerpen</option>
          <option value="Catatan">Catatan</option>
        </select>
        <input id="s-title" type="text" placeholder="Judul">
      </div>
      <textarea id="s-body" placeholder="Tulis naskah di sini..."></textarea>
      <div class="paper-picker" id="submit-paper-box"></div>
      <div class="inline-actions" style="margin-top:14px;">
        <button id="s-submit-btn" class="solid" type="button">Kirim Naskah</button>
      </div>
      <div id="s-receipt" class="hidden" style="margin-top:18px; padding-top:14px; border-top:1px solid var(--rule); display:flex; gap:12px; align-items:center; flex-wrap:wrap;"></div>
    </div>
  `;
  mountPaperPicker(document.getElementById("submit-paper-box"), submitPaper, (st) => applySheetPaper(spread, st.style, st.image));
  const btn = document.getElementById("s-submit-btn");
  btn.onclick = async () => {
    if (btn.disabled) return;
    const last = Number(localStorage.getItem("aa-last-submit") || "0");
    if (Date.now() - last < SUBMIT_COOLDOWN_MS) return toast("Tunggu sebentar sebelum mengirim lagi.");
    const content = document.getElementById("s-body").value.trim();
    if (content.length < 10) return toast("Isi naskah minimal 10 karakter.");
    btn.disabled = true; btn.textContent = "Mengirim...";
    const code = genTicketCode();
    const payload = {
      code, deviceId: DEVICE_ID,
      author: (document.getElementById("s-name").value || "Anonim").trim(),
      instagram: normIg(document.getElementById("s-ig").value),
      category: document.getElementById("s-cat").value,
      title: document.getElementById("s-title").value.trim(),
      content, paperStyle: submitPaper.style, paperImage: submitPaper.image || "",
      status: "pending", reviewNote: "", createdAt: serverTimestamp()
    };
    try {
      await setDoc(doc(db, "submissions", code), payload);
      localStorage.setItem("aa-last-submit", String(Date.now()));
      saveMyTicket({ code });
      const rec = document.getElementById("s-receipt");
      rec.classList.remove("hidden");
      rec.innerHTML = `<span class="pill">Menunggu ACC</span><strong>${esc(code)}</strong><button type="button" class="solid" id="btn-copy-ticket">Salin Tiket</button>`;
      document.getElementById("btn-copy-ticket").onclick = () => copyText(code, `Tiket ${code} disalin.`);
      document.getElementById("s-title").value = ""; document.getElementById("s-body").value = "";
      toast("Naskah terkirim.");
    } catch (e) { toast(e.message); }
    finally { btn.disabled = false; btn.textContent = "Kirim Naskah"; }
  };
}

document.getElementById("mini-ticket-btn").onclick = async () => {
  const code = document.getElementById("mini-ticket-input").value.trim().toUpperCase();
  const out = document.getElementById("mini-ticket-out");
  if (!code) return toast("Masukkan kode tiket.");
  out.textContent = "Memeriksa...";
  try {
    const snap = await getDoc(doc(db, "submissions", code));
    if (!snap.exists()) { out.textContent = "Tidak ditemukan"; return; }
    const d = snap.data();
    out.textContent = `${d.code}: ${statusLabel(d.status)}${d.reviewNote ? ` — ${d.reviewNote}` : ""}`;
    if (d.status === "approved") checkAccTickets();
  } catch { out.textContent = "Gagal memeriksa"; }
};

// Ruang Diskusi (tanpa orderBy agar tidak tertahan indeks, diurutkan di klien, bisa dibalas siapa saja)
function subscribeDiscussions() {
  if (unsubDisc) { unsubDisc(); unsubDisc = null; }
  unsubDisc = onSnapshot(collection(db, "discussions"), (snap) => {
    discussions = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
    syncReplyListeners();
    renderApprovedDiscussions();
    if (user) renderDiscussionQueue();
    syncHeaderContext();
    renderAccNotices();
  });
}
subscribeDiscussions();

function syncReplyListeners() {
  const approvedIds = new Set(discussions.filter(d => d.status === "approved").map(d => d.id));
  for (const [id, unsub] of unsubReplies.entries()) {
    if (!approvedIds.has(id)) { unsub(); unsubReplies.delete(id); repliesByDisc.delete(id); }
  }
  for (const id of approvedIds) {
    if (unsubReplies.has(id)) continue;
    const unsub = onSnapshot(query(collection(db, "discussions", id, "replies"), orderBy("createdAt", "asc")), (snap) => {
      repliesByDisc.set(id, snap.docs.map(r => ({ id: r.id, ...r.data() })));
      renderApprovedDiscussions();
    });
    unsubReplies.set(id, unsub);
  }
}

function openDiscussionPage() {
  setViewMode("discussion", { state: { page: "diskusi" }, url: "?page=diskusi" });
  renderApprovedDiscussions();
}

function renderApprovedDiscussions() {
  const box = document.getElementById("discussion-approved-list");
  if (!box) return;
  const approved = discussions.filter(d => d.status === "approved");
  if (!approved.length) { box.innerHTML = `<div class="muted-note">Belum ada pertanyaan yang disetujui di ruang diskusi.</div>`; return; }
  box.innerHTML = approved.map(d => {
    const replies = repliesByDisc.get(d.id) || [];
    return `
      <div class="disc-card" data-id="${d.id}">
        <div class="kicker">${esc(d.topic || "Rasa Ingin Tahu")} • ${esc(d.asker || "Anonim")}</div>
        <div class="prose" style="font-size:1.3rem; line-height:1.65; margin-top:6px;">${esc(d.question)}</div>
        <div class="disc-replies">
          ${replies.map(r => `<div class="disc-reply-item"><strong>${esc(r.name)}</strong>: ${esc(r.text)}</div>`).join("")}
        </div>
        <div class="form-row" style="margin-top:12px;">
          <input type="text" class="reply-name" placeholder="Nama kamu">
          <input type="text" class="reply-text" placeholder="Balas pertanyaan ini...">
        </div>
        <button type="button" class="link-btn reply-send">Balas</button>
      </div>
    `;
  }).join("");

  box.querySelectorAll(".disc-card").forEach(card => {
    const id = card.dataset.id;
    card.querySelector(".reply-send").onclick = async () => {
      const name = (card.querySelector(".reply-name").value || "Anonim").trim();
      const text = card.querySelector(".reply-text").value.trim();
      if (!text) return toast("Tulis balasan dulu.");
      await addDoc(collection(db, "discussions", id, "replies"), { name, text, createdAt: serverTimestamp() });
      card.querySelector(".reply-text").value = "";
      toast("Balasan terkirim.");
    };
  });
}

function renderDiscussionQueue() {
  const box = document.getElementById("discussion-queue-list");
  const pending = discussions.filter(d => d.status === "pending");
  if (!pending.length) { box.innerHTML = `<div class="muted-note">Tidak ada pertanyaan menunggu.</div>`; return; }
  box.innerHTML = pending.map(d => `
    <div class="queue-item">
      <div>
        <strong>${esc(d.topic || "Rasa Ingin Tahu")}</strong> <span class="muted-note">oleh ${esc(d.asker || "Anonim")}</span>
        <div style="margin-top:4px;">${esc(d.question)}</div>
      </div>
      <div class="inline-actions">
        <button type="button" class="solid dq-acc" data-id="${d.id}">ACC</button>
        <button type="button" class="link-btn dq-del" data-id="${d.id}" style="color:#b91c1c;">Hapus</button>
      </div>
    </div>
  `).join("");
  box.querySelectorAll(".dq-acc").forEach(b => b.onclick = async () => { await updateDoc(doc(db, "discussions", b.dataset.id), { status: "approved" }); toast("Pertanyaan di-ACC."); });
  box.querySelectorAll(".dq-del").forEach(b => b.onclick = async () => { await deleteDoc(doc(db, "discussions", b.dataset.id)); toast("Pertanyaan dihapus."); });
}

document.getElementById("disc-submit").onclick = async () => {
  const btn = document.getElementById("disc-submit");
  if (btn.disabled) return;
  const asker = (document.getElementById("disc-name").value || "Anonim").trim();
  const topic = (document.getElementById("disc-topic").value || "Rasa Ingin Tahu").trim();
  const question = document.getElementById("disc-question").value.trim();
  if (question.length < 8) return toast("Pertanyaan minimal 8 karakter.");
  btn.disabled = true; btn.textContent = "Mengirim...";
  try {
    await addDoc(collection(db, "discussions"), { asker, topic, question, status: "pending", createdAt: serverTimestamp() });
    document.getElementById("disc-question").value = "";
    document.getElementById("disc-feedback").textContent = "Terkirim. Menunggu ACC admin.";
    toast("Pertanyaan diajukan.");
  } catch (e) { toast(e.message); }
  finally { btn.disabled = false; btn.textContent = "Ajukan Pertanyaan"; }
};

function closeFloatingMenu() { document.querySelectorAll(".menu-pop").forEach(m => m.remove()); openMenu = null; }
function openFloatingMenu(anchorEl, actions) {
  if (openMenu && openMenu.anchorEl === anchorEl) { closeFloatingMenu(); return; }
  closeFloatingMenu();
  const rect = anchorEl.getBoundingClientRect();
  const pop = document.createElement("div"); pop.className = "menu-pop";
  pop.innerHTML = actions.map(a => `<button type="button" style="${a.danger ? "color:#b91c1c;" : ""}">${esc(a.label)}</button>`).join("");
  document.body.appendChild(pop);
  const top = Math.min(window.innerHeight - pop.offsetHeight - 10, rect.bottom + 6);
  const left = Math.max(10, Math.min(window.innerWidth - pop.offsetWidth - 10, rect.right - pop.offsetWidth));
  pop.style.top = `${top}px`; pop.style.left = `${left}px`;
  pop.querySelectorAll("button").forEach((btn, i) => { btn.onclick = async (e) => { e.stopPropagation(); closeFloatingMenu(); await actions[i].onClick(); }; });
  openMenu = { anchorEl };
}
window.addEventListener("scroll", closeFloatingMenu, { passive: true });
window.addEventListener("resize", closeFloatingMenu);
document.addEventListener("click", (e) => {
  if (!e.target.closest(".notif-wrap") && e.target.id !== "btn-notif") document.getElementById("notif-panel").classList.add("hidden");
  if (!e.target.closest(".menu-pop") && !e.target.closest(".menu-trigger")) closeFloatingMenu();
});

let taps = 0, tapTimer = null;
document.getElementById("brand-title").onclick = () => {
  taps++; const pulse = document.getElementById("tap-pulse"); pulse.classList.add("active"); setTimeout(() => pulse.classList.remove("active"), 180);
  clearTimeout(tapTimer); tapTimer = setTimeout(() => { taps = 0; }, 1100);
  if (taps >= 3 && !user) { taps = 0; document.getElementById("login-panel").classList.remove("hidden"); }
};
document.getElementById("btn-login-cancel").onclick = () => document.getElementById("login-panel").classList.add("hidden");
document.getElementById("btn-logout").onclick = () => signOut(auth);
document.getElementById("btn-login").onclick = async () => {
  try { await signInWithEmailAndPassword(auth, email.value.trim(), password.value); document.getElementById("login-panel").classList.add("hidden"); }
  catch (e) { document.getElementById("auth-msg").textContent = e.message; }
};
document.getElementById("btn-reset-pw").onclick = async () => {
  try { await sendPasswordResetEmail(auth, RESET_EMAIL); document.getElementById("auth-msg").textContent = `Tautan reset dikirim ke ${RESET_EMAIL}.`; }
  catch (e) { document.getElementById("auth-msg").textContent = e.message; }
};

function subscribeQueue() {
  if (unsubQueue) { unsubQueue(); unsubQueue = null; }
  if (!user) { queue = []; initialQueue = false; syncHeaderContext(); renderAccNotices(); return; }
  unsubQueue = onSnapshot(collection(db, "submissions"), (snap) => {
    if (initialQueue) snap.docChanges().forEach(ch => { if (ch.type === "added" && ch.doc.data().status === "pending") toast(`Naskah baru: ${ch.doc.data().title || ch.doc.id}`); });
    initialQueue = true;
    queue = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
    syncHeaderContext(); renderAccNotices();
    if (viewMode === "queue") renderQueue();
  });
}

function renderQueue() {
  const box = document.getElementById("queue-list");
  if (!queue.length) { box.innerHTML = `<div class="muted-note">Belum ada naskah masuk.</div>`; return; }
  box.innerHTML = queue.map(item => `
    <div class="queue-item">
      <div>
        <strong>${esc(item.title || "Tanpa Judul")}</strong><span class="pill">${esc(statusLabel(item.status))}</span>
        <div class="muted-note">${esc(item.code || item.id)} • ${esc(item.author || "Anonim")} • ${esc(item.category || "")}</div>
      </div>
      <div class="inline-actions">
        <button type="button" class="solid q-load" data-id="${esc(item.id)}">Muat</button>
        <button type="button" class="link-btn q-rev" data-id="${esc(item.id)}">Revisi</button>
        <button type="button" class="link-btn q-rej" data-id="${esc(item.id)}" style="color:#b91c1c;">Tolak</button>
        <button type="button" class="link-btn q-del" data-id="${esc(item.id)}" style="color:#b91c1c;">Hapus</button>
      </div>
    </div>
  `).join("");
  box.querySelectorAll(".q-load").forEach(b => b.onclick = () => {
    const item = queue.find(q => q.id === b.dataset.id); if (!item) return;
    editorCollapsed = false; activeSubmissionId = item.id; editingId = null;
    draftPaper = { style: item.paperStyle || "default", image: item.paperImage || "" };
    mountPaperPicker(document.getElementById("editor-paper-box"), draftPaper);
    document.getElementById("editor-heading").textContent = `Tinjau (${item.code || item.id})`;
    document.getElementById("btn-cancel-edit").classList.remove("hidden");
    postAuthor.value = item.author || ""; postIg.value = item.instagram || "";
    postChapterMode.value = "auto"; postChapter.classList.add("hidden");
    postCat.value = item.category || "Puisi"; postStatus.value = "published";
    postTitle.value = item.title || ""; postBody.value = item.content || "";
    syncHeaderContext(); document.getElementById("editor-panel").scrollIntoView({ behavior: "smooth" });
  });
  box.querySelectorAll(".q-rev").forEach(b => b.onclick = async () => { const note = prompt("Catatan revisi:") || "Perlu revisi."; await updateDoc(doc(db, "submissions", b.dataset.id), { status: "revision", reviewNote: note }); });
  box.querySelectorAll(".q-rej").forEach(b => b.onclick = async () => { const note = prompt("Alasan penolakan:") || "Belum sesuai."; await updateDoc(doc(db, "submissions", b.dataset.id), { status: "rejected", reviewNote: note }); });
  box.querySelectorAll(".q-del").forEach(b => b.onclick = async () => { if (confirm("Hapus tiket ini?")) await deleteDoc(doc(db, "submissions", b.dataset.id)); });
}

onAuthStateChanged(auth, (u) => {
  user = u; authReady = true;
  if (u) editorCollapsed = false;
  else { editingId = null; activeSubmissionId = null; }
  document.getElementById("btn-logout").classList.toggle("hidden", !u);
  document.getElementById("tab-review").classList.toggle("hidden", !u);
  if (!u && catFilter === "Tinjauan") catFilter = "Semua";
  if (!u && viewMode === "queue") setViewMode("cover");
  syncHeaderContext(); subscribeQueue(); subscribeDiscussions(); renderAuthorStrip(); renderTOC(); renderAccNotices();
  if (initialPosts) syncFromUrl();
});

const postAuthor = document.getElementById("post-author");
const postIg = document.getElementById("post-ig");
const postChapterMode = document.getElementById("post-chapter-mode");
const postChapter = document.getElementById("post-chapter");
const postCat = document.getElementById("post-cat");
const postStatus = document.getElementById("post-status");
const postTitle = document.getElementById("post-title");
const postBody = document.getElementById("post-body");
const postPinned = document.getElementById("post-pinned");

postChapterMode.onchange = () => { postChapter.classList.toggle("hidden", postChapterMode.value !== "custom"); };

function getAutoChapter(publishedPosts) {
  const counts = new Map();
  for (const p of publishedPosts) { const ch = (p.chapter || "Jilid I").trim(); counts.set(ch, (counts.get(ch) || 0) + 1); }
  let i = 1;
  while (true) { const label = `Jilid ${toRoman(i)}`; if ((counts.get(label) || 0) < CHAPTER_QUOTA) return label; i++; }
}

document.getElementById("btn-compact-bab").onclick = async () => {
  if (!user || !confirm("Rapikan kuota setiap jilid menjadi maksimal 4 karya?")) return;
  const ordered = [...posts].filter(isPublicPost).sort((a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));
  for (let i = 0; i < ordered.length; i++) {
    const target = `Jilid ${toRoman(Math.floor(i / CHAPTER_QUOTA) + 1)}`;
    if (ordered[i].chapter !== target) await updateDoc(doc(db, "posts", ordered[i].id), { chapter: target });
  }
  toast("Kuota jilid dirapikan.");
};

document.getElementById("btn-publish").onclick = async () => {
  const btn = document.getElementById("btn-publish");
  if (btn.disabled) return;
  const content = postBody.value.trim();
  if (!content) return toast("Isi karya belum diisi.");
  btn.disabled = true; btn.textContent = "Menyimpan...";
  const status = postStatus.value;
  const pool = posts.filter(p => isPublicPost(p) && p.id !== editingId);
  const chapter = postChapterMode.value === "custom" ? (postChapter.value || getAutoChapter(pool)).trim() : getAutoChapter(pool);
  const payload = {
    author: (postAuthor.value || "Anonim").trim(), instagram: normIg(postIg.value),
    status, chapter, category: postCat.value, title: postTitle.value.trim(), content,
    paperStyle: draftPaper.style || "default", paperImage: draftPaper.image || "", pinned: postPinned.checked
  };
  try {
    if (editingId) await updateDoc(doc(db, "posts", editingId), payload);
    else await addDoc(collection(db, "posts"), { ...payload, views: 0, shares: 0, createdAt: serverTimestamp() });
    if (activeSubmissionId && status === "published") {
      await updateDoc(doc(db, "submissions", activeSubmissionId), { status: "approved", reviewNote: `Terbit di ${chapter}.` });
      checkAccTickets();
    }
    editingId = null; activeSubmissionId = null; draftPaper = { style: "default", image: "" };
    mountPaperPicker(document.getElementById("editor-paper-box"), draftPaper);
    [postAuthor, postIg, postChapter, postTitle, postBody].forEach(el => el.value = "");
    postChapterMode.value = "auto"; postChapter.classList.add("hidden"); postPinned.checked = false;
    document.getElementById("btn-cancel-edit").classList.add("hidden");
    document.getElementById("editor-heading").textContent = "Meja Redaksi";
    toast(status === "review" ? "Disimpan ke Tinjauan." : `Terbit di ${chapter}.`);
  } catch (e) { toast(e.message); }
  finally { btn.disabled = false; btn.textContent = "Simpan Karya"; }
};

document.querySelectorAll(".tab").forEach(t => t.onclick = () => {
  document.querySelectorAll(".tab").forEach(x => x.classList.remove("active"));
  t.classList.add("active"); catFilter = t.dataset.cat;
  setViewMode("toc"); renderTOC();
});
document.getElementById("search-input").oninput = (e) => { searchTerm = e.target.value.toLowerCase().trim(); renderTOC(); };

function renderAuthorStrip() {
  const strip = document.getElementById("author-strip");
  const pool = posts.filter(p => user || isPublicPost(p));
  const counts = new Map();
  for (const p of pool) { const n = (p.author || "Anonim").trim(); counts.set(n, (counts.get(n) || 0) + 1); }
  const names = [...counts.keys()];
  if (!names.length) { strip.classList.add("hidden"); return; }
  strip.classList.remove("hidden");
  strip.innerHTML = `<span class="kicker">Penulis</span>` + names.map(n => `<button type="button" class="author-chip ${authorFilter === n ? "active" : ""}" data-author="${esc(n)}">${esc(n)} (${counts.get(n)})</button>`).join("");
  strip.querySelectorAll(".author-chip").forEach(btn => { btn.onclick = () => openAuthorSummary(btn.dataset.author); });
}

function openAuthorSummary(authorName) {
  authorFilter = authorName;
  const works = posts.filter(p => (user || isPublicPost(p)) && (p.author || "Anonim").trim() === authorName);
  setViewMode("author", { state: { author: authorName }, url: `?author=${encodeURIComponent(authorName)}` });
  const ig = normIg(works[0]?.instagram);
  document.getElementById("book-spread").innerHTML = `
    <div class="author-summary-head">
      <div class="kicker">Arsip Penulis</div>
      <h2 class="reader-title">${esc(authorName)}</h2>
      <div class="muted-note">${works.length} karya terangkum${ig ? ` • @${esc(ig)}` : ""}</div>
    </div>
    ${works.length ? works.map(w => `
      <div class="author-work-item">
        <div class="kicker">${esc(w.chapter || "Jilid")} • ${esc(w.category || "")}</div>
        <h3 data-id="${w.id}">${esc(w.title || "Tanpa Judul")}</h3>
        <div class="prose" style="font-size:1.15rem; line-height:1.65;">${esc((w.content || "").slice(0, 260))}${(w.content || "").length > 260 ? "…" : ""}</div>
      </div>
    `).join("") : `<div class="muted-note">Belum ada karya.</div>`}
  `;
  document.querySelectorAll(".author-work-item h3").forEach(h => { h.onclick = () => { const p = posts.find(x => x.id === h.dataset.id); if (p) openBook(p); }; });
}

const getBM = () => JSON.parse(localStorage.getItem("aa-bm") || "[]");
const lastId = localStorage.getItem("aa-last-post");

onSnapshot(query(collection(db, "posts"), orderBy("createdAt", "desc")), (snap) => {
  posts = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  const pubCount = posts.filter(isPublicPost).length;
  const jilidCount = Math.max(1, Math.ceil(pubCount / CHAPTER_QUOTA));
  document.getElementById("cover-stats").textContent = `${pubCount} karya terbit • ${jilidCount} jilid`;
  document.getElementById("chapter-suggestions").innerHTML = [...new Set(posts.map(p => p.chapter).filter(Boolean))].map(c => `<option value="${esc(c)}">`).join("");
  renderAuthorStrip(); renderTOC();
  if (!initialPosts) { initialPosts = true; if (authReady) syncFromUrl(); }
});

function syncFromUrl() {
  const params = new URLSearchParams(location.search);
  const author = params.get("author"); const page = params.get("page"); const view = params.get("view");
  if (author) { openAuthorSummary(author); return; }
  if (page === "kirim" || page === "panduan") { showSubmitPage(); return; }
  if (page === "prakata") { document.getElementById("btn-preface").click(); return; }
  if (page === "diskusi") { openDiscussionPage(); return; }
  if (view === "toc") { renderTOC(); setViewMode("toc"); return; }
  if (view === "queue" && user) { renderQueue(); renderDiscussionQueue(); setViewMode("queue"); return; }
  const qId = params.get("id");
  if (!qId) return;
  const found = posts.find(p => p.id === qId && (user || isPublicPost(p)));
  if (found) openBook(found);
  else backToTOC(true);
}
window.addEventListener("popstate", () => {
  if (!posts.length) return;
  const p = new URLSearchParams(location.search);
  if (!p.get("id") && !p.get("page") && !p.get("view") && !p.get("author")) { setViewMode("cover"); return; }
  syncFromUrl();
});

function buildChapters(items) {
  const map = new Map();
  const sorted = [...items].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
  for (const p of sorted) { const ch = (p.chapter || "Jilid I").trim(); if (!map.has(ch)) map.set(ch, []); map.get(ch).push(p); }
  return [...map.entries()].map(([name, subs], idx) => ({ name, roman: toRoman(idx + 1), subs: subs.map((s, sIdx) => ({ ...s, code: `${idx + 1}.${sIdx + 1}` })) }));
}

function renderTOC() {
  const bm = getBM();
  const visible = posts.filter(p => {
    const st = p.status || "published";
    if (catFilter === "Tinjauan") return !!user && st === "review";
    if (!user && st !== "published") return false;
    const okCat = catFilter === "Semua" ? true : catFilter === "Penanda" ? bm.includes(p.id) : p.category === catFilter;
    const okSearch = !searchTerm || (p.title || "").toLowerCase().includes(searchTerm) || (p.author || "").toLowerCase().includes(searchTerm) || (p.chapter || "").toLowerCase().includes(searchTerm);
    return okCat && okSearch;
  });

  const chapters = buildChapters(visible);
  flatList = chapters.flatMap(c => c.subs);
  const lastPost = posts.find(p => p.id === lastId && (user || isPublicPost(p)));
  const contBtn = document.getElementById("btn-continue");
  contBtn.classList.toggle("hidden", !lastPost);
  contBtn.onclick = () => lastPost && openBook(lastPost);

  const list = document.getElementById("toc-list");
  if (!chapters.length) { list.innerHTML = `<div class="muted-note">Belum ada karya pada bagian ini.</div>`; return; }

  list.innerHTML = chapters.map(ch => {
    const col = !!collapsedChapters[ch.name];
    return `
      <div class="chapter-group">
        <div class="chapter-header" data-ch="${esc(ch.name)}">
          <div class="chapter-title">${esc(ch.name)}</div>
          <div class="chapter-meta">${ch.subs.length}/${CHAPTER_QUOTA} ${col ? "▸" : "▾"}</div>
        </div>
        <div class="${col ? "hidden" : ""}">
          ${ch.subs.map(s => {
            const author = (s.author || "Anonim").trim();
            return `
              <div class="work-row" data-id="${s.id}">
                <div class="work-no">${s.code}</div>
                <div>
                  <div class="work-title">${esc(s.title || "Tanpa Judul")}${s.pinned ? `<span class="pill">Pin</span>` : ""}${(s.status || "published") === "review" ? `<span class="pill">Tinjauan</span>` : ""}</div>
                  <div class="work-meta">
                    <button type="button" class="author-inline" data-author="${esc(author)}">${esc(author)}</button>
                    <span>${esc(s.category || "")}</span>
                    <span>👁 ${s.views || 0}</span>
                  </div>
                </div>
                <div>${user ? `<button type="button" class="link-btn menu-trigger" data-id="${s.id}">•••</button>` : ""}</div>
              </div>
            `;
          }).join("")}
        </div>
      </div>
    `;
  }).join("");

  list.querySelectorAll(".chapter-header").forEach(h => h.onclick = () => { collapsedChapters[h.dataset.ch] = !collapsedChapters[h.dataset.ch]; localStorage.setItem("aa-collapsed", JSON.stringify(collapsedChapters)); renderTOC(); });
  list.querySelectorAll(".author-inline").forEach(b => b.onclick = (e) => { e.stopPropagation(); openAuthorSummary(b.dataset.author); });
  list.querySelectorAll(".work-row").forEach(row => row.onclick = (e) => { if (e.target.closest(".menu-trigger")) return; const p = posts.find(x => x.id === row.dataset.id); if (p) openBook(p); });
  list.querySelectorAll(".menu-trigger").forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const p = posts.find(x => x.id === btn.dataset.id); if (!p) return;
      openFloatingMenu(btn, [
        { label: (p.status || "published") === "review" ? "Terbitkan" : "Tarik ke Tinjauan", onClick: () => updateDoc(doc(db, "posts", p.id), { status: (p.status || "published") === "review" ? "published" : "review" }) },
        { label: "Sunting", onClick: () => startEdit(p) },
        { label: p.pinned ? "Lepas pin" : "Sematkan", onClick: () => updateDoc(doc(db, "posts", p.id), { pinned: !p.pinned }) },
        { label: "Hapus karya", danger: true, onClick: async () => { if (confirm("Hapus karya ini?")) { await deleteDoc(doc(db, "posts", p.id)); toast("Karya dihapus."); } } }
      ]);
    };
  });
}

function startEdit(p) {
  if (!p) return;
  editorCollapsed = false; editingId = p.id; activeSubmissionId = null;
  draftPaper = { style: p.paperStyle || "default", image: p.paperImage || "" };
  mountPaperPicker(document.getElementById("editor-paper-box"), draftPaper);
  document.getElementById("editor-heading").textContent = "Sunting Karya";
  document.getElementById("btn-cancel-edit").classList.remove("hidden");
  postAuthor.value = p.author || ""; postIg.value = p.instagram || "";
  postChapterMode.value = "custom"; postChapter.classList.remove("hidden"); postChapter.value = p.chapter || "";
  postCat.value = p.category || "Puisi"; postStatus.value = p.status || "published";
  postTitle.value = p.title || ""; postBody.value = p.content || ""; postPinned.checked = !!p.pinned;
  syncHeaderContext(); document.getElementById("editor-panel").scrollIntoView({ behavior: "smooth" });
}
document.getElementById("btn-cancel-edit").onclick = () => { editingId = null; activeSubmissionId = null; draftPaper = { style: "default", image: "" }; mountPaperPicker(document.getElementById("editor-paper-box"), draftPaper); document.getElementById("btn-cancel-edit").classList.add("hidden"); document.getElementById("editor-heading").textContent = "Meja Redaksi"; };

function syncReaderMenu() {
  const wrap = document.getElementById("reader-menu-wrap");
  if (!user || !currentPost) { wrap.classList.add("hidden"); return; }
  wrap.classList.remove("hidden");
  wrap.innerHTML = `<button type="button" class="link-btn menu-trigger" id="r-dots">•••</button>`;
  document.getElementById("r-dots").onclick = (e) => {
    e.stopPropagation(); const p = currentPost;
    openFloatingMenu(e.currentTarget, [
      { label: "Sunting", onClick: () => startEdit(p) },
      { label: p.pinned ? "Lepas pin" : "Sematkan", onClick: () => updateDoc(doc(db, "posts", p.id), { pinned: !p.pinned }) },
      { label: "Hapus karya", danger: true, onClick: async () => { if (confirm("Hapus karya ini?")) { await deleteDoc(doc(db, "posts", p.id)); backToTOC(true); toast("Karya dihapus."); } } }
    ]);
  };
}

const drawerEl = document.getElementById("comment-drawer");
const openCommentDrawer = () => { if (!currentPost) return; document.getElementById("drawer-post-title").textContent = currentPost.title || "Tanpa Judul"; drawerEl.classList.remove("hidden"); drawerEl.setAttribute("aria-hidden", "false"); document.body.classList.add("drawer-open"); };
const closeCommentDrawer = () => { drawerEl.classList.add("hidden"); drawerEl.setAttribute("aria-hidden", "true"); document.body.classList.remove("drawer-open"); replyTarget = null; document.getElementById("reply-bar").classList.add("hidden"); };
document.getElementById("btn-open-comments").onclick = openCommentDrawer;
document.getElementById("btn-close-drawer").onclick = closeCommentDrawer;
drawerEl.onclick = (e) => { if (e.target === drawerEl) closeCommentDrawer(); };
document.getElementById("cancel-reply").onclick = () => { replyTarget = null; document.getElementById("reply-bar").classList.add("hidden"); };

document.getElementById("c-send").onclick = async () => {
  if (!currentPost) return;
  const name = document.getElementById("c-name").value.trim(); const text = document.getElementById("c-text").value.trim();
  if (!name || !text) return toast("Isi nama dan catatan.");
  await addDoc(collection(db, "posts", currentPost.id, "comments"), { name, text, parentId: replyTarget?.id || null, replyTo: replyTarget?.name || "", isAuthor: !!user, createdAt: serverTimestamp() });
  document.getElementById("c-text").value = ""; replyTarget = null; document.getElementById("reply-bar").classList.add("hidden");
};

async function openBook(post) {
  currentPost = post; replyTarget = null;
  localStorage.setItem("aa-last-post", post.id);
  setViewMode("reader", { state: { id: post.id }, url: `?id=${post.id}` });

  const spread = document.getElementById("book-spread");
  applySheetPaper(spread, post.paperStyle || "default", post.paperImage || "");

  const seenKey = "aa-seen-" + post.id;
  if (!sessionStorage.getItem(seenKey)) { sessionStorage.setItem(seenKey, "1"); updateDoc(doc(db, "posts", post.id), { views: increment(1) }).catch(() => {}); }

  const bmBtn = document.getElementById("btn-bookmark");
  const syncBM = () => { const saved = getBM().includes(post.id); bmBtn.textContent = saved ? "Ditandai" : "Tandai"; };
  syncBM(); bmBtn.onclick = () => { const list = getBM(); localStorage.setItem("aa-bm", JSON.stringify(list.includes(post.id) ? list.filter(x => x !== post.id) : [...list, post.id])); syncBM(); };

  const idx = flatList.findIndex(x => x.id === post.id);
  const prev = idx > 0 ? flatList[idx - 1] : null; const next = idx >= 0 && idx < flatList.length - 1 ? flatList[idx + 1] : null;
  const author = (post.author || "Anonim").trim(); const ig = normIg(post.instagram);

  spread.innerHTML = `
    <div class="kicker">${esc(post.chapter || "Jilid")} • ${esc(post.category || "")}</div>
    <h1 class="reader-title">${esc(post.title || "Tanpa Judul")}</h1>
    <div class="byline">
      <button type="button" class="author-inline" id="open-author-page">${esc(author)}</button>
      ${ig ? `<span>@${esc(ig)}</span>` : ""}
      <span>${timeAgo(post.createdAt)}</span>
    </div>
    <div class="prose">${esc(post.content)}</div>
    <div class="pager">
      <button type="button" id="prev-chap" ${prev ? "" : "disabled"}>← Halaman sebelumnya</button>
      <button type="button" id="next-chap" ${next ? "" : "disabled"}>Halaman berikutnya →</button>
    </div>
  `;
  document.getElementById("open-author-page").onclick = () => openAuthorSummary(author);
  if (prev) document.getElementById("prev-chap").onclick = () => openBook(prev);
  if (next) document.getElementById("next-chap").onclick = () => openBook(next);
  document.getElementById("btn-share").onclick = () => openShare(post);

  unsubComments = onSnapshot(query(collection(db, "posts", post.id, "comments"), orderBy("createdAt", "asc")), (snap) => {
    comments = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    document.getElementById("toolbar-c-count").textContent = String(comments.length);
    renderComments();
  });
}

function renderComments() {
  const tree = document.getElementById("c-tree"); if (!tree || !currentPost) return;
  const map = {}; comments.forEach(c => (map[c.parentId || "root"] ||= []).push(c));
  const draw = (c) => `
    <div class="comment">
      <strong>${esc(c.name)}</strong>${c.isAuthor ? `<span class="pill">Redaksi</span>` : ""} <span class="muted-note">${timeAgo(c.createdAt)}</span>
      <p style="margin:6px 0; white-space:pre-wrap;">${c.replyTo ? `<strong>@${esc(c.replyTo)}</strong> ` : ""}${esc(c.text)}</p>
      <button type="button" class="link-btn r-btn" data-id="${c.id}" data-name="${esc(c.name)}">Balas</button>
      ${user ? `<button type="button" class="link-btn d-btn" data-id="${c.id}" style="color:#b91c1c; margin-left:10px;">Hapus</button>` : ""}
      ${(map[c.id] || []).length ? `<div class="replies">${map[c.id].map(draw).join("")}</div>` : ""}
    </div>
  `;
  tree.innerHTML = (map.root || []).length ? map.root.map(draw).join("") : `<div class="muted-note">Belum ada catatan.</div>`;
  tree.querySelectorAll(".r-btn").forEach(b => b.onclick = () => { replyTarget = { id: b.dataset.id, name: b.dataset.name }; document.getElementById("reply-txt").textContent = `Membalas @${replyTarget.name}`; document.getElementById("reply-bar").classList.remove("hidden"); });
  tree.querySelectorAll(".d-btn").forEach(b => b.onclick = () => deleteDoc(doc(db, "posts", currentPost.id, "comments", b.dataset.id)));
}

const shareModal = document.getElementById("share-modal");
document.getElementById("btn-close-share").onclick = () => shareModal.classList.add("hidden");
function openShare(post) {
  const url = `${location.origin}${location.pathname}?id=${post.id}`;
  const text = `Baca "${post.title || "karya"}" oleh ${post.author || "penulis"} di Aksara-Aing:\n${url}`;
  document.getElementById("share-wa").href = `https://wa.me/?text=${encodeURIComponent(text)}`;
  shareModal.classList.remove("hidden");
  updateDoc(doc(db, "posts", post.id), { shares: increment(1) }).catch(() => {});
  document.getElementById("share-link").onclick = () => { copyText(url, "Tautan disalin."); shareModal.classList.add("hidden"); };
  document.getElementById("share-card-dl").onclick = async () => {
    const blob = await buildShareCard(post);
    const u = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = u; a.download = "aksara-aing.png"; a.click();
    setTimeout(() => URL.revokeObjectURL(u), 1000);
    toast("Kartu diunduh.");
  };
}

async function buildShareCard(post) {
  const isDark = post.paperStyle === "dark";
  const c = document.createElement("canvas"); c.width = 1080; c.height = 1350;
  const ctx = c.getContext("2d");
  ctx.fillStyle = isDark ? "#171412" : post.paperStyle === "linen" ? "#efe5d3" : post.paperStyle === "mist" ? "#e4ecef" : "#f6f1e7";
  ctx.fillRect(0, 0, 1080, 1350);
  ctx.fillStyle = "#9c3d22"; ctx.font = "bold 28px sans-serif";
  ctx.fillText(`${(post.chapter || "Jilid")} • ${(post.category || "")}`.toUpperCase(), 84, 130);
  ctx.fillStyle = isDark ? "#f3eadc" : "#1d1915"; ctx.font = "bold 62px Georgia, serif";
  ctx.fillText((post.title || "Tanpa Judul").slice(0, 32), 84, 230);
  ctx.font = "italic 40px Georgia, serif";
  let y = 340;
  for (const l of (post.content || "").slice(0, 420).split("\n")) { ctx.fillText(l.slice(0, 44), 84, y); y += 60; }
  ctx.font = "32px Georgia, serif";
  ctx.fillText(`— ${post.author || "Anonim"} • Aksara-Aing`, 84, 1240);
  return new Promise((res) => c.toBlob(res, "image/png"));
}

function backToTOC(updateUrl = true) {
  authorFilter = "";
  setViewMode("toc", updateUrl ? { state: { view: "toc" }, url: "?view=toc" } : null);
  renderAuthorStrip(); renderTOC();
}
document.getElementById("btn-back").onclick = () => backToTOC(true);

function toRoman(n) { const map = [[10,"X"],[9,"IX"],[5,"V"],[4,"IV"],[1,"I"]]; let out = ""; for (const [v, s] of map) while (n >= v) { out += s; n -= v; } return out || "I"; }
function timeAgo(ts) {
  const ms = ts?.toMillis ? ts.toMillis() : (typeof ts === "number" ? ts : Date.now());
  const s = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (s < 45) return "baru saja"; const m = Math.floor(s / 60); if (m < 60) return `${m} mnt lalu`;
  const j = Math.floor(m / 60); if (j < 24) return `${j} jam lalu`;
  return new Date(ms).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
}
function esc(s) { return (s || "").replace(/[&<>"']/g, m => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[m])); }
