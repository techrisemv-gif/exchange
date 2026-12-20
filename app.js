import { firebaseConfig, ADMIN_EMAIL } from "./config.js";
import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, createUserWithEmailAndPassword, sendPasswordResetEmail, updatePassword, reauthenticateWithCredential, EmailAuthProvider } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, collection, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, onSnapshot, query, where } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const CUR = [["USD","US Dollar"],["USDT","Tether USDT"],["SKRILL","Skrill"],["AED","UAE Dirham"],["AUD","Australian Dollar"],["CAD","Canadian Dollar"],["CHF","Swiss Franc"],["CNH","Offshore Chinese Renminbi"],["CNY","Yuan Renminbi"],["DKK","Danish Krone"],["EUR","Euro"],["GBP","Pound Sterling"],["HKD","Hong Kong Dollar"],["IDR","Indonesian Rupiah"],["INR","Indian Rupee"],["JPY","Japanese Yen"],["LKR","Sri Lankan Rupee"],["MYR","Malaysian Ringgit"],["NOK","Norwegian Krone"],["NZD","New Zealand Dollar"],["SAR","Saudi Riyal"],["SEK","Swedish Krona"],["SGD","Singapore Dollar"],["THB","Thai Baht"]];

const $ = i => document.getElementById(i);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const m2 = n => (+n || 0).toLocaleString("en-US", {minimumFractionDigits:2, maximumFractionDigits:2});
const rt = n => { n = +n || 0; return n >= 1 ? n.toFixed(2) : String(+n.toPrecision(2)); };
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
const BML0 = {USD:[15,15.42],AED:[3.76,4.5507],AUD:[9.5658,11.4554],CAD:[10.0777,12.2941],CHF:[17.1212,20.3968],CNH:[2.2262,2.3315],CNY:[2.2262,2.3315],DKK:[2.0581,2.5301],EUR:[15.9072,18.0909],GBP:[19.1676,22.6468],HKD:[1.8608,2.2632],IDR:[0.0008,0.0009],INR:[0.1627,0.1837],JPY:[0.091,0.1096],LKR:[0.0451,0.0503],MYR:[3.5226,3.7792],NOK:[1.4118,1.5619],NZD:[8.0168,8.6541],SAR:[3.6155,4.5192],SEK:[1.3805,1.4918],SGD:[11.5518,13.6083],THB:[0.4342,0.4767]};
const DEF_RATE = {USD:{buy:15.42, sell:16.42}};
const BML0_DATE = "2026-12-20";
const bml0 = () => Object.fromEntries(Object.entries(BML0).map(([c, [b, s]]) => [c, {buy:b, sell:s}]));
let rates = {}, bml = bml0(), txs = [], type = "sell", mode = "fx", unsubDay = null, unsubs = [];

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
$("bOut").addEventListener("click", out);
const menuSet = o => { $("menu").hidden = !o; $("bMenu").setAttribute("aria-expanded", o); };
$("bMenu").addEventListener("click", e => { e.stopPropagation(); menuSet($("menu").hidden); });
document.addEventListener("click", e => { if (!e.target.closest(".mwrap")) menuSet(false); });
document.addEventListener("keydown", e => { if (e.key === "Escape") menuSet(false); });
$("bHelp").addEventListener("click", () => { menuSet(false); document.querySelectorAll("#dHelp .own").forEach(li => li.hidden = role !== "owner"); $("dHelp").showModal(); });
$("bPass").addEventListener("click", () => { menuSet(false); ["pwOld","pwNew","pwNew2"].forEach(i => $(i).value = ""); say("pwMsg", ""); $("dPass").showModal(); });
$("pwForm").addEventListener("submit", async e => {
  e.preventDefault(); const o = $("pwOld").value, n = $("pwNew").value, n2 = $("pwNew2").value;
  if (n.length < 6) { say("pwMsg", "New password needs at least 6 characters.", true); return; }
  if (n !== n2) { say("pwMsg", "The two new passwords don't match.", true); return; }
  $("pwBtn").disabled = true;
  try { const u = auth.currentUser; await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, o)); await updatePassword(u, n);
    say("pwMsg", "Password changed."); setTimeout(() => $("dPass").close(), 1200); }
  catch (err) { say("pwMsg", /wrong-password|invalid-credential/.test(err.code || "") ? "Current password is wrong." : "Could not change it. Try again.", true); }
  $("pwBtn").disabled = false;
});
$("bAbout").addEventListener("click", () => { menuSet(false); $("abShop").textContent = $("shopName").textContent; $("dAbout").showModal(); }); $("nOut").addEventListener("click", out);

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
      $("who").textContent = role === "owner" ? "" : "Staff · " + (me.name || u.email);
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
  ["today","add","rates","reports","team","admin"].forEach(x => $("p-" + x).hidden = x !== t); if (t === "reports") runRep();
}

