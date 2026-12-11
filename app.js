// =====================================================
// 羽球團賽季管理系統 app.js
// 步驟 4：畫面框架、分頁切換、管理員登入、成員管理
// 步驟 5：場次（標題、日期）、出席勾選、智慧分組、各場地分開排賽、輸入比分
//        頭像（上傳照片或文字頭像）、今日上場次數徽章、響應式版面
// =====================================================

// ---------- 1. 載入 Firebase ----------
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getFirestore, collection, addDoc, updateDoc, deleteDoc, doc,
  onSnapshot, query, orderBy, where, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import {
  getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyCN_m4GOq1x_UGmUU60kjHDz1HlWOfaAYI",
  authDomain: "badminton-season.firebaseapp.com",
  projectId: "badminton-season",
  storageBucket: "badminton-season.firebasestorage.app",
  messagingSenderId: "122101458278",
  appId: "1:122101458278:web:7fe91a032e5fa9b9eb94a7"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

// ---------- 2. 小工具 ----------
// $ 是「用 id 找元素」的簡寫，少打很多字
const $ = (id) => document.getElementById(id);

const COURT_NAMES = ["A", "B"];
const weekday = ["日", "一", "二", "三", "四", "五", "六"];

// 今天的日期字串，例如 "2026-12-11"（用使用者裝置的當地時間）
function todayStr() {
  return new Date().toLocaleDateString("sv-SE");
}

// "2026-12-11" → "12/11 週四"
function dateLabel(dateString) {
  const [y, m, d] = dateString.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return `${m}/${d} 週${weekday[dt.getDay()]}`;
}

// ---------- 3. 全站共用的資料 ----------
const state = {
  members: [],          // 所有成員（包含已刪除的）
  user: null,           // 目前登入的管理員，沒登入就是 null
  sessions: [],         // 所有場次
  currentId: null,      // 目前正在看的場次 ID
  pinned: false,        // 使用者是否手動選了某個場次
  matches: [],          // 目前場次的所有比賽
  mode: "view",         // "view" 看比賽、"new" 新增場次、"edit" 編輯場次
  selected: new Set()   // 出席勾選畫面中，目前被選取的人
};

function currentSession() {
  return state.sessions.find((s) => s.id === state.currentId) || null;
}

// ---------- 4. 前台：分頁切換 ----------
const viewTitles = { today: "今日", rank: "排行榜", analysis: "個人分析", report: "AI 戰報" };

document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    const name = btn.dataset.view;
    document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b === btn));
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("hidden", v.id !== "view-" + name));
    $("pageTitle").textContent = viewTitles[name];
    $("pageSub").textContent = name === "today" ? todaySub() : dateLabel(todayStr());
  });
});

// ---------- 5. 後台：分段切換（成員／賽季／AI 設定） ----------
document.querySelectorAll(".seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const name = btn.dataset.admin;
    document.querySelectorAll(".seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
    document.querySelectorAll(".admin-view").forEach((v) => v.classList.toggle("hidden", v.id !== "admin-" + name));
  });
});

// ---------- 6. 齒輪按鈕：已登入就進後台，沒登入就跳出登入視窗 ----------
$("gearBtn").addEventListener("click", () => {
  if (state.user) {
    showAdmin(true);
  } else {
    $("loginModal").classList.remove("hidden");
    $("email").focus();
  }
});

$("cancelLoginBtn").addEventListener("click", () => {
  $("loginModal").classList.add("hidden");
  $("loginMsg").textContent = "";
});

$("backBtn").addEventListener("click", () => showAdmin(false));

function showAdmin(show) {
  $("adminApp").classList.toggle("hidden", !show);
  $("frontApp").classList.toggle("hidden", show);
}

// ---------- 7. 登入／登出 ----------
async function doLogin() {
  const email = $("email").value.trim();
  const password = $("password").value;
  if (!email || !password) {
    $("loginMsg").textContent = "請輸入 Email 和密碼";
    return;
  }
  try {
    await signInWithEmailAndPassword(auth, email, password);
    $("loginModal").classList.add("hidden");
    $("password").value = "";
    $("loginMsg").textContent = "";
    showAdmin(true);
  } catch (err) {
    $("loginMsg").textContent = "登入失敗，請確認帳號密碼";
    console.error(err.code);
  }
}

