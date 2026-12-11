// =====================================================
// 羽球團賽季管理系統 app.js
// 步驟 4：畫面框架、分頁切換、管理員登入、成員管理
// =====================================================

// ---------- 1. 載入 Firebase ----------
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getFirestore, collection, addDoc, updateDoc, doc,
  onSnapshot, query, orderBy, serverTimestamp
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

// ---------- 3. 全站共用的資料 ----------
const state = {
  members: [],      // 所有成員（包含已刪除的）
  user: null        // 目前登入的管理員，沒登入就是 null
};

// ---------- 4. 前台：下方分頁切換 ----------
const viewTitles = { today: "今日", rank: "排行榜", analysis: "個人分析", report: "AI 戰報" };

document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    const name = btn.dataset.view;
    document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b === btn));
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("hidden", v.id !== "view-" + name));
    $("pageTitle").textContent = viewTitles[name];
  });
});

// 標題下方顯示今天日期，例如「12/11 週四」
const weekday = ["日", "一", "二", "三", "四", "五", "六"];
const now = new Date();
$("pageSub").textContent = `${now.getMonth() + 1}/${now.getDate()} 週${weekday[now.getDay()]}`;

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
// 在密碼框按 Enter 也能登入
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
});

// ---------- 8. 成員：即時監聽 ----------
const membersQuery = query(collection(db, "members"), orderBy("createdAt"));

onSnapshot(membersQuery, (snapshot) => {
  state.members = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
  renderAdminMembers();
  renderTodayMembers();
});

// 只取「還在團裡」的成員
function activeMembers() {
  return state.members.filter((m) => m.active);
}

// ---------- 9. 成員：新增 ----------
async function addMember() {
  const input = $("newName");
  const name = input.value.trim();
  if (name === "") return;

  // 檢查是否重複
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

// ---------- 10. 成員：編輯名字 ----------
async function renameMember(id, newName) {
  newName = newName.trim();
  if (newName === "") return;
  try {
    await updateDoc(doc(db, "members", id), { name: newName });
  } catch (err) {
    alert("修改失敗：" + err.code);
  }
}

// ---------- 11. 成員：刪除（其實是標記為不活躍） ----------
async function removeMember(id, name) {
  if (!confirm(`確定要刪除「${name}」嗎？\n（過去的比賽紀錄會保留）`)) return;
  try {
    await updateDoc(doc(db, "members", id), { active: false });
  } catch (err) {
    alert("刪除失敗：" + err.code);
  }
}

// ---------- 12. 畫面：後台成員清單 ----------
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

    const nameSpan = document.createElement("span");
    nameSpan.textContent = m.name;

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
    row.append(nameSpan, actions);
    list.appendChild(row);
  });

  $("memberCount").textContent = members.length;
}

// 按下編輯：把名字換成輸入框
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

// ---------- 13. 畫面：前台今日頁的成員圓鈕（步驟 5 會改成可點選） ----------
function renderTodayMembers() {
  const box = $("todayMembers");
  const members = activeMembers();
  box.innerHTML = "";
  members.forEach((m) => {
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.textContent = m.name;
    box.appendChild(chip);
  });
  $("todayMemberCount").textContent = members.length;
}
