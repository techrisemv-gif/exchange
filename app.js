import { firebaseConfig, ADMIN_EMAIL } from "./config.js";
import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, createUserWithEmailAndPassword, sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, collection, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, onSnapshot, query, where } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const CUR = [["USD","US Dollar"],["AED","UAE Dirham"],["AUD","Australian Dollar"],["CAD","Canadian Dollar"],["CHF","Swiss Franc"],["CNH","Offshore Chinese Renminbi"],["CNY","Yuan Renminbi"],["DKK","Danish Krone"],["EUR","Euro"],["GBP","Pound Sterling"],["HKD","Hong Kong Dollar"],["IDR","Indonesian Rupiah"],["INR","Indian Rupee"],["JPY","Japanese Yen"],["LKR","Sri Lankan Rupee"],["MYR","Malaysian Ringgit"],["NOK","Norwegian Krone"],["NZD","New Zealand Dollar"],["SAR","Saudi Riyal"],["SEK","Swedish Krona"],["SGD","Singapore Dollar"],["THB","Thai Baht"]];

const $ = i => document.getElementById(i);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const m2 = n => (+n || 0).toLocaleString("en-US", {minimumFractionDigits:2, maximumFractionDigits:2});
const fx = n => (+n || 0).toLocaleString("en-US", {maximumFractionDigits:4});
const pad = n => String(n).padStart(2, "0");
const ymd = d => d.getFullYear() + "-" + pad(d.getMonth()+1) + "-" + pad(d.getDate());
const today = () => ymd(new Date());
const say = (el, t, bad) => { $(el).textContent = t; $(el).classList.toggle("bad", !!bad); };
const show = v => ["vLogin","vNote","vApp"].forEach(x => $(x).hidden = x !== v);
function note(title, text){ $("nTitle").textContent = title; $("nText").textContent = text; show("vNote"); }

if (!firebaseConfig.apiKey) { note("Setup not finished", "The Firebase settings in config.js are still empty."); throw new Error("config"); }

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

let me = null, role = null, shopId = null, shop = null, started = false;
let rates = {}, bml = {}, txs = [], type = "sell", mode = "fx", unsubDay = null, unsubs = [];

/* ---------- sign in ---------- */
$("loginForm").addEventListener("submit", async e => {
  e.preventDefault(); $("lBtn").disabled = true; say("lMsg", "");
  try { await signInWithEmailAndPassword(auth, $("lEmail").value.trim(), $("lPass").value); }
  catch (err) { say("lMsg", "Wrong email or password.", true); }
  $("lBtn").disabled = false;
});
$("lForgot").addEventListener("click", async () => {
  const em = $("lEmail").value.trim();
  if (!em) { say("lMsg", "Type your email first.", true); return; }
  try { await sendPasswordResetEmail(auth, em); say("lMsg", "A reset link was sent to " + em + "."); }
  catch { say("lMsg", "Could not send the reset link.", true); }
});
const out = () => signOut(auth);
$("bOut").addEventListener("click", out); $("nOut").addEventListener("click", out);

onAuthStateChanged(auth, async u => {
  unsubs.forEach(f => f()); unsubs = []; if (unsubDay) unsubDay(); unsubDay = null; started = false;
  if (!u) { $("lPass").value = ""; show("vLogin"); return; }
  if (ADMIN_EMAIL && u.email && u.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) { role = "admin"; startAdmin(u); return; }
  try {
    const ud = await getDoc(doc(db, "users", u.uid));
    if (!ud.exists()) { note("No shop", "This account is not linked to a shop yet."); return; }
    me = { uid: u.uid, ...ud.data() }; role = me.role; shopId = me.shopId;
    unsubs.push(onSnapshot(doc(db, "shops", shopId), s => {
      shop = s.data() || {};
      if (shop.active !== true) { note(shop.name || "Shop", "The service for this shop is paused. Please contact Tech Rise."); started = false; return; }
      $("shopName").textContent = shop.name || "Shop";
      $("who").textContent = role === "owner" ? "Owner" : "Staff · " + (me.name || u.email);
      fillBmlDate();
      if (!started) { started = true; startShop(); }
    }, () => note("Can't load", "Could not open the shop. Check the internet and try again.")));
  } catch { note("Can't load", "Could not open your account. Check the internet and try again."); }
});