$("loginBtn").addEventListener("click", doLogin);
$("password").addEventListener("keydown", (e) => {
  if (e.key === "Enter") doLogin();
});

$("logoutBtn").addEventListener("click", async () => {
  await signOut(auth);
  showAdmin(false);
});

onAuthStateChanged(auth, (user) => {
  state.user = user;
  $("adminEmail").textContent = user ? user.email : "";
  if (!user) showAdmin(false);
  renderToday();
});

// =====================================================
// 頭像
// =====================================================

// 沒有照片的人，用 ID 算出一個固定的底色（同一個人每次都是同一個顏色）
const AVATAR_COLORS = ["#7F77DD", "#D4537E", "#1D9E75", "#378ADD", "#D85A30", "#BA7517", "#639922", "#534AB7", "#993C1D", "#0F6E56"];

function colorOf(id) {
  let sum = 0;
  for (const ch of id) sum += ch.charCodeAt(0);
  return AVATAR_COLORS[sum % AVATAR_COLORS.length];
}

function memberOf(id) {
  return state.members.find((m) => m.id === id);
}

function nameOf(id) {
  const m = memberOf(id);
  return m ? m.name : "（已刪除）";
}

// 產生一個頭像元素；badge 是右下角的數字（不需要就傳 null）
function avatarEl(id, size = 32, badge = null) {
  const m = memberOf(id);
  const el = document.createElement("span");
  el.className = "avatar";
  el.style.width = el.style.height = size + "px";
  el.style.fontSize = Math.round(size * 0.42) + "px";

  if (m && m.photo) {
    const img = document.createElement("img");
    img.src = m.photo;
    img.alt = m.name;
    el.appendChild(img);
  } else {
    el.style.background = colorOf(id);
    el.textContent = m ? Array.from(m.name)[0].toUpperCase() : "?";
  }

  if (badge !== null) {
    const b = document.createElement("span");
    b.className = "badge mono";
    b.textContent = badge;
    el.appendChild(b);
  }
  return el;
}

// 把使用者選的照片：裁成正方形 → 縮成 128×128 → 壓縮成 JPEG 文字
function resizeImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const size = 128;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      const side = Math.min(img.width, img.height);
      const sx = (img.width - side) / 2;
      const sy = (img.height - side) / 2;
      canvas.getContext("2d").drawImage(img, sx, sy, side, side, 0, 0, size, size);
      URL.revokeObjectURL(img.src);
      resolve(canvas.toDataURL("image/jpeg", 0.8));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

// =====================================================
// 後台：成員管理
// =====================================================

const membersQuery = query(collection(db, "members"), orderBy("createdAt"));

onSnapshot(membersQuery, (snapshot) => {
  state.members = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
  renderAdminMembers();
  renderToday();
});

function activeMembers() {
  return state.members.filter((m) => m.active);
}

async function addMember() {
  const input = $("newName");
  const name = input.value.trim();
  if (name === "") return;
  if (activeMembers().some((m) => m.name === name)) {
    alert(`「${name}」已經在名單裡了`);
    return;
  }
  try {
    await addDoc(collection(db, "members"), {
      name: name,
      active: true,
      createdAt: serverTimestamp()
    });
    input.value = "";
    input.focus();
  } catch (err) {
    alert("新增失敗：" + err.code);
  }
}

$("addBtn").addEventListener("click", addMember);
$("newName").addEventListener("keydown", (e) => {
  if (e.key === "Enter") addMember();
});

async function renameMember(id, newName) {
  newName = newName.trim();
  if (newName === "") return;
  try {
    await updateDoc(doc(db, "members", id), { name: newName });
  } catch (err) {
    alert("修改失敗：" + err.code);
  }
}

async function removeMember(id, name) {
  if (!confirm(`確定要刪除「${name}」嗎？\n（過去的比賽紀錄會保留）`)) return;
  try {
    await updateDoc(doc(db, "members", id), { active: false });
  } catch (err) {
    alert("刪除失敗：" + err.code);
  }
}

