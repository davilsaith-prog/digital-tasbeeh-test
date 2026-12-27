// Digital Tasbeeh — Firebase (Auth + Firestore) with Demo Mode fallback.
// Demo Mode activates automatically until real Firebase keys are pasted
// into firebase-config.js. Sign-in, dhikrs, rounds and totals work the
// same in both modes; only the storage behind it changes.

const cfg = window.FIREBASE_CONFIG || {};
const USE_FIREBASE = Boolean(cfg.apiKey && !String(cfg.apiKey).includes("YOUR_"));
const $ = (id) => document.getElementById(id);

const PRESETS = [
  { title: "SubhanAllah",       arabic: "سُبْحَانَ ٱللَّٰهِ",   meaning: "Glory be to Allah",                              target: 33 },
  { title: "Alhamdulillah",     arabic: "ٱلْحَمْدُ لِلَّٰهِ",   meaning: "All praise is due to Allah",                     target: 33 },
  { title: "Allahu Akbar",      arabic: "ٱللَّٰهُ أَكْبَرُ",     meaning: "Allah is the Greatest",                          target: 33 },
  { title: "La ilaha illallah", arabic: "لَا إِلَٰهَ إِلَّا ٱللَّٰهُ", meaning: "There is no god but Allah",              target: 99 },
  { title: "Astaghfirullah",    arabic: "أَسْتَغْفِرُ ٱللَّٰهَ", meaning: "I seek forgiveness from Allah",                  target: 99 },
  { title: "Salat Ibrahim",     arabic: "ٱللَّٰهُمَّ صَلِّ عَلَىٰ مُحَمَّدٍ", meaning: "O Allah, send blessings upon Muhammad ﷺ", target: 100 },
];

const state = {
  user: null,
  counters: [],       // {id,title,arabic,meaning,target,count(current round),rounds,total,createdAt,updatedAt}
  selectedId: null,   // currently active dhikr
  editingId: null,
  unsub: null,
  seeded: false,      // presets seeded for this account?
};
let fb = null;
const CIRC = 2 * Math.PI * 126; // progress-ring circumference

/* ---------------- helpers ---------------- */
function toast(msg, bad = false) {
  const t = $("toast"); t.textContent = msg; t.hidden = false;
  t.className = "toast" + (bad ? " bad" : "");
  clearTimeout(t._h); t._h = setTimeout(() => (t.hidden = true), 2800);
}
function uid() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36); }
function hashPw(pw) { let h = 0; for (const c of pw) h = ((h << 5) - h + c.charCodeAt(0)) | 0; return "h" + h; }
function esc(s) { return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function num(n) { return (Number(n) || 0).toLocaleString(); }
/* Storage that never crashes the app: falls back to memory if the
   browser blocks localStorage (can happen for file:// pages). */
const SafeStorage = (() => {
  const mem = {}; let ok = true;
  try { localStorage.setItem("__tasbeeh_test__", "1"); localStorage.removeItem("__tasbeeh_test__"); } catch { ok = false; }
  return {
    getItem(k) { try { return ok ? localStorage.getItem(k) : (k in mem ? mem[k] : null); } catch { return k in mem ? mem[k] : null; } },
    setItem(k, v) { mem[k] = String(v); try { if (ok) localStorage.setItem(k, v); } catch {} },
    removeItem(k) { delete mem[k]; try { if (ok) localStorage.removeItem(k); } catch {} },
  };
})();
function selected() { return state.counters.find((c) => c.id === state.selectedId) || state.counters[0] || null; }
function normalize(c) {
  return {
    id: c.id, title: c.title || "Dhikr", arabic: c.arabic || "", meaning: c.meaning || "",
    target: Math.max(1, Number(c.target) || 33),
    count: Number(c.count) || 0, rounds: Number(c.rounds) || 0,
    total: Number(c.total) || (Number(c.count) || 0),
    createdAt: c.createdAt || Date.now(), updatedAt: c.updatedAt || Date.now(),
  };
}

/* ---------------- sound + vibration ---------------- */
let audioCtx = null;
function beep(freq = 880, dur = 0.06, when = 0) {
  if (!$("soundToggle").checked) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t = audioCtx.currentTime + when;
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = "sine"; o.frequency.value = freq;
    g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(audioCtx.destination); o.start(t); o.stop(t + dur + 0.02);
  } catch {}
}
function buzz(pattern) { if ($("vibToggle").checked && navigator.vibrate) navigator.vibrate(pattern); }
function roundCompleteFx() {
  buzz([60, 40, 60, 40, 120]); beep(660, .12, 0); beep(880, .12, .12); beep(1320, .2, .24);
  const m = $("roundCompleteMsg"); m.hidden = false;
  setTimeout(() => (m.hidden = true), 3500);
}