/* ---------- shop ---------- */
function startShop(){
  show("vApp");
  tabs(role === "owner"
    ? [["today","Today"],["add","Exchange"],["rates","Rates"],["reports","Reports"],["team","Team"]]
    : [["add","Exchange"],["today","Today"]]);
  unsubs.push(onSnapshot(collection(db, "shops", shopId, "rates"), s => { rates = {}; s.docs.forEach(d => rates[d.id] = d.data()); fillRates(); }));
  unsubs.push(onSnapshot(collection(db, "shops", shopId, "bml"), s => { bml = bml0(); s.docs.forEach(d => bml[d.id] = {...(bml[d.id] || {}), ...d.data()}); fillBml(); }));
  if (role === "owner") { watchTeam(); $("cashBox").hidden = false; }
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
  $("bmlDate").textContent = (shop && shop.bmlDate || BML0_DATE) ? new Date(((shop && shop.bmlDate) || BML0_DATE) + "T00:00").toLocaleDateString("en-GB", {day:"numeric", month:"short", year:"numeric"}) : "not added yet";
  if (shop && shop.bmlDate) keep($("bDay"), shop.bmlDate);
}
function fillBml(){
  CUR.forEach(([c]) => { const r = bml[c] || {};
    $("bb-" + c).textContent = r.buy != null ? "BML " + rt(r.buy) : ""; $("bs-" + c).textContent = r.sell != null ? "BML " + rt(r.sell) : "";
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
function setType(t){ type = t; $("aBody").dataset.t = t; $("tyBuy").parentNode.dataset.t = t; $("tySell").setAttribute("aria-pressed", t === "sell"); $("tyBuy").setAttribute("aria-pressed", t === "buy"); setRate(); }
function setMode(m){ mode = m; $("mFx").setAttribute("aria-pressed", m === "fx"); $("mMvr").setAttribute("aria-pressed", m === "mvr");
  $("aAmt").readOnly = m === "mvr"; $("aMvr").readOnly = m === "fx"; calc(); }
const flash = id => { const b = $(id); b.classList.add("flash"); clearTimeout(b._ft); b._ft = setTimeout(() => b.classList.remove("flash"), 350); if (navigator.vibrate) navigator.vibrate(20); };
const openBody = () => { const was = $("aBody").hidden; $("aBody").hidden = false; if (was) setTimeout(() => $("aAmt").focus(), 50); };
$("tySell").addEventListener("click", () => { setType("sell"); flash("tySell"); openBody(); }); $("tyBuy").addEventListener("click", () => { setType("buy"); flash("tyBuy"); openBody(); });
$("mFx").addEventListener("click", () => setMode("fx"));
document.querySelectorAll(".quick button").forEach(b => b.addEventListener("click", () => { $("aAmt").value = b.dataset.q; calc(); })); $("mMvr").addEventListener("click", () => setMode("mvr"));
function bankOf(c){ return bml[c] || (["USDT","SKRILL"].includes(c) ? bml.USD : null) || {}; }
function sane(c, rate){ const bk = bankOf(c), ref = bk.sell || bk.buy; return rate > 0 && (!ref || (rate <= ref * 2 && rate >= ref / 2)); }
function lastRate(c, side, r){ try { const v = JSON.parse(localStorage.getItem("lr:" + c + ":" + side) || "null"); return v && v.ts > (r.ts || 0) && sane(c, v.rate) ? v.rate : null; } catch { return null; } }
function keepRate(c, side, rate){ if (!sane(c, rate)) return; try { localStorage.setItem("lr:" + c + ":" + side, JSON.stringify({ rate, ts: Date.now() })); } catch {} }
function setRate(){
  const c = $("aCur").value, r = rates[c] || {};
  $("pTitle").textContent = (type === "buy" ? "Buying " : "Selling ") + c;
  $("bsBuy").textContent = r.buy != null ? rt(r.buy) : "–"; $("bsSell").textContent = r.sell != null ? rt(r.sell) : "–";
  $("rvBuy").textContent = r.buy != null ? rt(r.buy) : "–"; $("rvSell").textContent = r.sell != null ? rt(r.sell) : "–";
  $("rtBuy").classList.toggle("on", type === "buy"); $("rtSell").classList.toggle("on", type === "sell");
  $("amtLbl").textContent = c; document.querySelectorAll(".cl").forEach(e => e.textContent = c);
  $("aRate").value = "";
  $("aCost").value = (bml[c] || {}).sell ?? ""; const lb = lastRate(c, "buy", r), ls = lastRate(c, "sell", r); if (document.activeElement !== $("bRate")) $("bRate").value = lb ?? (sane(c, r.buy) ? r.buy : null) ?? (v => v == null ? "" : rt(v))((DEF_RATE[c] || bankOf(c)).buy); if (document.activeElement !== $("sRate")) $("sRate").value = ls ?? (sane(c, r.sell) ? r.sell : null) ?? (v => v == null ? "" : rt(v))((DEF_RATE[c] || bankOf(c)).sell); deal();
}
function calc(){
  const r = parseFloat($("aRate").value) || 0, c = $("aCur").value; let a, m;
  if (mode === "fx") { a = parseFloat($("aAmt").value.replace(/,/g, "")) || 0; m = Math.round(a * r * 100) / 100; $("aMvr").value = a && r ? (m >= 10000 ? m2(m) : m.toFixed(2)) : ""; }
  else { m = parseFloat($("aMvr").value.replace(/,/g, "")) || 0; a = r ? Math.round(m / r * 100) / 100 : 0; $("aAmt").value = m && r ? a.toFixed(2) : ""; }
  $("cLbl").textContent = (type === "sell" ? "Sell " : "Buy ") + c + " " + m2(a) + " for"; $("cVal").textContent = "MVR " + m2(m);
  let w = "";
  if (cash && $("dDay").value === today() && a > 0) {
    const { h } = holdings();
    if (type === "sell" && a > h[c]) w = "Only " + c + " " + fx(Math.max(0, h[c])) + " in hand";
    if (type === "buy" && m > h.MVR) w = "Only MVR " + m2(Math.max(0, h.MVR)) + " in hand";
  }
  $("aWarn").textContent = w;
  const cost = parseFloat($("aCost").value) || 0;
  const p = cost && a ? Math.round(a * (type === "sell" ? r - cost : cost - r) * 100) / 100 : 0;
  $("aProf").textContent = (p < 0 ? "−" : "") + "MVR " + m2(Math.abs(p)); $("aProf").className = "num " + (p < 0 ? "outc" : p > 0 ? "pg" : "");
  return { a, m, r, cost, p };
}
$("aCur").addEventListener("change", setRate);
const commas = el => { let v = el.value.replace(/[^\d.]/g, ""); const k = v.indexOf("."); if (k >= 0) v = v.slice(0, k + 1) + v.slice(k + 1).replace(/\./g, "").slice(0, 2);
  const [i, d] = v.split("."); el.value = (i ? (Number(i) >= 10000 ? Number(i).toLocaleString("en-US") : String(Number(i))) : (d !== undefined ? "0" : "")) + (d !== undefined ? "." + d : ""); };
$("aAmt").addEventListener("input", () => commas($("aAmt")));
const SIDES = { buy: ["bAmt", "bRate", "bMvr"], sell: ["sAmt", "sRate", "sMvr"] };
function nv(id){ return parseFloat(($(id).value || "").replace(/,/g, "")) || 0; }
function mfmt(m){ return m >= 10000 ? m2(m) : m.toFixed(2); }
function deal(){
  const c = $("aCur").value;
  const ba = nv("bAmt"), br = nv("bRate"), sa = nv("sAmt"), sr = nv("sRate");
  const bm = Math.round(ba * br * 100) / 100, sm = Math.round(sa * sr * 100) / 100;
  $("bMvr").value = ba && br ? mfmt(bm) : ""; $("sMvr").value = sa && sr ? mfmt(sm) : "";
  const hasB = ba > 0 && br > 0, hasS = sa > 0 && sr > 0;
  $("bsx").dataset.t = hasB && hasS ? "both" : hasS ? "sell" : hasB ? "buy" : "";
  if (!hasB && !hasS) delete $("bsx").dataset.t;
  const cost = parseFloat($("aCost").value) || 0;
  let p = 0;
  if (hasS && hasB) p = sa * (sr - br);
  else if (hasS && cost) p = sa * (sr - cost);
  else if (hasB && cost) p = ba * (cost - br);
  p = Math.round(p * 100) / 100;
  $("aProf").textContent = (p < 0 ? "−" : "") + "MVR " + m2(Math.abs(p)); $("aProf").className = "num " + (p < 0 ? "outc" : p > 0 ? "pg" : "");
  const parts = []; if (hasB) parts.push("Buy " + c + " " + m2(ba) + " · MVR " + m2(bm)); if (hasS) parts.push("Sell " + c + " " + m2(sa) + " · MVR " + m2(sm));
  $("cLbl").textContent = hasB && hasS ? "Sell MVR − Buy MVR" : hasS ? "Sell " + c + " " + m2(sa) + " for" : hasB ? "Buy " + c + " " + m2(ba) + " for" : "";
  $("cVal").textContent = hasB && hasS ? "Net MVR " + (sm - bm < 0 ? "−" : "") + m2(Math.abs(sm - bm)) : "MVR " + m2(hasS ? sm : bm);
  let w = "";
  if (cash && $("dDay").value === today()) { const { h } = holdings();
    if (hasB && payOf("buy") === "cash" && bm > h.MVR) w = "Only MVR " + m2(Math.max(0, h.MVR)) + " in hand";
    if (hasS && payOf("sell", "fx") === "cash" && sa > (h[c] || 0) + (hasB && payOf("buy", "fx") === "cash" ? ba : 0)) w = "Only " + c + " " + fx(Math.max(0, h[c])) + " in hand"; }
  const rr = rates[c] || {}, bad = [];
  const chk = (side, rate, id) => { const bk = bankOf(c); const ref = bk.sell || bk.buy || cost;
    const off = ref > 0 && rate > 0 && (rate > ref * 2 || rate < ref / 2); 
    if (off) { let g = rate; while (g > ref * 2) g /= 10; while (g < ref / 2 && g > 0) g *= 10;
      bad.push(side.toUpperCase() + " rate " + rate + " looks wrong" + (Math.abs(g - ref) < ref * 0.5 ? ". Did you mean " + (+g.toFixed(4)) + "?" : ".")); } };
  if (br) chk("buy", br, "bRate");
  if (sr) chk("sell", sr, "sRate");
  if (bad.length) w = bad.join(" ");
  $("aWarn").textContent = w;
  $("aBtn").dataset.bad = bad.length ? "1" : "";
  ["bMvr", "sMvr"].forEach(i => $(i).classList.toggle("long", $(i).value.length > 9));
  if ($("midProf")) { const show = role === "owner" && (hasB || hasS) && !bad.length; $("midProf").hidden = !show;
    if (show) { $("midVal").textContent = (p < 0 ? "−" : p > 0 ? "+" : "") + m2(Math.abs(p)); $("midVal").className = p < 0 ? "outc" : p > 0 ? "pg" : ""; } }
  try { renderInHand(); } catch {}
  return { ba, br, bm, sa, sr, sm, hasB, hasS, cost, bad: bad.length > 0 };
}
for (const t of ["buy", "sell"]) { const [A, R] = SIDES[t];
  $(A).addEventListener("input", () => { commas($(A)); deal(); }); $(R).addEventListener("input", deal); }
$("aCur").addEventListener("change", () => { deal(); renderInHand(); });
function payOf(t, k = "mvr"){ const b = document.querySelector(`.pay[data-for=${t}][data-k=${k}] [aria-pressed=true]`); return b ? b.dataset.pay : "cash"; }
const chipSync = () => document.querySelectorAll(".tabs").forEach(t => { const v = payOf(t.dataset.for, t.dataset.k); t.querySelectorAll(".chip").forEach(c => c.classList.toggle("on", c.dataset.pay === v)); });
const payReset = () => { document.querySelectorAll(".pay button").forEach(b => b.setAttribute("aria-pressed", b.dataset.pay === "cash")); chipSync(); };
document.querySelectorAll(".tabs .chip").forEach(c => c.addEventListener("click", () => { const t = c.parentNode;
  document.querySelectorAll(`.pay[data-for=${t.dataset.for}][data-k=${t.dataset.k}] button`).forEach(b => b.setAttribute("aria-pressed", b.dataset.pay === c.dataset.pay));
  chipSync(); deal(); }));
document.querySelectorAll(".pay").forEach(g => g.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return;
  g.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b)); deal(); }));