// 上傳頭像：用一個隱藏的檔案選擇框
const photoInput = document.createElement("input");
photoInput.type = "file";
photoInput.accept = "image/*";
let photoTargetId = null;

photoInput.addEventListener("change", async () => {
  const file = photoInput.files[0];
  photoInput.value = "";
  if (!file || !photoTargetId) return;
  try {
    const dataUrl = await resizeImage(file);
    await updateDoc(doc(db, "members", photoTargetId), { photo: dataUrl });
  } catch (err) {
    alert("頭像上傳失敗：" + (err.code || err));
  }
});

function renderAdminMembers() {
  const list = $("memberList");
  const members = activeMembers();
  list.innerHTML = "";

  if (members.length === 0) {
    list.innerHTML = '<p class="hint">還沒有成員，從上方新增第一位吧</p>';
  }

  members.forEach((m) => {
    const row = document.createElement("div");
    row.className = "list-row";

    const left = document.createElement("div");
    left.className = "who";
    const av = avatarEl(m.id, 38);
    av.classList.add("clickable");
    av.title = "點一下更換頭像";
    av.addEventListener("click", () => {
      photoTargetId = m.id;
      photoInput.click();
    });
    const nameSpan = document.createElement("span");
    nameSpan.textContent = m.name;
    left.append(av, nameSpan);

    const actions = document.createElement("div");
    actions.className = "actions";

    const editBtn = document.createElement("button");
    editBtn.className = "icon-btn";
    editBtn.innerHTML = '<i class="ti ti-edit"></i>';
    editBtn.setAttribute("aria-label", "編輯");
    editBtn.addEventListener("click", () => startEdit(row, m));

    const delBtn = document.createElement("button");
    delBtn.className = "icon-btn del";
    delBtn.innerHTML = '<i class="ti ti-trash"></i>';
    delBtn.setAttribute("aria-label", "刪除");
    delBtn.addEventListener("click", () => removeMember(m.id, m.name));

    actions.append(editBtn, delBtn);
    row.append(left, actions);
    list.appendChild(row);
  });

  $("memberCount").textContent = members.length;
}

function startEdit(row, member) {
  row.innerHTML = "";
  const input = document.createElement("input");
  input.value = member.name;
  input.maxLength = 20;

  const saveBtn = document.createElement("button");
  saveBtn.className = "btn primary";
  saveBtn.textContent = "儲存";
  saveBtn.addEventListener("click", () => renameMember(member.id, input.value));

  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") renameMember(member.id, input.value);
    if (e.key === "Escape") renderAdminMembers();
  });

  row.append(input, saveBtn);
  input.focus();
}

// =====================================================
// 場次
// =====================================================

// ---------- 場次：即時監聽 ----------
onSnapshot(collection(db, "sessions"), (snap) => {
  state.sessions = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((s) => s.title)                      // 舊版測試資料沒有標題，略過
    .sort((a, b) => (b.date.localeCompare(a.date)) || (b.seq - a.seq));

  // 沒有手動選過場次的話，自動顯示最新的一場
  if (!state.pinned || !currentSession()) {
    selectSession(state.sessions.length ? state.sessions[0].id : null, false);
  }
  if (state.mode === "view" && state.sessions.length === 0) state.mode = "new";
  renderToday();
});

// ---------- 場次：切換，並重新監聽這個場次的比賽 ----------
let unsubscribeMatches = null;

function selectSession(id, pinned) {
  if (pinned !== undefined) state.pinned = pinned;
  if (id === state.currentId) return;
  state.currentId = id;
  state.matches = [];
  if (unsubscribeMatches) unsubscribeMatches();
  unsubscribeMatches = null;
  if (!id) return;

  unsubscribeMatches = onSnapshot(
    query(collection(db, "matches"), where("sessionId", "==", id)),
    (snap) => {
      state.matches = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => a.seq - b.seq);
      renderToday();
    }
  );
}

