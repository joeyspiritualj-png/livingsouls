// ============================================================
// LIVING SOULS — app.js (full, clean flow)
// ============================================================

const URL_ = "https://tjqdolsicbchmjkhqscu.supabase.co";
const KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRqcWRvbHNpY2JjaG1qa2hxc2N1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc0ODQ4NzUsImV4cCI6MjExMzA2MDg3NX0.aqTQFis1u27TCI6z7BCkV6geHQ_PS4GUeuDctKfQap4"; // <-- replace with your full Supabase anon key

const db = URL_ && !URL_.includes("YOURPROJECT") ? supabase.createClient(URL_, KEY) : null;
window.db = db;

const $ = i => document.getElementById(i);
const box = $("account");
const authPanel = $("authPanel");
const authHeading = $("authHeading");
const navAuthBtn = $("navAuthBtn");

const esc = v => String(v ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const DAYS = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
const HOURS = [6,7,8,9];
const POS = ["Packing","Driver","Distribution","Field coordinator","Operations","Logistics","Finance admin","Accountant","Scheduler","Admin support (from home)"];
const ROLES = ["volunteer","leads","finance_admin","accountant","operations","logistics","scheduler","donor","admin"];

const opts = (a, sel) => a.map(x => `<option ${x === sel ? "selected" : ""}>${esc(x)}</option>`).join("");
const muni = sel => {
  if (window.MUNI) return Object.entries(MUNI).map(([p, a]) => `<optgroup label="${p}">${opts(a, sel)}</optgroup>`).join("");
  return opts(["City of Tshwane","City of Johannesburg","City of Cape Town","City of Ekurhuleni","eThekwini","Nelson Mandela Bay","Buffalo City","Mangaung"], sel);
};

const hh = h => String(h).padStart(2, "0") + "H00";
const table = (h, rows) => `<div class="s"><table><tr>${h.map(x => `<th>${x}</th>`).join("")}</tr>${rows.map(r => `<tr>${r.map(x => `<td>${x}</td>`).join("")}</tr>`).join("")}</table></div>`;
const grid = cell => {
  const mon = new Date();
  mon.setDate(mon.getDate() - (mon.getDay() + 6) % 7);
  return table(
    ["Time", ...DAYS.map((d, i) => { const x = new Date(mon); x.setDate(x.getDate() + i); return `${d} ${x.getDate()}/${x.getMonth() + 1}`; })],
    HOURS.map(h => [hh(h), ...DAYS.map((_, d) => cell(d, h))])
  );
};
const ok = r => { if (r.error) { alert(r.error.message); throw r.error; } return r.data; };
const values = f => Object.fromEntries(new FormData(f));

let user, me, vol, tab = "Approvals", area = "City of Tshwane";

const T = {
  Funds: ["donations", "finance_admin", ["donor","amount","date"]],
  Goods: ["goods", "operations", ["item","category","qty","unit","source","expiry"]],
  Distribution: ["distributions", "operations", ["municipality","site","parcels","families","homeless_households","homeless_people","date"]],
  Vehicles: ["trips", "logistics", ["vehicle","type","driver","petrol","hire","date"]],
  Payments: ["payments", "finance_admin", ["payee","amount","reason"]]
};

const field = c =>
  c === "category" ? `<select name="${c}">${opts(["Dry","Tins","Perishable","Other"])}</select>`
  : c === "type" ? `<select name="${c}">${opts(["Private","Hired","NPO"])}</select>`
  : c === "municipality" ? `<select name="${c}">${muni(area)}</select>`
  : `<label>${c.replace("_", " ")}<input name="${c}" required type="${["date","expiry"].includes(c) ? "date" : ["amount","qty","parcels","families","homeless_households","homeless_people","petrol","hire"].includes(c) ? "number" : "text"}"></label>`;

function scrollToAccount() {
  document.getElementById("account-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
}
window.scrollToAccount = scrollToAccount;

function updateHeader() {
  if (!navAuthBtn) return;
  if (user) {
    navAuthBtn.textContent = "Sign out";
    navAuthBtn.onclick = async (e) => { e.preventDefault(); await db.auth.signOut(); location.reload(); };
  } else {
    navAuthBtn.textContent = "Sign in / Sign up";
    navAuthBtn.onclick = null;
    navAuthBtn.href = "#account-section";
  }
}

async function load() {
  if (!db) { if (box) box.innerHTML = `<div class="panel"><h2>Supabase not configured</h2></div>`; return; }

  const userRes = await db.auth.getUser();
  user = userRes.data.user;
  updateHeader();

  if (!user) {
    if (authHeading) authHeading.style.display = "block";
    if (authPanel) authPanel.style.display = "block";
    if (box) box.style.display = "none";
    return;
  }

  if (authHeading) authHeading.style.display = "none";
  if (authPanel) authPanel.style.display = "none";
  if (box) box.style.display = "block";

  let profileRes = await db.from("profiles").select().eq("id", user.id).maybeSingle();
  if (!profileRes.data) {
    await db.from("profiles").insert({ id: user.id, email: user.email });
    profileRes = await db.from("profiles").select().eq("id", user.id).single();
  }
  me = profileRes.data;

  // 1. Password gate
  const hasPassword = user.user_metadata?.has_password === true;
  if (!hasPassword) {
    box.innerHTML = `<form class="panel" onsubmit="setPw(event)">
      <h2>Create your password</h2>
      <p>Choose a password (min 8 characters) to finish setting up your account.</p>
      <label>New password<input id="pw" type="password" minlength="8" required></label>
      <button class="btn btn-primary" style="width:100%;margin-top:16px;">Save password & continue</button>
    </form>`;
    scrollToAccount();
    return;
  }

  vol = ok(await db.from("volunteers").select().eq("id", user.id).maybeSingle());

  // 2. No structure -> register or join
  if (!me.structure_id && !me.platform_admin) {
    await chooseStructure();
    scrollToAccount();
    return;
  }

  // 3. If user has structure but pending approval
  if (!me.platform_admin && !me.approved) {
    box.innerHTML = `<div class="panel">
      <h2>Pending approval</h2>
      <p>Your organisation has been registered. A platform admin must approve your access before you can continue.</p>
      <p>Signed in as <b>${esc(user.email)}</b></p>
      <button class="btn btn-danger" onclick="db.auth.signOut().then(()=>location.reload())">Sign out</button>
    </div>`;
    scrollToAccount();
    return;
  }

  // 4. No volunteer record -> onboarding (only if approved and not admin)
  if (!vol && !me.platform_admin) {
    onboard();
    scrollToAccount();
    return;
  }

  // 5. Portal (platform admin sees Approvals even without volunteer record)
  portal();
  scrollToAccount();
}
window.load = load;

async function setPw(e) {
  e.preventDefault();
  const { error } = await db.auth.updateUser({ password: $("pw").value, data: { has_password: true } });
  if (error) { alert(error.message); return; }
  load();
}
window.setPw = setPw;

async function chooseStructure() {
  const list = ok(await db.rpc("list_structures"));
  const structureOptions = list.length
    ? list.map(x => `<option value="${x.id}">${esc(x.name)} (${esc(x.municipality)})</option>`).join("")
    : `<option value="">No approved structures yet — register yours below</option>`;

  box.innerHTML = `
    <form class="panel" onsubmit="join(event)">
      <h2>Volunteer with a structure</h2>
      <label>Choose structure
        <select name="s" required>
          <option value="">Choose</option>
          ${structureOptions}
        </select>
      </label>
      <button class="btn btn-primary" style="width:100%;margin-top:16px;">Join</button>
    </form>
    <form class="panel" style="margin-top:20px;" onsubmit="registerStructure(event)">
      <h2>Or register your organisation</h2>
      <label>Name<input name="name" required></label>
      <label>Type<select name="type">${opts(["NPO","NPC","NGO","Church","Trust"])}</select></label>
      <label>Registration number<input name="reg_no" required></label>
      <label>Street address<input name="address" required></label>
      <label>Phone<input name="phone" required></label>
      <label>Municipality<select name="municipality">${muni(area)}</select></label>
      <label>Wards served<input name="wards"></label>
      <button class="btn btn-primary" style="width:100%;margin-top:16px;">Register</button>
    </form>`;
  scrollToAccount();
}
window.chooseStructure = chooseStructure;

async function join(e) { e.preventDefault(); ok(await db.rpc("join_structure", values(e.target))); load(); }
async function registerStructure(e) { e.preventDefault(); ok(await db.rpc("register_structure", { d: values(e.target) })); load(); }
window.join = join;
window.registerStructure = registerStructure;

const NEEDS = ["Households","Families","Individuals","Child-headed households","Elderly-headed households","Age 0 to 5","Primary school","Secondary school","School leavers","Adults","60 and over","Homeless","Living with disability","Unemployed adults","No income or grant","Family parcels","Street packs","Baby food packs","Special diets","Children's clothing","Adult clothing","Shoes","Blankets","School uniforms","School shoes","Stationery packs","School meals","No water","No cooking facilities","No electricity","Need shelter","Hygiene packs","Health or social work referrals"];

async function saveNeeds(e) { e.preventDefault(); const { municipality, ward, ...data } = values(e.target); ok(await db.from("needs").insert({ municipality, ward, data })); alert("Saved."); portal(); }
async function decideStructure(s, decision) { ok(await db.rpc("decide_structure", { s, decision })); portal(); }
async function adminMoveStructure(s, newMuni) { ok(await db.rpc("admin_move_structure", { s, new_muni: newMuni })); portal(); }
async function addHousehold(e) { e.preventDefault(); const d = values(e.target); d.child_headed = !!d.child_headed; ok(await db.from("households").insert(d)); portal(); }
async function saveCapacity(e) { e.preventDefault(); ok(await db.from("capacity").upsert({ structure_id: me.structure_id, ...values(e.target), updated_at: new Date().toISOString() })); portal(); }

window.saveNeeds = saveNeeds;
window.decideStructure = decideStructure;
window.adminMoveStructure = adminMoveStructure;
window.addHousehold = addHousehold;
window.saveCapacity = saveCapacity;

function onboard() {
  box.innerHTML = `<form class="panel" onsubmit="register(event)">
    <h2>Your volunteer profile</h2>
    <label>Full name<input name="name" required value="${esc(user.user_metadata?.full_name || "")}"></label>
    <label>Home address<input name="address" required></label>
    <label>SA ID or passport number<input name="id_number" required pattern="[A-Za-z0-9]{6,13}"></label>
    <label>Position<select name="position">${opts(POS)}</select></label>
    <label>Municipality<select name="municipality">${muni(area)}</select></label>
    <p>Tick the hours you can work (06H00 to 10H00)</p>
    ${grid((d, h) => `<input type="checkbox" class="av" value="${d}-${h}" aria-label="${DAYS[d]} ${hh(h)}">`)}
    <h3>Volunteer agreement</h3>
    <p>I offer my time to Living Souls NPO freely. I will receive no pay, salary or wage, and this is not employment. I may withdraw at any time. I agree to Living Souls keeping these details to run its drives.</p>
    <label><input type="checkbox" required style="display:inline;width:auto"> I agree</label>
    <button class="btn btn-primary" style="width:100%;margin-top:16px;">Sign and submit</button>
  </form>`;
  scrollToAccount();
}
window.onboard = onboard;

async function register(e) {
  e.preventDefault();
  const picked = [...document.querySelectorAll(".av:checked")].map(x => x.value.split("-"));
  if (!picked.length) return alert("Tick at least one time.");
  ok(await db.from("volunteers").insert({ id: user.id, email: user.email, ...values(e.target) }));
  ok(await db.from("slots").insert(picked.map(([day, hour]) => ({ volunteer_id: user.id, day, hour }))));
  await sendSchedule(user.id);
  load();
}
window.register = register;

async function sendSchedule(id) {
  const { data } = await db.auth.getSession();
  const r = await fetch("/api/roster", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + data.session.access_token }, body: JSON.stringify({ id }) });
  alert(r.ok ? "Agreement and schedule emailed." : "Saved, but the email failed.");
}
window.sendSchedule = sendSchedule;