["aAmt","aRate","aMvr","aCost"].forEach(i => $(i).addEventListener("input", calc));
$("aForm").addEventListener("submit", async e => {
  e.preventDefault(); const d = deal(), cur = $("aCur").value;
  if (!d.hasB && !d.hasS) { say("aMsg", "Enter an amount and a rate.", true); return; }
  if (d.bad) { say("aMsg", "Check the rate first.", true); return; }
  $("aBtn").disabled = true;
  try {
    const base = { date: today(), cur, by: me.uid, byName: me.name || "" }, now = Date.now(), msg = [];
    if (d.hasB) { const p = d.hasS ? 0 : (d.cost ? Math.round(d.ba * (d.cost - d.br) * 100) / 100 : 0);
      await addDoc(collection(db, "shops", shopId, "tx"), { ...base, ts: now, type: "buy", pay: payOf("buy"), payFx: payOf("buy", "fx"), amt: d.ba, rate: d.br, cost: d.cost || null, mvr: d.bm, profit: p }); msg.push("bought " + fx(d.ba) + " " + cur); }
    if (d.hasS) { const c2 = d.hasB ? d.br : d.cost; const p = c2 ? Math.round(d.sa * (d.sr - c2) * 100) / 100 : 0;
      await addDoc(collection(db, "shops", shopId, "tx"), { ...base, ts: now + 1, type: "sell", pay: payOf("sell"), payFx: payOf("sell", "fx"), amt: d.sa, rate: d.sr, cost: c2 || null, mvr: d.sm, profit: p }); msg.push("sold " + fx(d.sa) + " " + cur); }
    if (d.hasB) keepRate(cur, "buy", d.br); if (d.hasS) keepRate(cur, "sell", d.sr); say("aMsg", "Saved: " + msg.join(" and ")); const B = $("aBtn"); B.textContent = "✓ Transaction confirmed"; B.classList.add("done"); clearTimeout(B._t); B._t = setTimeout(() => { B.textContent = "Confirm transaction"; B.classList.remove("done"); }, 2500);
    Object.values(SIDES).flat().forEach(i => $(i).value = ""); payReset(); setRate();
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
function todayTop(t){
  const { h } = holdings(), sg = v => v < 0 ? "−" : "";
  const fxList = (suffix) => Object.keys(h).filter(k => k !== "MVR" && k !== "BANK" && (suffix ? k.endsWith("_T") : !k.endsWith("_T")) && h[k])
    .map(k => `<div class="tl"><span>${esc(suffix ? k.slice(0, -2) : k)}</span><b>${sg(h[k])}${fx(Math.abs(h[k]))}</b></div>`).join("");
  const side = typ => { const g = {}; let n = 0;
    txs.filter(x => (x.type === "sell") === (typ === "sell")).forEach(x => { n++; const c = g[x.cur] || (g[x.cur] = { a: 0, c: 0, t: 0 }); c.a += x.amt; c[x.payFx === "transfer" ? "t" : "c"] += x.amt; });
    const rows = Object.keys(g).map(k => `<div class="tl"><span>${esc(k)}</span><b>${fx(g[k].a)}</b></div><div class="sub">cash ${fx(g[k].c)} · transfer ${fx(g[k].t)}</div>`).join("");
    return { n, rows: rows || '<div class="sub">None yet</div>' }; };
  const B = side("buy"), S = side("sell");
  return `<div class="kpi"><b>Bought · ${B.n}</b>${B.rows}</div>` +
    `<div class="kpi"><b>Sold · ${S.n}</b>${S.rows}</div>`;
}
function kpis(t){
  const net = t.inn - t.out;
  return (role === "owner" ? `<div class="kpi main wide"><b>Profit</b><div class="num">MVR ${m2(t.pr)}</div></div>` : "") +
    `<div class="kpi"><b>MVR received</b><div class="num in">${m2(t.inn)}</div></div>
     <div class="kpi"><b>MVR paid out</b><div class="num outc">${m2(t.out)}</div></div>
     <div class="kpi wide"><div><b>Exchanges</b><b>Net MVR ${net < 0 ? "−" : ""}${m2(Math.abs(net))}</b></div><div class="num">${t.n}</div></div>`;
}
function curTable(t){
  const keys = CUR.map(c => c[0]).filter(c => t.by[c]);
  if (!keys.length) return '<div class="empty">No exchanges.</div>';
  return `<table><thead><tr><th>Currency</th><th class="r">Bought</th><th class="r">Sold</th><th class="r">MVR in</th><th class="r">MVR out</th>${role === "owner" ? '<th class="r">Profit</th>' : ""}</tr></thead><tbody>${keys.map(c => { const b = t.by[c];
    return `<tr><td class="code">${c}</td><td class="r">${fx(b.bought)}</td><td class="r">${fx(b.sold)}</td><td class="r in">${m2(b.mi)}</td><td class="r outc">${m2(b.mo)}</td>${role === "owner" ? `<td class="r ${b.pr > 0 ? "pg" : b.pr < 0 ? "outc" : ""}">${m2(b.pr)}</td>` : ""}</tr>`; }).join("")}</tbody></table>`;
}

/* cash in hand: opening cash for the day, moved by every exchange */
const CASHCUR = ["MVR", ...CUR.map(c => c[0])];
function holdings(){
  const open = (cash && cash.open) || {}, h = {}, inn = {}, out = {};
  [...CASHCUR, "BANK"].forEach(k => { h[k] = +open[k] || 0; inn[k] = 0; out[k] = 0; });
  txs.forEach(x => {
    const m = x.pay === "transfer" ? "BANK" : "MVR", f = x.payFx === "transfer" ? x.cur + "_T" : x.cur;
    [m, f].forEach(k => { if (!(k in h)) { h[k] = 0; inn[k] = 0; out[k] = 0; } });
    if (x.type === "sell") { out[f] += x.amt; inn[m] += x.mvr; } else { inn[f] += x.amt; out[m] += x.mvr; }
  });
  Object.keys(h).forEach(k => { h[k] += inn[k] - out[k]; });
  return { open, h, inn, out };
}
function renderInHand(){
  if (!$("inHand")) return;
  const { h } = holdings(), c = $("aCur").value;
  const ba = nv("bAmt"), br = nv("bRate"), sa = nv("sAmt"), sr = nv("sRate");
  const d = { fc: 0, ft: 0, mc: 0, mt: 0 };
  if (ba > 0 && br > 0) { d[payOf("buy", "fx") === "cash" ? "fc" : "ft"] += ba; d[payOf("buy", "mvr") === "cash" ? "mc" : "mt"] -= Math.round(ba * br * 100) / 100; }
  if (sa > 0 && sr > 0) { d[payOf("sell", "fx") === "cash" ? "fc" : "ft"] -= sa; d[payOf("sell", "mvr") === "cash" ? "mc" : "mt"] += Math.round(sa * sr * 100) / 100; }
  const blk = (cur, how, bal, dd, f) => {
    if (!bal && !dd && how === "transfer") return "";
    let s = `<div class="ih">${cur} ${how}<b>${bal < 0 ? "−" : ""}${f(Math.abs(bal))}</b>`;
    if (dd) s += `<span class="${dd > 0 ? "in" : "outc"}">${dd > 0 ? "+" : "−"}${f(Math.abs(dd))} ${how} ${dd > 0 ? "received" : "paid"}</span><span class="${dd > 0 ? "in" : "outc"}">Now ${bal + dd < 0 ? "−" : ""}${f(Math.abs(bal + dd))}</span>`;
    return s + "</div>";
  };
  const tot = (cur, a, b, da, db, f) => { if (!b && !db) return ""; const t = a + b, dt = da + db;
    return `<div class="ih tot">${cur} total<b>${t < 0 ? "−" : ""}${f(Math.abs(t))}</b>${dt ? `<span class="${dt > 0 ? "in" : "outc"}">Now ${t + dt < 0 ? "−" : ""}${f(Math.abs(t + dt))}</span>` : ""}</div>`; };
  const left = blk(c, "cash", h[c] || 0, d.fc, fx) + blk(c, "transfer", h[c + "_T"] || 0, d.ft, fx) + tot(c, h[c] || 0, h[c + "_T"] || 0, d.fc, d.ft, fx);
  const right = blk("MVR", "cash", h.MVR || 0, d.mc, m2) + blk("MVR", "transfer", h.BANK || 0, d.mt, m2) + tot("MVR", h.MVR || 0, h.BANK || 0, d.mc, d.mt, m2);
  let mid = "";
  if (role === "owner") { const tp = sum(txs).pr || 0, dp = parseFloat(($("aProf").textContent || "").replace(/[^\d.−-]/g, "").replace("−", "-")) || 0;
    const cl = v => v < 0 ? "outc" : v > 0 ? "pg" : "";
    mid = `<div class="ih pmid">${tp < 0 ? "Loss" : "Profit"} today<b class="${cl(tp)}">${tp < 0 ? "−" : ""}${m2(Math.abs(tp))}</b></div>`; }
  $("inHand").innerHTML = `<div>${left}</div><div>${mid}</div><div>${right}</div>`;
}
function renderCash(){
  renderInHand();
  if (!cash) { $("dCash").innerHTML = '<div class="empty">Opening cash not set for this day.</div>'; return; }
  const { open, h, inn, out } = holdings();
  const keys = Object.keys(h).filter(k => k === "MVR" || k === "USD" || open[k] || inn[k] || out[k]);
  const f = k => k === "MVR" || k === "BANK" ? m2 : fx;
  $("dCash").innerHTML = `<table><thead><tr><th>Currency</th><th class="r">Opening</th><th class="r">In</th><th class="r">Out</th><th class="r">Now</th></tr></thead><tbody>${keys.map(k =>
    `<tr><td class="code">${k === "BANK" ? "MVR transfer" : k === "MVR" ? "MVR cash" : k.endsWith("_T") ? k.slice(0, -2) + " transfer" : k + " cash"}</td><td class="r">${f(k)(+open[k] || 0)}</td><td class="r in">${f(k)(inn[k])}</td><td class="r outc">${f(k)(out[k])}</td><td class="r code${h[k] < 0 ? " outc" : ""}">${h[k] < 0 ? "−" : ""}${f(k)(Math.abs(h[k]))}</td></tr>`).join("")}</tbody></table>`;
}
$("cList").innerHTML = CASHCUR.map(k => `<label>${k}<input id="c-${k}" type="number" inputmode="decimal" step="any" min="0"></label>`).join("");
function fillCash(){ const o = (cash && cash.open) || {}; CASHCUR.forEach(k => keep($("c-" + k), o[k])); }
$("cSave").addEventListener("click", async () => {
  const open = {}; CASHCUR.forEach(k => { const v = num("c-" + k); open[k] = v || 0; });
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
  const t = sum(txs); $("dKpis").innerHTML = todayTop(t); $("dCur").innerHTML = curTable(t); renderCash(); deal();
  const run = {}, after = {}; { const op = (cash && cash.open) || {}; Object.keys(op).forEach(k => run[k] = +op[k] || 0);
    [...txs].sort((a, b) => a.ts - b.ts).forEach(x => { const m = x.pay === "transfer" ? "BANK" : "MVR", f = x.payFx === "transfer" ? x.cur + "_T" : x.cur;
      run[m] = run[m] || 0; run[f] = run[f] || 0;
      if (x.type === "sell") { run[f] -= x.amt; run[m] += x.mvr; } else { run[f] += x.amt; run[m] -= x.mvr; }
      after[x.id] = { c: x.cur, f: run[x.cur] || 0, m: run.MVR || 0 }; }); }
  const sg = v => v < 0 ? "−" : "";
  const list = [...txs].sort((a, b) => b.ts - a.ts);
  $("dList").innerHTML = list.length ? `<table><thead><tr><th>Time</th><th>Type</th><th class="r">Amount</th><th class="r">Rate</th><th class="r">MVR</th>${role === "owner" ? '<th class="r">Profit</th>' : ""}<th class="r">Cash in hand</th><th>By</th><th></th></tr></thead><tbody>${list.map(x =>
    `<tr><td>${new Date(x.ts).toLocaleTimeString("en-GB", {hour:"2-digit", minute:"2-digit"})}</td><td>${x.type === "sell" ? "Sold" : "Bought"}${x.payFx === "transfer" ? `<span class="tag">${esc(x.cur)} transfer</span>` : ""}${x.pay === "transfer" ? '<span class="tag">MVR transfer</span>' : ""}</td><td class="r"><span class="code">${esc(x.cur)}</span> ${fx(x.amt)}</td><td class="r">${rt(x.rate)}</td><td class="r ${x.type === "sell" ? "in" : "outc"}">${x.type === "sell" ? "+" : "−"}${m2(x.mvr)}</td>${role === "owner" ? `<td class="r ${(x.profit || 0) < 0 ? "outc" : (x.profit || 0) > 0 ? "pg" : ""}">${(x.profit || 0) > 0 ? "+" : ""}${m2(x.profit || 0)}</td>` : ""}<td class="r hand">${after[x.id] ? `${esc(after[x.id].c)} ${sg(after[x.id].f)}${fx(Math.abs(after[x.id].f))}<br>MVR ${sg(after[x.id].m)}${m2(Math.abs(after[x.id].m))}` : ""}</td><td>${esc(x.byName)}</td><td>${role === "owner" || x.by === me.uid ? `<button class="del" data-id="${esc(x.id)}">Delete</button>` : ""}</td></tr>`).join("")}</tbody></table>` : '<div class="empty">Nothing recorded.</div>';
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
$("pDay").value = today(); $("pDay").max = today();
const pkSet = k => { $("pKind").value = k; document.querySelectorAll(".pk button").forEach(b => b.setAttribute("aria-pressed", b.dataset.k === k));
  $("pDay").hidden = !(k === "d" || k === "w"); $("pMonth").hidden = k !== "m"; $("pYear").hidden = k !== "y"; runRep(); };
document.querySelectorAll(".pk button").forEach(b => b.addEventListener("click", () => pkSet(b.dataset.k)));
["pDay", "pMonth", "pYear"].forEach(i => $(i).addEventListener("change", () => runRep()));
const iso = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const fmtD = (d, o) => new Date(d + "T00:00").toLocaleDateString("en-GB", o);
async function runRep(){
  if (!shopId) return;
  const k = $("pKind").value; let from, to, title, gk, lbl, gname;
  if (k === "d") { from = to = $("pDay").value || today(); title = fmtD(from, {weekday:"long", day:"numeric", month:"long", year:"numeric"});
    gk = x => pad(new Date(x.ts).getHours()) + ":00"; lbl = g => g; gname = "By hour"; }
  else if (k === "w") { const d = new Date(($("pDay").value || today()) + "T00:00"), mon = new Date(d); mon.setDate(d.getDate() - ((d.getDay() + 6) % 7)); const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
    from = iso(mon); to = iso(sun); title = "Week " + fmtD(from, {day:"numeric", month:"short"}) + " – " + fmtD(to, {day:"numeric", month:"short", year:"numeric"});
    gk = x => x.date; lbl = g => fmtD(g, {weekday:"short", day:"numeric"}); gname = "By day"; }
  else if (k === "m") { const [yr, mo] = ($("pMonth").value || today().slice(0, 7)).split("-").map(Number);
    from = yr + "-" + pad(mo) + "-01"; to = yr + "-" + pad(mo) + "-" + pad(new Date(yr, mo, 0).getDate());
    title = new Date(yr, mo - 1, 1).toLocaleDateString("en-GB", {month:"long", year:"numeric"}); gk = x => x.date; lbl = g => fmtD(g, {day:"numeric", month:"short"}); gname = "By day"; }
  else { const yr = $("pYear").value; from = yr + "-01-01"; to = yr + "-12-31"; title = yr; gk = x => x.date.slice(0, 7); lbl = g => fmtD(g + "-01", {month:"short"}); gname = "By month"; }
  $("pBody").innerHTML = '<div class="empty">Loading…</div>';
  try {
    const s = await getDocs(query(collection(db, "shops", shopId, "tx"), where("date", ">=", from), where("date", "<=", to)));
    const list = s.docs.map(d => d.data()), t = sum(list), groups = {};
    list.forEach(x => { const g = groups[gk(x)] || (groups[gk(x)] = {v:0, pr:0, n:0}); g.v += x.mvr; g.pr += x.profit || 0; g.n++; });
    const keys = Object.keys(groups).sort(), max = Math.max(1, ...keys.map(g => groups[g].v));
    $("pBody").innerHTML = `<h3 style="margin-top:0">${esc(title)}</h3><div class="kpis">${kpis(t)}</div><h3>By currency</h3><div class="scroll">${curTable(t)}</div>
      <h3>${gname}</h3>${keys.length ? keys.map(g => `<div class="brow"><span>${lbl(g)}</span><div class="bar" style="width:${Math.max(2, groups[g].v / max * 100)}%"></div><span class="r">${m2(groups[g].v)}${role === "owner" ? `<br><small class="${groups[g].pr < 0 ? "outc" : "pg"}">${groups[g].pr < 0 ? "−" : "+"}${m2(Math.abs(groups[g].pr))}</small>` : ""}</span></div>`).join("") : '<div class="empty">No exchanges.</div>'}`;
  } catch { $("pBody").innerHTML = '<div class="empty">Could not load the report.</div>'; }
}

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

$("dCash").addEventListener("click", () => { if ($("cashBox").hidden) return; $("cashBox").open = true; $("cashBox").scrollIntoView({ behavior: "smooth", block: "center" }); setTimeout(() => $("c-MVR").focus(), 300); });

const exDate = () => { $("aDate").textContent = new Date().toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }); };
exDate(); setInterval(exDate, 60000);