$("sessionSelect").addEventListener("change", (e) => {
  const v = e.target.value;
  if (v === "__new") {
    openForm("new");
  } else {
    state.mode = "view";
    selectSession(v, true);
    renderToday();
  }
});

// ---------- 場次：新增／編輯表單 ----------
function defaultTitle(dateString) {
  return `${dateLabel(dateString)}例行賽`;
}

let titleTouched = false;   // 使用者是否自己改過標題

// 一打開網頁，先把表單填好今天的日期和預設標題
$("sessionDate").value = todayStr();
$("sessionTitle").value = defaultTitle(todayStr());

function openForm(mode) {
  state.mode = mode;
  const s = currentSession();
  if (mode === "edit" && s) {
    $("sessionDate").value = s.date;
    $("sessionTitle").value = s.title;
    state.selected = new Set(s.attendees);
    titleTouched = true;
  } else {
    const d = todayStr();
    $("sessionDate").value = d;
    $("sessionTitle").value = defaultTitle(d);
    state.selected = new Set();
    titleTouched = false;
  }
  renderToday();
}

$("sessionDate").addEventListener("change", () => {
  if (!titleTouched && $("sessionDate").value) {
    $("sessionTitle").value = defaultTitle($("sessionDate").value);
  }
});
$("sessionTitle").addEventListener("input", () => { titleTouched = true; });

$("editAttendBtn").addEventListener("click", () => openForm("edit"));

$("cancelEditBtn").addEventListener("click", () => {
  state.mode = state.sessions.length ? "view" : "new";
  renderToday();
});

$("startBtn").addEventListener("click", async () => {
  const date = $("sessionDate").value;
  const title = $("sessionTitle").value.trim() || defaultTitle(date);
  const attendees = [...state.selected];

  if (!date) {
    alert("請選擇日期");
    return;
  }
  if (attendees.length < 4) {
    alert("至少需要 4 人才能開始");
    return;
  }

  try {
    if (state.mode === "edit" && currentSession()) {
      await updateDoc(doc(db, "sessions", state.currentId), {
        date, title, attendees, updatedAt: serverTimestamp()
      });
      state.mode = "view";
      renderToday();
    } else {
      const ref = await addDoc(collection(db, "sessions"), {
        date, title, attendees,
        seq: Date.now(),
        createdAt: serverTimestamp()
      });
      state.mode = "view";
      selectSession(ref.id, true);
      // 新場次：所有場地各排第一場
      const courts = COURT_NAMES.slice(0, courtCount(attendees.length));
      await scheduleNext(courts, { id: ref.id, date, attendees });
    }
  } catch (err) {
    alert("儲存失敗：" + err.code);
  }
});

// =====================================================
// 智慧分組
// =====================================================

// 依出席人數決定場地數：4～9 人 1 個場地，10 人以上 2 個場地
function courtCount(n) {
  if (n < 4) return 0;
  return n >= 10 ? 2 : 1;
}

// 兩個人的搭檔代號：A 和 B、B 和 A 都會變成同一個代號
function pairKey(a, b) {
  return [a, b].sort().join("|");
}

// 洗牌：把陣列順序打亂（Fisher-Yates 洗牌法）
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function isFinished(m) {
  return m.scoreA !== null && m.scoreA !== undefined;
}

// 統計目前場次每個人的上場次數、搭檔次數、勝場
function sessionStats() {
  const plays = {};
  const partners = {};
  const wins = {};
  state.matches.forEach((m) => {
    [...m.teamA, ...m.teamB].forEach((id) => {
      plays[id] = (plays[id] || 0) + 1;
    });
    [m.teamA, m.teamB].forEach((t) => {
      const k = pairKey(t[0], t[1]);
      partners[k] = (partners[k] || 0) + 1;
    });
    if (isFinished(m)) {
      const winner = m.scoreA > m.scoreB ? m.teamA : m.teamB;
      winner.forEach((id) => { wins[id] = (wins[id] || 0) + 1; });
    }
  });
  return { plays, partners, wins };
}

// 挑 4 個人：上場次數少的優先，次數一樣就隨機
function pickFour(available, plays) {
  return shuffle(available)
    .sort((a, b) => (plays[a] || 0) - (plays[b] || 0))
    .slice(0, 4);
}