/* ---------- tabs ---------- */
let tabList = [], curTab = null;
function tabs(list){
  tabList = list.map(t => t[0]);
  $("nav").innerHTML = list.map(([id, t]) => `<button role="tab" data-t="${id}">${t}</button>`).join("");
  $("nav").onclick = e => { const b = e.target.closest("button"); if (b) open(b.dataset.t); };
  open(list[0][0]);
}
function open(t){
  curTab = t;
  document.querySelectorAll("#nav button").forEach(b => b.setAttribute("aria-selected", b.dataset.t === t));
  ["today","add","rates","reports","team","admin"].forEach(x => $("p-" + x).hidden = x !== t);
}

/* ---------- shop ---------- */
function startShop(){
  show("vApp");
  tabs(role === "owner"
    ? [["today","Today"],["add","Exchange"],["rates","Rates"],["reports","Reports"],["team","Team"]]
    : [["add","Exchange"],["today","Today"]]);
  unsubs.push(onSnapshot(collection(db, "shops", shopId, "rates"), s => { rates = {}; s.docs.forEach(d => rates[d.id] = d.data()); fillRates(); }));
  unsubs.push(onSnapshot(collection(db, "shops", shopId, "bml"), s => { bml = {}; s.docs.forEach(d => bml[d.id] = d.data()); fillBml(); }));
  if (role === "owner") { watchTeam(); $("cashBox").hidden = false; $("aProfRow").hidden = false; }
  watchDay();
}

/* rates page */
$("rList").innerHTML = '<div class="rrow h"><span>Currency</span><span>Buy (we pay)</span><span>Sell (we get)</span></div>' + CUR.map(([c, n]) =>
  `<div class="rrow"><span><span class="code">${c}</span><small>${n}</small></span><span><input id="rb-${c}" type="number" inputmode="decimal" step="any" min="0" aria-label="${c} buy"><span class="bml" id="bb-${c}"></span></span><span><input id="rs-${c}" type="number" inputmode="decimal" step="any" min="0" aria-label="${c} sell"><span class="bml" id="bs-${c}"></span></span></div>`).join("");
$("bList").innerHTML = '<div class="rrow h"><span>Currency</span><span>BML buy</span><span>BML sell</span></div>' + CUR.map(([c]) =>
  `<div class="rrow"><span class="code">${c}</span><input id="xb-${c}" type="number" inputmode="decimal" step="any" min="0" aria-label="${c} BML buy"><input id="xs-${c}" type="number" inputmode="decimal" step="any" min="0" aria-label="${c} BML sell"></div>`).join("");
$("aCur").innerHTML = CUR.map(([c, n]) => `<option value="${c}"${c === "USD" ? " selected" : ""}>${c} · ${n}</option>`).join("");
$("bDay").value = today();

const num = id => { const v = parseFloat($(id).value); return isNaN(v) ? null : v; };
const keep = (el, v) => { if (document.activeElement !== el) el.value = v ?? ""; };