/* ---------------- Appearance: saved dark/light theme ---------------- */
function applyTheme(theme) {
  const next = theme === "light" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  SafeStorage.setItem("tasbeeh_theme", next);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = next === "light" ? "#f4f7f3" : "#0b3d2e";
  const icon = next === "dark" ? "☀️" : "🌙";
  ["themeToggle", "themeToggleAuth"].forEach((id) => {
    const button = $(id);
    if (button) {
      button.textContent = icon;
      button.title = next === "dark" ? "Switch to light mode" : "Switch to dark mode";
      button.setAttribute("aria-label", button.title);
    }
  });
}
function toggleTheme() {
  applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
}

/* ---------------- Demo database (localStorage) ---------------- */
const DemoDB = {
  users() { try { return JSON.parse(SafeStorage.getItem("countapp_demo_users_v1") || "{}"); } catch { return {}; } },
  saveUsers(u) { SafeStorage.setItem("countapp_demo_users_v1", JSON.stringify(u)); },
  data() { try { return JSON.parse(SafeStorage.getItem("countapp_demo_data_v1") || "{}"); } catch { return {}; } },
  bucket(email) {
    const d = this.data();
    if (!d[email]) d[email] = { counters: [] };
    if (!Array.isArray(d[email].counters)) d[email].counters = [];
    return d[email];
  },
  write(email, bucket) { const d = this.data(); d[email] = bucket; SafeStorage.setItem("countapp_demo_data_v1", JSON.stringify(d)); },
};

/* ---------------- Firebase lazy load ---------------- */
async function loadFirebase() {
  const appMod = await import("https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js");
  const authMod = await import("https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js");
  const fsMod = await import("https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js");
  const app = appMod.initializeApp(cfg);
  fb = { auth: authMod.getAuth(app), db: fsMod.getFirestore(app), ...authMod, ...fsMod };
  return fb;
}

/* ---------------- Data layer (unified) ---------------- */
async function dbAddCounter(data) {
  const counter = normalize({ id: uid(), count: 0, rounds: 0, total: 0, createdAt: Date.now(), updatedAt: Date.now(), ...data });
  if (USE_FIREBASE && fb) {
    const { doc, setDoc } = fb;
    await setDoc(doc(fb.db, "users", state.user.uid, "counters", counter.id), counter);
  } else {
    const b = DemoDB.bucket(state.user.email); b.counters.unshift(counter); DemoDB.write(state.user.email, b);
    state.counters = b.counters.map(normalize);
  }
  return counter;
}
async function dbUpdateCounter(id, patch) {
  const full = { ...patch, updatedAt: Date.now() };
  if (USE_FIREBASE && fb) {
    const { doc, updateDoc } = fb;
    await updateDoc(doc(fb.db, "users", state.user.uid, "counters", id), full);
  } else {
    const b = DemoDB.bucket(state.user.email);
    b.counters = b.counters.map((c) => (c.id === id ? { ...normalize(c), ...full } : c));
    DemoDB.write(state.user.email, b); state.counters = b.counters.map(normalize);
  }
}
async function dbDeleteCounter(id) {
  if (USE_FIREBASE && fb) {
    const { doc, deleteDoc } = fb;
    await deleteDoc(doc(fb.db, "users", state.user.uid, "counters", id));
  } else {
    const b = DemoDB.bucket(state.user.email);
    b.counters = b.counters.filter((c) => c.id !== id); DemoDB.write(state.user.email, b);
    state.counters = b.counters.map(normalize);
  }
  if (state.selectedId === id) state.selectedId = state.counters[0]?.id || null;
  if (!USE_FIREBASE) render();
}
async function seedPresetsIfEmpty() {
  if (state.seeded || state.counters.length) { state.seeded = true; return; }
  state.seeded = true;
  const now = Date.now();
  const seeded = PRESETS.map((p, i) => normalize({ ...p, id: uid(), createdAt: now - (PRESETS.length - i) * 1000, updatedAt: now }));
  if (USE_FIREBASE && fb) {
    const { doc, setDoc } = fb;
    for (const c of seeded) await setDoc(doc(fb.db, "users", state.user.uid, "counters", c.id), c);
  } else {
    const b = DemoDB.bucket(state.user.email); b.counters = seeded; DemoDB.write(state.user.email, b);
    state.counters = seeded;
  }
}
function dbSubscribe() {
  if (state.unsub) { state.unsub(); state.unsub = null; }
  state.seeded = false;
  if (USE_FIREBASE && fb) {
    const { collection, query, orderBy, onSnapshot } = fb;
    const q = query(collection(fb.db, "users", state.user.uid, "counters"), orderBy("createdAt", "asc"));
    state.unsub = onSnapshot(q, async (snap) => {
      state.counters = snap.docs.map((d) => normalize({ id: d.id, ...d.data() }));
      if (!state.counters.length) await seedPresetsIfEmpty();
      if (!selected()) state.selectedId = state.counters[0]?.id || null;
      render();
    }, (err) => console.error("Firestore listen failed:", err));
  } else {
    state.counters = (DemoDB.bucket(state.user.email).counters || []).map(normalize);
    seedPresetsIfEmpty().then(() => {
      if (!selected()) state.selectedId = state.counters[0]?.id || null;
      state.selectedId = SafeStorage.getItem("tasbeeh_selected_" + state.user.email) || state.selectedId;
      if (!state.counters.find((c) => c.id === state.selectedId)) state.selectedId = state.counters[0]?.id || null;
      render();
    });
  }
}