// 4 個人有 3 種分隊方式，選「搭檔過最少次」的那一種
function bestPairing(four, partners) {
  const [p, q, r, s] = four;
  const options = shuffle([
    [[p, q], [r, s]],
    [[p, r], [q, s]],
    [[p, s], [q, r]]
  ]);
  let best = null;
  let bestCost = Infinity;
  options.forEach(([t1, t2]) => {
    const cost = (partners[pairKey(...t1)] || 0) + (partners[pairKey(...t2)] || 0);
    if (cost < bestCost) {
      bestCost = cost;
      best = [t1, t2];
    }
  });
  return best;
}

// 幫指定的場地排下一場
// courts：要排的場地，例如 ["A"]；session：預設是目前場次
async function scheduleNext(courts, session = currentSession()) {
  if (!session) return;
  const unfinished = state.matches.filter((m) => !isFinished(m));
  const busy = new Set(unfinished.flatMap((m) => [...m.teamA, ...m.teamB]));
  const freeCourts = courts.filter((c) => !unfinished.some((m) => m.court === c));

  const { plays, partners } = sessionStats();
  let available = session.attendees.filter((id) => !busy.has(id));
  const newMatches = [];

  for (const court of freeCourts) {
    if (available.length < 4) break;
    const four = pickFour(available, plays);
    const [teamA, teamB] = bestPairing(four, partners);
    newMatches.push({ court, teamA, teamB });

    // 更新暫存統計，讓下一個場地也考慮到剛剛排的人
    four.forEach((id) => { plays[id] = (plays[id] || 0) + 1; });
    partners[pairKey(...teamA)] = (partners[pairKey(...teamA)] || 0) + 1;
    partners[pairKey(...teamB)] = (partners[pairKey(...teamB)] || 0) + 1;
    available = available.filter((id) => !four.includes(id));
  }

  if (newMatches.length === 0) {
    alert("目前可上場的人數不足 4 人，請等另一場打完");
    return;
  }

  try {
    for (let i = 0; i < newMatches.length; i++) {
      await addDoc(collection(db, "matches"), {
        sessionId: session.id,
        date: session.date,
        court: newMatches[i].court,
        teamA: newMatches[i].teamA,
        teamB: newMatches[i].teamB,
        scoreA: null,
        scoreB: null,
        seq: Date.now() + i,
        createdAt: serverTimestamp()
      });
    }
  } catch (err) {
    alert("分組失敗：" + err.code);
  }
}

// =====================================================
// 比分
// =====================================================

async function saveScore(matchId, inputA, inputB, msgEl) {
  const a = parseInt(inputA.value, 10);
  const b = parseInt(inputB.value, 10);
  if (isNaN(a) || isNaN(b) || a < 0 || b < 0) {
    msgEl.textContent = "請輸入兩隊的分數";
    return;
  }
  if (a === b) {
    msgEl.textContent = "比分不能相同";
    return;
  }
  try {
    await updateDoc(doc(db, "matches", matchId), {
      scoreA: a,
      scoreB: b,
      finishedAt: serverTimestamp()
    });
  } catch (err) {
    msgEl.textContent = "儲存失敗：" + err.code;
  }
}

// 管理員可以取消還沒打的比賽（例如分錯組）
async function cancelMatch(matchId) {
  if (!confirm("確定要取消這場比賽嗎？")) return;
  try {
    await deleteDoc(doc(db, "matches", matchId));
  } catch (err) {
    alert("取消失敗：" + err.code);
  }
}

// =====================================================
// 畫面：今日頁
// =====================================================

function todaySub() {
  const s = currentSession();
  if (state.mode !== "view" || !s) return dateLabel(todayStr());
  const c = courtCount(s.attendees.length);
  return `${dateLabel(s.date)} · 出席 ${s.attendees.length} 人 · ${c} 個場地`;
}

function renderToday() {
  renderSessionSelect();
  const showForm = state.mode !== "view" || !currentSession();
  $("todaySetup").classList.toggle("hidden", !showForm);
  $("todayLive").classList.toggle("hidden", showForm);
  if (showForm) renderSetup();
  else renderLive();

  if (!$("view-today").classList.contains("hidden")) {
    $("pageSub").textContent = todaySub();
  }
}