function fillRates(){
  let last = 0;
  CUR.forEach(([c]) => { const r = rates[c] || {}; keep($("rb-" + c), r.buy); keep($("rs-" + c), r.sell); last = Math.max(last, r.ts || 0); });
  $("rUpd").textContent = last ? "Last saved " + new Date(last).toLocaleString("en-GB", {day:"2-digit", month:"short", hour:"2-digit", minute:"2-digit"}) : "No shop rates saved yet";
  setRate();
}
function fillBmlDate(){
  $("bmlDate").textContent = shop && shop.bmlDate ? new Date(shop.bmlDate + "T00:00").toLocaleDateString("en-GB", {day:"numeric", month:"short", year:"numeric"}) : "not added yet";
  if (shop && shop.bmlDate) keep($("bDay"), shop.bmlDate);
}
function fillBml(){
  CUR.forEach(([c]) => { const r = bml[c] || {};
    $("bb-" + c).textContent = r.buy != null ? "BML " + fx(r.buy) : ""; $("bs-" + c).textContent = r.sell != null ? "BML " + fx(r.sell) : "";
    keep($("xb-" + c), r.buy); keep($("xs-" + c), r.sell); });
  setRate();
}
$("rSave").addEventListener("click", async () => {
  $("rSave").disabled = true; let n = 0;
  try {
    const todo = CUR.map(([c]) => [c, num("rb-" + c), num("rs-" + c)]).filter(([c, b, s]) => { const o = rates[c] || {}; return b !== (o.buy ?? null) || s !== (o.sell ?? null); });
    for (const [c, b, s] of todo) { await setDoc(doc(db, "shops", shopId, "rates", c), {buy:b, sell:s, ts:Date.now()}); n++; }
    $("rUpd").textContent = n ? "Saved " + n + " rate" + (n > 1 ? "s" : "") : "No changes";
  } catch { $("rUpd").textContent = "Could not save the rates."; }
  $("rSave").disabled = false;
});
/* paste a whole list of BML rates: each line "CODE buy sell" (spaces, tabs or / between) */
function fillFromPaste(){
  const codes = new Set(CUR.map(c => c[0])), found = [];
  $("bPaste").value.split(/\r?\n/).forEach(line => {
    const code = (line.toUpperCase().match(/\b[A-Z]{3}\b/g) || []).find(c => codes.has(c));
    if (!code) return;
    const nums = (line.slice(line.toUpperCase().indexOf(code) + 3).match(/\d+(?:\.\d+)?/g) || []).map(Number);
    if (nums.length < 2) return;
    $("xb-" + code).value = nums[0]; $("xs-" + code).value = nums[1]; found.push(code);
  });
  if (!found.length) { say("bPasteMsg", "No rates found in the pasted text.", true); return; }
  say("bPasteMsg", "Found " + found.length + " currencies. Saving…");
  $("bSave").click();
}
$("bPaste").addEventListener("input", fillFromPaste);

$("bSave").addEventListener("click", async () => {
  $("bSave").disabled = true;
  try {
    const todo = CUR.map(([c]) => [c, num("xb-" + c), num("xs-" + c)]).filter(([c, b, s]) => { const o = bml[c] || {}; return b !== (o.buy ?? null) || s !== (o.sell ?? null); });
    for (const [c, b, s] of todo) await setDoc(doc(db, "shops", shopId, "bml", c), {buy:b, sell:s});
    await updateDoc(doc(db, "shops", shopId), {bmlDate: $("bDay").value || today()});
    say("bMsg", "BML rates saved"); say("bPasteMsg", ""); $("bPaste").value = "";
  } catch { say("bMsg", "Could not save the BML rates.", true); }
  $("bSave").disabled = false;
});

/* new exchange */
function setType(t){ type = t; $("tySell").setAttribute("aria-pressed", t === "sell"); $("tyBuy").setAttribute("aria-pressed", t === "buy"); setRate(); }
function setMode(m){ mode = m; $("mFx").setAttribute("aria-pressed", m === "fx"); $("mMvr").setAttribute("aria-pressed", m === "mvr");
  $("aAmt").readOnly = m === "mvr"; $("aMvr").readOnly = m === "fx"; calc(); }