/* ---------------- Tasbeeh actions ---------------- */
async function increment() {
  const c = selected(); if (!c) return;
  let { count, rounds, total, target } = c;
  count += 1; total += 1;
  buzz(12); beep(980, 0.045);
  $("beadBtn").classList.add("pop"); setTimeout(() => $("beadBtn").classList.remove("pop"), 90);
  if (count >= target) { count = 0; rounds += 1; setTimeout(roundCompleteFx, 60); }
  await dbUpdateCounter(c.id, { count, rounds, total });
  if (!USE_FIREBASE) render(); else { c.count = count; c.rounds = rounds; c.total = total; render(); }
}
async function decrement() {
  const c = selected(); if (!c || c.count <= 0) return;
  await dbUpdateCounter(c.id, { count: c.count - 1 });
  if (!USE_FIREBASE) render(); else { c.count -= 1; render(); }
}
async function resetRound() {
  const c = selected(); if (!c) return;
  await dbUpdateCounter(c.id, { count: 0 });
  if (!USE_FIREBASE) render(); else { c.count = 0; render(); }
  toast("Round reset ↺");
}
async function resetAll() {
  const c = selected(); if (!c) return;
  if (!confirm(`Reset ALL for “${c.title}”? (rounds + total back to 0)`)) return;
  await dbUpdateCounter(c.id, { count: 0, rounds: 0, total: 0 });
  if (!USE_FIREBASE) render(); else { c.count = 0; c.rounds = 0; c.total = 0; render(); }
  toast("Reset to zero");
}
async function setTarget(t) {
  const c = selected(); if (!c) return;
  buzz(15);
  await dbUpdateCounter(c.id, { target: t, count: 0 });
  if (!USE_FIREBASE) render(); else { c.target = t; c.count = 0; render(); }
  toast(`🎯 Target set to ${num(t)}`);
}
function selectCounter(id) {
  state.selectedId = id;
  SafeStorage.setItem("tasbeeh_selected_" + (state.user?.email || ""), id);
  buzz(10); render();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ---------------- Animated circular Tasbeeh ---------------- */
function updateTasbeehBeads(count) {
  const beads = document.querySelectorAll("#tasbeehBeads .prayer-bead");
  const step = count > 0 && count % 10 === 0 ? 10 : count % 10;
  beads.forEach((bead, index) => {
    const active = index < step;
    bead.classList.toggle("is-active", active);
    bead.classList.toggle("just-lit", active && index === step - 1);
  });
  const progress = $("beadProgress");
  if (progress) progress.textContent = `${step}/10`;
}

/* ---------------- Rendering ---------------- */
function render() {
  const c = selected();
  // chips
  $("dhikrChips").innerHTML = state.counters.map((x) =>
    `<button class="chip ${c && x.id === c.id ? "active" : ""}" data-select="${x.id}" type="button">${esc(x.title)}</button>`).join("");
  const activeChip = $("dhikrChips").querySelector(".chip.active");
  if (activeChip) activeChip.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });

  // current dhikr + bead
  if (c) {
    $("dhikrArabic").textContent = c.arabic || c.title;
    $("dhikrArabic").style.visibility = c.arabic ? "visible" : "hidden";
    $("dhikrTitle").textContent = c.title;
    $("dhikrMeaning").textContent = c.meaning || "";
    $("countValue").textContent = num(c.count);
    $("countTarget").textContent = `of ${num(c.target)}`;
    const frac = c.target ? Math.min(1, c.count / c.target) : 0;
    updateTasbeehBeads(c.count);
    document.querySelectorAll("#targetChips .chip").forEach((ch) =>
      ch.classList.toggle("active", Number(ch.dataset.target) === c.target));
  } else {
    $("dhikrTitle").textContent = "No dhikr yet";
    $("countValue").textContent = "0"; $("countTarget").textContent = "";
    updateTasbeehBeads(0);
  }
  document.title = c ? `${c.title} (${num(c.count)}/${num(c.target)}) — Tasbeeh` : "Digital Tasbeeh 📿";

  // stats
  $("statRound").textContent = num(c?.rounds || 0);
  $("statTotal").textContent = num(state.counters.reduce((s, x) => s + x.total, 0));
  $("statDhikrs").textContent = num(state.counters.length);
  $("emptyState").hidden = state.counters.length !== 0;

  // list
  $("countersList").innerHTML = state.counters.map((x) => `
    <div class="item ${c && x.id === c.id ? "selected" : ""}" data-select-card="${x.id}" role="button" tabindex="0">
      <div class="meta">
        ${state.editingId === x.id
          ? `<input class="card-title-input" data-edit="${x.id}" value="${esc(x.title)}" maxlength="80">`
          : `<div class="t">${esc(x.title)}</div>`}
        <div class="s">${x.arabic ? esc(x.arabic) + " · " : ""}${num(x.total)} total · ${num(x.rounds)} rounds · target ${num(x.target)}</div>
      </div>
      <div class="n">${num(x.count)}</div>
      <button class="mini" data-act="inc" data-id="${x.id}" aria-label="Increment">+</button>
      <button class="mini" data-act="rename" data-id="${x.id}" aria-label="Rename">${state.editingId === x.id ? "💾" : "✏️"}</button>
      <button class="mini red" data-act="delete" data-id="${x.id}" aria-label="Delete">🗑</button>
    </div>`).join("");
  if (state.editingId) {
    const inp = document.querySelector(`[data-edit="${state.editingId}"]`);
    if (inp) { inp.focus(); inp.select(); }
  }
}