// 場次下拉選單
function renderSessionSelect() {
  const sel = $("sessionSelect");
  sel.innerHTML = "";
  state.sessions.forEach((s) => {
    const opt = document.createElement("option");
    opt.value = s.id;
    opt.textContent = s.title;
    sel.appendChild(opt);
  });
  const add = document.createElement("option");
  add.value = "__new";
  add.textContent = "＋ 新增場次";
  sel.appendChild(add);
  sel.value = state.mode === "new" || !state.currentId ? "__new" : state.currentId;
}

// 出席勾選表單
function renderSetup() {
  const editing = state.mode === "edit";
  $("formTitle").textContent = editing ? "編輯場次" : "新增場次";
  $("startBtn").textContent = editing ? "儲存" : "開始比賽";
  $("cancelEditBtn").classList.toggle("hidden", !(editing || state.sessions.length));

  const box = $("attendChips");
  box.innerHTML = "";
  activeMembers().forEach((m) => {
    const item = document.createElement("button");
    item.className = "pick" + (state.selected.has(m.id) ? " on" : "");
    const name = document.createElement("span");
    name.className = "pick-name";
    name.textContent = m.name;
    item.append(avatarEl(m.id, 46), name);
    item.addEventListener("click", () => {
      if (state.selected.has(m.id)) state.selected.delete(m.id);
      else state.selected.add(m.id);
      renderSetup();
    });
    box.appendChild(item);
  });

  const n = state.selected.size;
  const c = courtCount(n);
  $("selCount").textContent = n;
  $("courtInfo").textContent = c === 0 ? "至少需要 4 人" : `使用 ${c} 個場地`;
}

// 一位球員：頭像（含上場次數）＋名字
function playerEl(id, plays, alignRight = false) {
  const row = document.createElement("div");
  row.className = "player" + (alignRight ? " right" : "");
  const name = document.createElement("span");
  name.textContent = nameOf(id);
  row.append(avatarEl(id, 34, plays[id] || 0), name);
  return row;
}