$("tySell").addEventListener("click", () => setType("sell")); $("tyBuy").addEventListener("click", () => setType("buy"));
$("mFx").addEventListener("click", () => setMode("fx")); $("mMvr").addEventListener("click", () => setMode("mvr"));
function setRate(){
  const c = $("aCur").value, r = rates[c] || {};
  $("rvBuy").textContent = r.buy != null ? fx(r.buy) : "–"; $("rvSell").textContent = r.sell != null ? fx(r.sell) : "–";
  $("rtBuy").classList.toggle("on", type === "buy"); $("rtSell").classList.toggle("on", type === "sell");
  $("amtLbl").textContent = "Amount (" + c + ")";
  $("aRate").value = (type === "sell" ? r.sell : r.buy) ?? "";
  $("aCost").value = (bml[c] || {}).sell ?? ""; calc();
}
function calc(){
  const r = parseFloat($("aRate").value) || 0, c = $("aCur").value; let a, m;
  if (mode === "fx") { a = parseFloat($("aAmt").value) || 0; m = Math.round(a * r * 100) / 100; $("aMvr").value = a && r ? m.toFixed(2) : ""; }
  else { m = parseFloat($("aMvr").value) || 0; a = r ? Math.round(m / r * 100) / 100 : 0; $("aAmt").value = m && r ? a.toFixed(2) : ""; }
  if (type === "sell") { $("cLbl").textContent = "Customer pays MVR " + m2(m) + " and gets"; $("cVal").textContent = c + " " + m2(a); }
  else { $("cLbl").textContent = "Customer gives " + c + " " + m2(a) + " and gets"; $("cVal").textContent = "MVR " + m2(m); }
  let w = "";
  if (cash && $("dDay").value === today() && a > 0) {
    const { h } = holdings();
    if (type === "sell" && a > h[c]) w = "Only " + c + " " + fx(Math.max(0, h[c])) + " in hand";
    if (type === "buy" && m > h.MVR) w = "Only MVR " + m2(Math.max(0, h.MVR)) + " in hand";
  }
  $("aWarn").textContent = w;
  const cost = parseFloat($("aCost").value) || 0;
  const p = cost && a ? Math.round(a * (type === "sell" ? r - cost : cost - r) * 100) / 100 : 0;
  $("aProf").textContent = (p < 0 ? "−" : "") + "MVR " + m2(Math.abs(p)); $("aProf").className = "num " + (p < 0 ? "outc" : "in");
  return { a, m, r, cost, p };
}
$("aCur").addEventListener("change", setRate);
["aAmt","aRate","aMvr","aCost"].forEach(i => $(i).addEventListener("input", calc));
$("aForm").addEventListener("submit", async e => {
  e.preventDefault(); const { a, m, r, cost, p: profit } = calc(), cur = $("aCur").value;
  if (!(a > 0) || !(r > 0)) { say("aMsg", "Enter an amount and a rate.", true); return; }
  $("aBtn").disabled = true;
  try {
    await addDoc(collection(db, "shops", shopId, "tx"), {date: today(), ts: Date.now(), type, cur, amt: a, rate: r, cost: cost || null, mvr: m, profit, by: me.uid, byName: me.name || ""});
    say("aMsg", "Saved: " + (type === "sell" ? "sold " : "bought ") + fx(a) + " " + cur + " for MVR " + m2(m));
    $("aAmt").value = ""; $("aMvr").value = ""; setRate();
  } catch { say("aMsg", "Could not save. Check the internet and try again.", true); }
  $("aBtn").disabled = false;
});