/* ---------------- Session / views ---------------- */
function showApp() {
  $("authView").hidden = true; $("appView").hidden = false;
  $("userEmail").textContent = state.user.email;
  $("userEmailFooter").textContent = state.user.email;
  $("userAvatar").textContent = (state.user.displayName || state.user.email || "?").trim().charAt(0).toUpperCase();
  const badge = USE_FIREBASE ? "☁️ Firebase Live" : "Demo Mode";
  $("modeBadge2").textContent = badge;
  $("modeBadge2").classList.toggle("live", USE_FIREBASE);
  $("dbInfo").textContent = USE_FIREBASE
    ? "Database: Firebase Firestore (users/" + state.user.uid + "/counters)."
    : "Demo database: your browser (localStorage). Add Firebase keys to go cloud.";
  dbSubscribe();
}
function showAuth() {
  if (state.unsub) { state.unsub(); state.unsub = null; }
  state.user = null; state.counters = []; state.selectedId = null; state.seeded = false;
  $("appView").hidden = true; $("authView").hidden = false;
}

/* ---------------- Auth ---------------- */
let authMode = "signin";
function setAuthMode(m) {
  authMode = m;
  $("tabSignIn").classList.toggle("active", m === "signin");
  $("tabSignUp").classList.toggle("active", m === "signup");
  $("nameField").hidden = m !== "signup";
  $("authSubmit").textContent = m === "signup" ? "Create Account" : "Sign In";
  $("authError").hidden = true;
}
function authError(msg) { const e = $("authError"); e.textContent = msg; e.hidden = false; }