function renderLive() {
  const s = currentSession();
  const courts = COURT_NAMES.slice(0, courtCount(s.attendees.length));
  const { plays, wins } = sessionStats();
  const unfinished = state.matches.filter((m) => !isFinished(m));
  const busy = new Set(unfinished.flatMap((m) => [...m.teamA, ...m.teamB]));

  // --- 場地卡片 ---
  const courtsBox = $("courts");
  courtsBox.innerHTML = "";
  courtsBox.classList.toggle("two", courts.length === 2);

  courts.forEach((court) => {
    const courtMatches = state.matches.filter((m) => m.court === court);
    const current = courtMatches.find((m) => !isFinished(m));
    const card = document.createElement("div");
    card.className = "court-card";

    // 這個場地沒有進行中的比賽：顯示上一場結果＋「排下一場」按鈕
    if (!current) {
      const last = courtMatches[courtMatches.length - 1];
      const head = document.createElement("div");
      head.className = "court-head";
      const l = document.createElement("span");
      l.textContent = last ? `${court} 場 · 第 ${courtMatches.length} 場打完` : `${court} 場`;
      const r = document.createElement("span");
      r.className = "mono";
      r.textContent = last ? `${last.scoreA}:${last.scoreB}` : "";
      head.append(l, r);

      const btn = document.createElement("button");
      btn.className = "btn primary block";
      btn.innerHTML = `<i class="ti ti-player-play"></i> 排 ${court} 場下一場`;
      btn.addEventListener("click", () => scheduleNext([court]));

      card.append(head, btn);
      courtsBox.appendChild(card);
      return;
    }

    const no = courtMatches.indexOf(current) + 1;
    card.innerHTML = `
      <div class="court-head"><span>${court} 場 · 第 ${no} 場</span><span class="live-dot">● LIVE</span></div>
      <div class="court-body">
        <div class="team"></div>
        <div class="score-box">
          <input type="number" inputmode="numeric" min="0" max="99" placeholder="0" aria-label="左隊分數">
          <span>:</span>
          <input type="number" inputmode="numeric" min="0" max="99" placeholder="0" aria-label="右隊分數">
        </div>
        <div class="team right"></div>
      </div>
      <div class="court-foot">
        <p class="error"></p>
        <button class="btn small cancel hidden">取消</button>
        <button class="btn primary small save">完成</button>
      </div>`;

    const [teamAEl, teamBEl] = card.querySelectorAll(".team");
    current.teamA.forEach((id) => teamAEl.appendChild(playerEl(id, plays)));
    current.teamB.forEach((id) => teamBEl.appendChild(playerEl(id, plays, true)));

    const [inA, inB] = card.querySelectorAll("input");
    const msg = card.querySelector(".error");
    card.querySelector(".save").addEventListener("click", () => saveScore(current.id, inA, inB, msg));
    [inA, inB].forEach((el) => el.addEventListener("input", () => { msg.textContent = ""; }));

    if (state.user) {
      const cancelBtn = card.querySelector(".cancel");
      cancelBtn.classList.remove("hidden");
      cancelBtn.addEventListener("click", () => cancelMatch(current.id));
    }
    courtsBox.appendChild(card);
  });

  // --- 休息中 ---
  const restBox = $("restList");
  restBox.innerHTML = "";
  const resting = s.attendees
    .filter((id) => !busy.has(id))
    .sort((a, b) => (plays[a] || 0) - (plays[b] || 0));
  $("restCard").classList.toggle("hidden", resting.length === 0);
  resting.forEach((id) => {
    const item = document.createElement("div");
    item.className = "rest-item";
    const name = document.createElement("span");
    name.textContent = nameOf(id);
    item.append(avatarEl(id, 40, plays[id] || 0), name);
    restBox.appendChild(item);
  });

  // --- 上場次數摘要 ---
  const counts = s.attendees.map((id) => plays[id] || 0);
  $("playSummary").textContent = state.matches.length
    ? `上場次數：最少 ${Math.min(...counts)} 場、最多 ${Math.max(...counts)} 場`
    : "";

  // --- 即時排行 ---
  const rankBox = $("tonightRank");
  rankBox.innerHTML = "";
  const ranked = [...s.attendees].sort((a, b) =>
    (wins[b] || 0) - (wins[a] || 0) || (plays[a] || 0) - (plays[b] || 0)
  );
  ranked.forEach((id, i) => {
    const row = document.createElement("div");
    row.className = "rank-row";
    const left = document.createElement("span");
    left.className = "who";
    const rk = document.createElement("span");
    rk.className = "rk mono";
    rk.textContent = i + 1;
    const name = document.createElement("span");
    name.textContent = nameOf(id);
    left.append(rk, avatarEl(id, 24), name);
    const right = document.createElement("span");
    right.className = "mono muted";
    right.textContent = `${wins[id] || 0} 勝 / ${plays[id] || 0} 場`;
    row.append(left, right);
    rankBox.appendChild(row);
  });

  // --- 已完成 ---
  const doneBox = $("doneList");
  doneBox.innerHTML = "";
  const done = state.matches.filter(isFinished).reverse();
  $("doneCard").classList.toggle("hidden", done.length === 0);
  done.forEach((m) => {
    const aWin = m.scoreA > m.scoreB;
    const row = document.createElement("div");
    row.className = "done-row";
    const tag = document.createElement("span");
    tag.className = "tag";
    tag.textContent = `${m.court} 場`;
    const ta = document.createElement("span");
    ta.textContent = m.teamA.map(nameOf).join("、");
    if (aWin) ta.classList.add("win");
    const sc = document.createElement("span");
    sc.className = "sc mono";
    sc.textContent = `${m.scoreA}:${m.scoreB}`;
    const tb = document.createElement("span");
    tb.className = "r";
    tb.textContent = m.teamB.map(nameOf).join("、");
    if (!aWin) tb.classList.add("win");
    row.append(tag, ta, sc, tb);
    doneBox.appendChild(row);
  });
}