/* totals used by today and reports */
function sum(list){
  const t = {inn:0, out:0, pr:0, n:list.length, by:{}};
  list.forEach(x => { const b = t.by[x.cur] || (t.by[x.cur] = {bought:0, sold:0, mi:0, mo:0, pr:0});
    if (x.type === "sell") { t.inn += x.mvr; b.sold += x.amt; b.mi += x.mvr; } else { t.out += x.mvr; b.bought += x.amt; b.mo += x.mvr; }
    t.pr += x.profit || 0; b.pr += x.profit || 0; });
  return t;
}
function kpis(t){
  const net = t.inn - t.out;
  return (role === "owner" ? `<div class="kpi main"><b>Estimated profit</b><div class="num">MVR ${m2(t.pr)}</div></div>` : "") +
    `<div class="kpi"><b>MVR received</b><div class="num in">${m2(t.inn)}</div></div>
     <div class="kpi"><b>MVR paid out</b><div class="num outc">${m2(t.out)}</div></div>
     <div class="kpi"><b>Exchanges</b><div class="num">${t.n}</div><b>Net MVR ${net < 0 ? "−" : ""}${m2(Math.abs(net))}</b></div>`;
}
function curTable(t){
  const keys = CUR.map(c => c[0]).filter(c => t.by[c]);
  if (!keys.length) return '<div class="empty">No exchanges.</div>';
  return `<table><thead><tr><th>Currency</th><th class="r">Bought</th><th class="r">Sold</th><th class="r">MVR in</th><th class="r">MVR out</th>${role === "owner" ? '<th class="r">Profit</th>' : ""}</tr></thead><tbody>${keys.map(c => { const b = t.by[c];
    return `<tr><td class="code">${c}</td><td class="r">${fx(b.bought)}</td><td class="r">${fx(b.sold)}</td><td class="r in">${m2(b.mi)}</td><td class="r outc">${m2(b.mo)}</td>${role === "owner" ? `<td class="r">${m2(b.pr)}</td>` : ""}</tr>`; }).join("")}</tbody></table>`;
}

/* cash in hand: opening cash for the day, moved by every exchange */
const CASHCUR = ["MVR", ...CUR.map(c => c[0])];
function holdings(){
  const open = (cash && cash.open) || {}, h = {}, inn = {}, out = {};
  CASHCUR.forEach(k => { h[k] = +open[k] || 0; inn[k] = 0; out[k] = 0; });
  txs.forEach(x => {
    if (x.type === "sell") { out[x.cur] += x.amt; inn.MVR += x.mvr; } else { inn[x.cur] += x.amt; out.MVR += x.mvr; }
  });
  CASHCUR.forEach(k => { h[k] += inn[k] - out[k]; });
  return { open, h, inn, out };
}
function renderCash(){
  if (!cash) { $("dCash").innerHTML = '<div class="empty">Opening cash not set for this day.</div>'; return; }
  const { open, h, inn, out } = holdings();
  const keys = CASHCUR.filter(k => open[k] || inn[k] || out[k]);
  const f = k => k === "MVR" ? m2 : fx;
  $("dCash").innerHTML = `<table><thead><tr><th>Currency</th><th class="r">Opening</th><th class="r">In</th><th class="r">Out</th><th class="r">Now</th></tr></thead><tbody>${keys.map(k =>
    `<tr><td class="code">${k}</td><td class="r">${f(k)(+open[k] || 0)}</td><td class="r in">${f(k)(inn[k])}</td><td class="r outc">${f(k)(out[k])}</td><td class="r code${h[k] < 0 ? " outc" : ""}">${h[k] < 0 ? "−" : ""}${f(k)(Math.abs(h[k]))}</td></tr>`).join("")}</tbody></table>`;
}
$("cList").innerHTML = CASHCUR.map(k => `<label>${k}<input id="c-${k}" type="number" inputmode="decimal" step="any" min="0"></label>`).join("");
function fillCash(){ const o = (cash && cash.open) || {}; CASHCUR.forEach(k => keep($("c-" + k), o[k])); }
$("cSave").addEventListener("click", async () => {
  const open = {}; CASHCUR.forEach(k => { const v = num("c-" + k); if (v) open[k] = v; });
  $("cSave").disabled = true;
  try { await setDoc(doc(db, "shops", shopId, "cash", $("dDay").value), {open, ts: Date.now()}); say("cMsg", "Opening cash saved"); }
  catch { say("cMsg", "Could not save the opening cash.", true); }
  $("cSave").disabled = false;
});