async function portal() {
  const boss = me.approved && ["admin","scheduler"].includes(me.role);
  const tabs = [
    ...(me.platform_admin ? ["Approvals"] : []),
    ...(vol ? ["My roster"] : []),
    ...(me.approved ? ["Dashboard", ...Object.keys(T), "Needs analysis"] : []),
    ...(me.approved && ["admin","operations"].includes(me.role) ? ["Households"] : []),
    ...(boss ? ["Scheduler"] : []),
    ...(me.approved && me.role === "admin" ? ["Users"] : []),
    ...(me.platform_admin || (me.approved && me.role === "admin") ? ["Coverage"] : []),
    ...(me.approved && me.role === "admin" ? ["History"] : [])
  ];

  // Default tab
  if (!tabs.includes(tab)) tab = tabs[0] || "Approvals";

  let h = `<div class="panel">
    <h2>${me.platform_admin ? "Platform Admin" : "Welcome to Living Souls NPO"}</h2>
    <p>Signed in as <b>${esc(user.email)}</b> ${me.approved ? "· Role: " + me.role : ""} ${me.platform_admin ? "· Platform Admin" : ""}</p>
    <button class="btn btn-danger" onclick="db.auth.signOut().then(()=>location.reload())">Sign out</button>
  </div>` +
  `<div style="margin:16px 0;display:flex;gap:8px;flex-wrap:wrap;">` +
  tabs.map(t => `<button class="btn ${t===tab?'btn-primary':'btn-outline'}" onclick="tab='${t}';portal()">${t}</button>`).join("") +
  `</div>`;

  // ---- APPROVALS ----
  if (tab === "Approvals") {
    const list = ok(await db.from("structures").select().order("name"));
    const rows = [];
    for (const x of list) {
      const sameMuni = ok(await db.rpc("structures_in_municipality", { m: x.municipality }));
      const others = sameMuni.filter(s => s.id !== x.id).map(s => s.name);
      rows.push([
        `<b>${esc(x.name)}</b><br><small>${esc(x.type)} · Reg: ${esc(x.reg_no)}</small>`,
        `${esc(x.address)}<br><small>${esc(x.phone)}</small>`,
        `<select onchange="adminMoveStructure('${x.id}', this.value)">${muni(x.municipality)}</select>`,
        esc(x.status),
        others.length ? `<small>Others here: ${esc(others.join(", "))}</small>` : `<small>—</small>`,
        `<button class="btn btn-primary" onclick="decideStructure('${x.id}','approved')">Approve</button>
         <button class="btn btn-outline" onclick="decideStructure('${x.id}','returned')">Return</button>
         <button class="btn btn-danger" onclick="decideStructure('${x.id}','declined')">Decline</button>`
      ]);
    }
    h += `<div class="panel" style="max-width:100%;overflow-x:auto;">
      ${table(["Organisation","Address","Municipality","Status","Same-municipality overlaps","Actions"], rows)}
    </div>`;
  } else if (tab === "My roster") {
    const s = ok(await db.from("slots").select().eq("volunteer_id", user.id));
    h += `<div class="panel">${grid((d, hr) => s.filter(x => x.day === d && x.hour === hr).map(x => `${esc(x.task)}<br><small>${esc(x.place)}</small>`).join(""))}</div>`;
  } else if (tab === "Dashboard") {
    const [f, d, v, p] = await Promise.all(["donations","distributions","trips","payments"].map(async t => ok(await db.from(t).select())));
    const sum = (a, k) => a.reduce((n, r) => n + Number(r[k] || 0), 0);
    h += `<div class="panel" style="max-width:100%;">` + table(["Measure","Total"], [
      ["Parcels",sum(d,"parcels")],
      ["Families",sum(d,"families")],
      ["Homeless households",sum(d,"homeless_households")],
      ["Homeless people",sum(d,"homeless_people")],
      ["Funds received (R)",sum(f,"amount")],
      ["Approved payments (R)",sum(p.filter(x => x.status === "Approved"),"amount")]
    ]) + `</div>`;
  } else if (T[tab]) {
    const [t, w, cols] = T[tab], pay = t === "payments", rows = ok(await db.from(t).select().order("id", { ascending: false }));
    if (me.role === w || me.role === "admin" || me.platform_admin) {
      h += `<form class="panel" onsubmit="add(event,'${t}')">${cols.map(field).join("")}<button class="btn btn-primary">Save</button></form>`;
    }
    h += `<div class="panel" style="max-width:100%;overflow-x:auto;">` + table(cols, rows.map(r => cols.map(c => esc(r[c])))) + `</div>`;
  } else if (tab === "Users") {
    const u = ok(await db.from("profiles").select());
    h += `<div class="panel" style="max-width:100%;overflow-x:auto;">` + table(["Email","Role","Approved"], u.map(x => [
      esc(x.email),
      `<select onchange="change('profiles','${x.id}',{role:this.value})">${opts(ROLES, x.role)}</select>`,
      `<input type="checkbox" ${x.approved ? "checked" : ""} onchange="change('profiles','${x.id}',{approved:this.checked})">`
    ])) + `</div>`;
  }

  box.innerHTML = h;
}
window.portal = portal;

async function add(e, t) { e.preventDefault(); ok(await db.from(t).insert(values(e.target))); portal(); }
async function change(t, id, v) { ok(await db.from(t).update(v).eq("id", id)); portal(); }
window.add = add;
window.change = change;

// Boot
(async function boot() {
  if (!db) { load(); return; }
  if (window.location.hash.includes("access_token") || window.location.hash.includes("refresh_token")) {
    setTimeout(() => history.replaceState(null, "", window.location.pathname), 800);
  }
  db.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_IN" || event === "PASSWORD_RECOVERY" || event === "TOKEN_REFRESHED") load();
  });
  load();
})();