async function handleAuth(e) {
  e.preventDefault();
  const email = $("authEmail").value.trim().toLowerCase();
  const password = $("authPassword").value;
  const name = $("authName").value.trim();
  if (!email.includes("@")) return authError("Please enter a valid email address.");
  if (password.length < 6) return authError("Password must be at least 6 characters.");
  try {
    $("authSubmit").disabled = true;
    if (USE_FIREBASE && fb) {
      if (authMode === "signup") {
        const cred = await fb.createUserWithEmailAndPassword(fb.auth, email, password);
        if (name) await fb.updateProfile(cred.user, { displayName: name });
        state.user = { uid: cred.user.uid, email, displayName: name };
      } else {
        const cred = await fb.signInWithEmailAndPassword(fb.auth, email, password);
        state.user = { uid: cred.user.uid, email: cred.user.email, displayName: cred.user.displayName || "" };
      }
    } else {
      const users = DemoDB.users();
      if (authMode === "signup") {
        if (users[email]) return authError("An account with this email already exists — try Sign In.");
        users[email] = { name: name || email.split("@")[0], passwordHash: hashPw(password), createdAt: Date.now() };
        DemoDB.saveUsers(users);
      } else {
        if (!users[email]) return authError("No demo account found for this email — create one with Sign Up, or use Demo Mode.");
        if (users[email].passwordHash !== hashPw(password)) return authError("Incorrect password.");
      }
      state.user = { uid: "demo-" + email, email, displayName: users[email].name || "" };
      SafeStorage.setItem("countapp_demo_session", email);
    }
    toast(authMode === "signup" ? "🎉 Account created — welcome!" : "👋 Welcome back!");
    showApp();
  } catch (err) { authError(friendlyAuthError(err)); }
  finally { $("authSubmit").disabled = false; }
}
async function handleGoogle() {
  try {
    if (USE_FIREBASE && fb) {
      const cred = await fb.signInWithPopup(fb.auth, new fb.GoogleAuthProvider());
      state.user = { uid: cred.user.uid, email: cred.user.email, displayName: cred.user.displayName || "" };
    } else {
      const email = "google.user@gmail.com";
      const users = DemoDB.users();
      if (!users[email]) { users[email] = { name: "Google User", passwordHash: hashPw("google-demo"), createdAt: Date.now() }; DemoDB.saveUsers(users); }
      state.user = { uid: "demo-" + email, email, displayName: "Google User" };
      SafeStorage.setItem("countapp_demo_session", email);
      toast("Demo Google sign-in (add Firebase keys for real Google login)");
    }
    showApp();
  } catch (err) { authError(friendlyAuthError(err)); }
}
async function handleForgot() {
  const email = $("authEmail").value.trim();
  if (!email.includes("@")) return authError("Type your email above first, then tap Forgot password.");
  if (USE_FIREBASE && fb) {
    try { await fb.sendPasswordResetEmail(fb.auth, email); toast("Password reset email sent 📧"); }
    catch (err) { authError(friendlyAuthError(err)); }
  } else toast("Demo mode: password resets need Firebase.");
}
function friendlyAuthError(err) {
  const map = {
    "auth/email-already-in-use": "This email is already registered — try Sign In.",
    "auth/invalid-credential": "Wrong email or password.",
    "auth/user-not-found": "No account found for this email.",
    "auth/weak-password": "Password is too weak — use at least 6 characters.",
    "auth/popup-closed-by-user": "Google sign-in was cancelled.",
    "auth/operation-not-allowed": "Enable this sign-in provider in Firebase Authentication settings.",
  };
  return map[err?.code] || (err?.message ? err.message.replace(/^Firebase: /, "") : "Something went wrong. Please try again.");
}
async function signOut() {
  if (USE_FIREBASE && fb) { try { await fb.signOut(fb.auth); } catch {} }
  SafeStorage.removeItem("countapp_demo_session");
  showAuth(); toast("Signed out. See you soon 👋");
}
function demoSignIn(email, name) {
  const users = DemoDB.users();
  if (!users[email]) { users[email] = { name, passwordHash: hashPw("demo1234"), createdAt: Date.now() }; DemoDB.saveUsers(users); }
  state.user = { uid: "demo-" + email, email, displayName: users[email].name || name };
  SafeStorage.setItem("countapp_demo_session", email);
}

/* ---------------- Events ---------------- */
$("themeToggle").addEventListener("click", toggleTheme);
$("themeToggleAuth").addEventListener("click", toggleTheme);
applyTheme(document.documentElement.dataset.theme || "dark");
$("tabSignIn").addEventListener("click", () => setAuthMode("signin"));
$("tabSignUp").addEventListener("click", () => setAuthMode("signup"));
$("authForm").addEventListener("submit", handleAuth);
$("googleBtn").addEventListener("click", handleGoogle);
$("forgotBtn").addEventListener("click", handleForgot);
$("signOutBtn").addEventListener("click", signOut);
$("signOutBtn2").addEventListener("click", signOut);
$("demoBtn").addEventListener("click", () => {
  demoSignIn("demo@countapp.local", "Demo User");
  toast("Demo mode — dhikr saves in this browser only");
  showApp();
});