/* today */
$("dDay").value = today(); $("dDay").max = today();
$("dDay").addEventListener("change", watchDay);
let cash = null, unsubCash = null;
function watchDay(){
  if (unsubDay) unsubDay(); if (unsubCash) unsubCash(); txs = []; cash = null; renderDay();
  unsubCash = onSnapshot(doc(db, "shops", shopId, "cash", $("dDay").value), s => { cash = s.exists() ? s.data() : null; fillCash(); renderDay(); }, () => {});
  unsubDay = onSnapshot(query(collection(db, "shops", shopId, "tx"), where("date", "==", $("dDay").value)),
    s => { txs = s.docs.map(d => ({id: d.id, ...d.data()})); renderDay(); },
    () => { $("dList").innerHTML = '<div class="empty">Could not load exchanges.</div>'; });
}
function renderDay(){
  const d = $("dDay").value;
  $("dTitle").textContent = d === today() ? "Today" : new Date(d + "T00:00").toLocaleDateString("en-GB", {weekday:"short", day:"numeric", month:"long", year:"numeric"});
  const t = sum(txs); $("dKpis").innerHTML = kpis(t); $("dCur").innerHTML = curTable(t); renderCash(); calc();
  const list = [...txs].sort((a, b) => b.ts - a.ts);
  $("dList").innerHTML = list.length ? `<table><thead><tr><th>Time</th><th>Type</th><th class="r">Amount</th><th class="r">Rate</th><th class="r">MVR</th>${role === "owner" ? '<th class="r">Profit</th>' : ""}<th>By</th>${role === "owner" ? "<th></th>" : ""}</tr></thead><tbody>${list.map(x =>
    `<tr><td>${new Date(x.ts).toLocaleTimeString("en-GB", {hour:"2-digit", minute:"2-digit"})}</td><td>${x.type === "sell" ? "Sold" : "Bought"}</td><td class="r"><span class="code">${esc(x.cur)}</span> ${fx(x.amt)}</td><td class="r">${fx(x.rate)}</td><td class="r ${x.type === "sell" ? "in" : "outc"}">${x.type === "sell" ? "+" : "−"}${m2(x.mvr)}</td>${role === "owner" ? `<td class="r ${(x.profit || 0) < 0 ? "outc" : ""}">${m2(x.profit || 0)}</td>` : ""}<td>${esc(x.byName)}</td>${role === "owner" ? `<td><button class="del" data-id="${esc(x.id)}">Delete</button></td>` : ""}</tr>`).join("")}</tbody></table>` : '<div class="empty">Nothing recorded.</div>';
}
$("dList").addEventListener("click", async e => {
  const b = e.target.closest(".del"); if (!b) return;
  if (b.dataset.c !== "1") { b.dataset.c = "1"; b.textContent = "Tap to confirm"; setTimeout(() => { b.dataset.c = ""; b.textContent = "Delete"; }, 4000); return; }
  try { await deleteDoc(doc(db, "shops", shopId, "tx", b.dataset.id)); } catch { b.textContent = "Not allowed"; }
});
setInterval(() => { if ($("dDay").max !== today()) { const was = $("dDay").value === $("dDay").max; $("dDay").max = today(); if (was && shopId) { $("dDay").value = today(); watchDay(); } } }, 60000);

/* reports */
const now = new Date();
$("pMonth").value = now.getFullYear() + "-" + pad(now.getMonth() + 1);
$("pYear").innerHTML = Array.from({length: 5}, (_, i) => now.getFullYear() - i).map(y => `<option>${y}</option>`).join("");
$("pKind").addEventListener("change", () => { const y = $("pKind").value === "y"; $("pYear").hidden = !y; $("pMonth").hidden = y; });
$("pShow").addEventListener("click", async () => {
  const y = $("pKind").value === "y";
  let from, to, title;
  if (y) { const yr = $("pYear").value; from = yr + "-01-01"; to = yr + "-12-31"; title = yr; }
  else { const [yr, mo] = $("pMonth").value.split("-").map(Number); if (!yr) return;
    from = yr + "-" + pad(mo) + "-01"; to = yr + "-" + pad(mo) + "-" + pad(new Date(yr, mo, 0).getDate());
    title = new Date(yr, mo - 1, 1).toLocaleDateString("en-GB", {month:"long", year:"numeric"}); }
  $("pShow").disabled = true; $("pBody").innerHTML = '<div class="empty">Loading…</div>';
  try {
    const s = await getDocs(query(collection(db, "shops", shopId, "tx"), where("date", ">=", from), where("date", "<=", to)));
    const list = s.docs.map(d => d.data()), t = sum(list);
    const groups = {};
    list.forEach(x => { const k = y ? x.date.slice(0, 7) : x.date; const g = groups[k] || (groups[k] = {v:0, pr:0}); g.v += x.mvr; g.pr += x.profit || 0; });
    const keys = Object.keys(groups).sort(), max = Math.max(1, ...keys.map(k => groups[k].v));
    const lbl = k => y ? new Date(k + "-01T00:00").toLocaleDateString("en-GB", {month:"short"}) : new Date(k + "T00:00").toLocaleDateString("en-GB", {day:"numeric", month:"short"});
    $("pBody").innerHTML = `<h3 style="margin-top:0">${esc(title)}</h3><div class="kpis">${kpis(t)}</div><h3>By currency</h3><div class="scroll">${curTable(t)}</div>
      <h3>${y ? "By month" : "By day"} (MVR turnover)</h3>${keys.length ? keys.map(k => `<div class="brow"><span>${lbl(k)}</span><div class="bar" style="width:${Math.max(2, groups[k].v / max * 100)}%"></div><span class="r">${m2(groups[k].v)}</span></div>`).join("") : '<div class="empty">No exchanges.</div>'}`;
  } catch { $("pBody").innerHTML = '<div class="empty">Could not load the report.</div>'; }
  $("pShow").disabled = false;
});

/* team (owner) */
function watchTeam(){
  unsubs.push(onSnapshot(query(collection(db, "users"), where("shopId", "==", shopId)), s => {
    const list = s.docs.map(d => ({id: d.id, ...d.data()})).sort((a, b) => (a.role === "owner" ? -1 : 1) - (b.role === "owner" ? -1 : 1));
    $("tList").innerHTML = list.map(u => `<div class="trow"><span><b>${esc(u.name)}${u.role === "owner" ? '<span class="pill">Owner</span>' : ""}</b><small>${esc(u.email)}</small></span>${u.role === "staff" ? `<span class="tbtns"><button data-reset="${esc(u.email)}">Reset password</button><button class="del" data-rm="${esc(u.id)}">Remove</button></span>` : ""}</div>`).join("");
  }));
}
$("tList").addEventListener("click", async e => {
  const r = e.target.closest("[data-reset]"), x = e.target.closest("[data-rm]");
  if (r) { try { await sendPasswordResetEmail(auth, r.dataset.reset); r.textContent = "Link sent"; } catch { r.textContent = "Failed"; } }
  if (x) { if (x.dataset.c !== "1") { x.dataset.c = "1"; x.textContent = "Tap to confirm"; setTimeout(() => { x.dataset.c = ""; x.textContent = "Remove"; }, 4000); return; }
    try { await deleteDoc(doc(db, "users", x.dataset.rm)); } catch { x.textContent = "Not allowed"; } }
});

/* create a login without signing the current user out */
async function newLogin(email, pass){
  const tmp = initializeApp(firebaseConfig, "tmp" + Date.now()), ta = getAuth(tmp);
  try { const c = await createUserWithEmailAndPassword(ta, email, pass); return c.user.uid; }
  finally { try { await signOut(ta); } catch {} await deleteApp(tmp); }
}
const authErr = err => err && err.code === "auth/email-already-in-use" ? "That email already has an account." : err && err.code === "auth/weak-password" ? "The password needs at least 6 characters." : "Could not create the login.";