$("beadBtn").addEventListener("click", increment);
$("decBtn").addEventListener("click", decrement);
$("resetBtn").addEventListener("click", resetRound);
$("resetAllBtn").addEventListener("click", resetAll);
document.addEventListener("keydown", (e) => {
  if ($("appView").hidden) return;
  if (e.code === "Space" && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || "")) { e.preventDefault(); increment(); }
});
$("dhikrChips").addEventListener("click", (e) => {
  const chip = e.target.closest("[data-select]"); if (chip) selectCounter(chip.dataset.select);
});
$("targetChips").addEventListener("click", (e) => {
  const chip = e.target.closest("[data-target]"); if (chip) setTarget(Number(chip.dataset.target));
});
$("soundToggle").checked = SafeStorage.getItem("tasbeeh_sound") !== "0";
$("vibToggle").checked = SafeStorage.getItem("tasbeeh_vib") !== "0";
$("soundToggle").addEventListener("change", (e) => SafeStorage.setItem("tasbeeh_sound", e.target.checked ? "1" : "0"));
$("vibToggle").addEventListener("change", (e) => SafeStorage.setItem("tasbeeh_vib", e.target.checked ? "1" : "0"));

// list: tap card = select (but not its buttons), mini-buttons act directly
$("countersList").addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-act]");
  const card = e.target.closest("[data-select-card]");
  if (btn) {
    e.stopPropagation();
    const { act, id } = btn.dataset;
    const counter = state.counters.find((c) => c.id === id);
    if (act === "inc" && counter) {
      state.selectedId = id;
      let { count, rounds, total, target } = counter;
      count += 1; total += 1; buzz(12); beep(980, 0.045);
      if (count >= target) { count = 0; rounds += 1; roundCompleteFx(); }
      await dbUpdateCounter(id, { count, rounds, total });
      if (!USE_FIREBASE) render(); else { counter.count = count; counter.rounds = rounds; counter.total = total; render(); }
    }
    if (act === "delete" && counter && confirm(`Delete “${counter.title}”?`)) { await dbDeleteCounter(id); toast("Deleted 🗑"); }
    if (act === "rename") {
      if (state.editingId === id) {
        const v = document.querySelector(`[data-edit="${id}"]`)?.value.trim();
        if (v && counter && v !== counter.title) await dbUpdateCounter(id, { title: v });
        state.editingId = null;
      } else state.editingId = id;
      render();
    }
    return;
  }
  if (card) selectCounter(card.dataset.selectCard);
});
$("countersList").addEventListener("keydown", (e) => {
  const card = e.target.closest("[data-select-card]");
  if (card && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); selectCounter(card.dataset.selectCard); }
});

$("addForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const title = $("newTitle").value.trim(); if (!title) return;
  const counter = await dbAddCounter({
    title,
    arabic: $("newArabic").value.trim(),
    meaning: $("newMeaning").value.trim(),
    target: Number($("newTarget").value) || 99,
  });
  state.selectedId = counter.id;
  $("newTitle").value = ""; $("newArabic").value = ""; $("newMeaning").value = "";
  if (!USE_FIREBASE) render();
  toast(`📿 “${title}” added — tap the bead to start!`);
});

/* ---------------- Boot ---------------- */
(async function boot() {
  updateTasbeehBeads(0);
  $("modeBadge").textContent = USE_FIREBASE ? "☁️ Firebase connected" : "Demo mode until Firebase keys are added";
  if (USE_FIREBASE) {
    try {
      await loadFirebase();
      fb.onAuthStateChanged(fb.auth, (u) => {
        if (u) { state.user = { uid: u.uid, email: u.email, displayName: u.displayName || "" }; showApp(); }
        else showAuth();
      });
      return;
    } catch (err) {
      console.error("Firebase failed to load, falling back to demo:", err);
      toast("Firebase load failed — running in Demo Mode", true);
    }
  }
  const saved = SafeStorage.getItem("countapp_demo_session");
  if (saved && DemoDB.users()[saved]) {
    state.user = { uid: "demo-" + saved, email: saved, displayName: DemoDB.users()[saved].name || "" };
    showApp();
  } else showAuth();
})();