$("tForm").addEventListener("submit", async e => {
  e.preventDefault(); $("tBtn").disabled = true;
  const name = $("tName").value.trim(), email = $("tEmail").value.trim();
  try { const uid = await newLogin(email, $("tPass").value);
    await setDoc(doc(db, "users", uid), {shopId, role: "staff", name, email});
    say("tMsg", name + " added. Give them the email and temporary password."); e.target.reset();
  } catch (err) { say("tMsg", authErr(err), true); }
  $("tBtn").disabled = false;
});

/* ---------- Tech Rise admin ---------- */
function startAdmin(u){
  show("vApp"); $("shopName").textContent = "Tech Rise"; $("who").textContent = u.email + " · Admin";
  $("nav").innerHTML = ""; open("admin");
  unsubs.push(onSnapshot(collection(db, "shops"), s => {
    const list = s.docs.map(d => ({id: d.id, ...d.data()})).sort((a, b) => String(a.name).localeCompare(b.name));
    const on = list.filter(x => x.active).length;
    $("adKpis").innerHTML = `<div class="kpi main"><b>Shops</b><div class="num">${list.length}</div></div><div class="kpi"><b>Active</b><div class="num in">${on}</div></div><div class="kpi"><b>Paused</b><div class="num outc">${list.length - on}</div></div>`;
    $("adList").innerHTML = list.length ? list.map(x => `<div class="trow"><span><b>${esc(x.name)}<span class="pill${x.active ? "" : " off"}">${x.active ? "Active" : "Paused"}</span></b><small>${esc(x.ownerName)} · ${esc(x.ownerEmail)}</small></span><span class="tbtns"><button data-tog="${esc(x.id)}" data-on="${x.active ? 1 : 0}">${x.active ? "Pause" : "Switch on"}</button></span></div>`).join("") : '<div class="empty">No shops yet.</div>';
  }, () => { $("adList").innerHTML = '<div class="empty">Could not load shops.</div>'; }));
}
$("adList").addEventListener("click", async e => {
  const b = e.target.closest("[data-tog]"); if (!b) return;
  b.disabled = true;
  try { await updateDoc(doc(db, "shops", b.dataset.tog), {active: b.dataset.on !== "1"}); } catch { b.textContent = "Failed"; }
  b.disabled = false;
});
$("adForm").addEventListener("submit", async e => {
  e.preventDefault(); $("adBtn").disabled = true;
  const name = $("adShop").value.trim(), owner = $("adOwner").value.trim(), email = $("adEmail").value.trim();
  try {
    const uid = await newLogin(email, $("adPass").value);
    const ref = await addDoc(collection(db, "shops"), {name, ownerName: owner, ownerEmail: email, active: true, created: Date.now()});
    await setDoc(doc(db, "users", uid), {shopId: ref.id, role: "owner", name: owner, email});
    say("adMsg", name + " added. Give " + owner + " the email and temporary password."); e.target.reset();
  } catch (err) { say("adMsg", authErr(err), true); }
  $("adBtn").disabled = false;
});

/* swipe left / right to move between tabs */
let sx = null, sy = 0;
document.addEventListener("touchstart", e => {
  const t = e.target;
  if ($("vApp").hidden || tabList.length < 2 || t.closest(".scroll, input, textarea, select, nav")) { sx = null; return; }
  sx = e.touches[0].clientX; sy = e.touches[0].clientY;
}, {passive: true});
document.addEventListener("touchend", e => {
  if (sx === null) return;
  const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
  if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
  const i = tabList.indexOf(curTab), j = dx < 0 ? i + 1 : i - 1;
  if (j < 0 || j >= tabList.length) return;
  open(tabList[j]); window.scrollTo(0, 0);
  const b = document.querySelector(`#nav button[data-t="${tabList[j]}"]`); if (b) b.scrollIntoView({block: "nearest", inline: "center"});
}, {passive: true});
