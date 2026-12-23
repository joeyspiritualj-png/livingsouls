// ============================================================
// LIVING SOULS — app.js (full: auth, admin dashboard, approvals, divert)
// ============================================================

const URL_ = "https://tjqdolsicbchmjkhqscu.supabase.co";
const KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRqcWRvbHNpY2JjaG1qa2hxc2N1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc0ODQ4NzUsImV4cCI6MjExMzA2MDg3NX0.aqTQFis1u27TCI6z7BCkV6geHQ_PS4GUeuDctKfQap4"; // <-- keep your full anon key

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
const table = (h, rows) => `<div class="s" style="overflow-x:auto"><table><tr>${h.map(x => `<th>${x}</th>`).join("")}</tr>${rows.map(r => `<tr>${r.map(x => `<td>${x}</td>`).join("")}</tr>`).join("")}</table></div>`;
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

let user, me, vol, tab = "Admin Dashboard", area = "City of Tshwane";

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

  // Password gate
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

  if (!me.structure_id && !me.platform_admin) {
    await chooseStructure(); scrollToAccount(); return;
  }

  // Check diverted status on applicant side
  if (me.structure_id) {
    const st = ok(await db.from("structures").select().eq("id", me.structure_id).single());
    if (st.status === "diverted" && st.diversion_status === "pending") {
      box.innerHTML = `<div class="panel">
        <h2>Diversion proposed for your organisation</h2>
        <p>Admin proposed moving <b>${esc(st.name)}</b> to:</p>
        <ul>
          <li><b>Municipality:</b> ${esc(st.diverted_municipality || "—")}</li>
          <li><b>Wards:</b> ${esc(st.diverted_wards || "—")}</li>
        </ul>
        <button class="btn btn-primary" onclick="respondDiversion('${st.id}', true)">Accept new area</button>
        <button class="btn btn-danger" onclick="respondDiversion('${st.id}', false)">Decline</button>
      </div>`;
      scrollToAccount();
      return;
    }
    if (st.status === "declined") {
      box.innerHTML = `<div class="panel">
        <h2>Registration not approved</h2>
        <p>Reason: ${esc(st.rejection_reason || "Not specified")}</p>
        <button class="btn btn-danger" onclick="db.auth.signOut().then(()=>location.reload())">Sign out</button>
      </div>`;
      scrollToAccount(); return;
    }
    if (st.status !== "approved" && !me.platform_admin) {
      box.innerHTML = `<div class="panel">
        <h2>Pending approval</h2>
        <p>Your organisation has been registered. A platform admin must approve your access.</p>
        <button class="btn btn-danger" onclick="db.auth.signOut().then(()=>location.reload())">Sign out</button>
      </div>`;
      scrollToAccount(); return;
    }
  }

  if (!vol && !me.platform_admin) { onboard(); scrollToAccount(); return; }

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

async function respondDiversion(s, accept) {
  ok(await db.rpc("respond_diversion", { s, accept }));
  load();
}
window.respondDiversion = respondDiversion;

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

async function decideStructure(s, decision, extra) {
  ok(await db.rpc("decide_structure", { s, decision }));
  await fetch("/api/structure-decision", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ structure_id: s, decision, ...extra })
  });
  portal();
}
window.decideStructure = decideStructure;

async function adminMoveAndDivert(s, newMuni, newWards) {
  ok(await db.rpc("admin_divert_structure", { s, new_muni: newMuni, new_wards: newWards }));
  await fetch("/api/structure-decision", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ structure_id: s, decision: "diverted", new_municipality: newMuni, new_wards: newWards })
  });
  portal();
}
window.adminMoveAndDivert = adminMoveAndDivert;

async function adminReject(s) {
  const reason = prompt("Reason for rejection:", "Area already well served / incomplete details");
  if (reason === null) return;
  ok(await db.rpc("admin_reject_structure", { s, reason }));
  await fetch("/api/structure-decision", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ structure_id: s, decision: "rejected", reason })
  });
  portal();
}
window.adminReject = adminReject;

async function saveNeeds(e) { e.preventDefault(); const { municipality, ward, ...data } = values(e.target); ok(await db.from("needs").insert({ municipality, ward, data })); alert("Saved."); portal(); }
async function addHousehold(e) { e.preventDefault(); const d = values(e.target); d.child_headed = !!d.child_headed; ok(await db.from("households").insert(d)); portal(); }
async function saveCapacity(e) { e.preventDefault(); ok(await db.from("capacity").upsert({ structure_id: me.structure_id, ...values(e.target), updated_at: new Date().toISOString() })); portal(); }
window.saveNeeds = saveNeeds; window.addHousehold = addHousehold; window.saveCapacity = saveCapacity;

const NEEDS = ["Households","Families","Individuals","Child-headed households","Elderly-headed households","Age 0 to 5","Primary school","Secondary school","School leavers","Adults","60 and over","Homeless","Living with disability","Unemployed adults","No income or grant","Family parcels","Street packs","Baby food packs","Special diets","Children's clothing","Adult clothing","Shoes","Blankets","School uniforms","School shoes","Stationery packs","School meals","No water","No cooking facilities","No electricity","Need shelter","Hygiene packs","Health or social work referrals"];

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

// ================= PORTAL & ADMIN DASHBOARD =================
async function portal() {
  const boss = me.approved && ["admin","scheduler"].includes(me.role);
  const tabs = [
    ...(me.platform_admin ? ["Admin Dashboard", "Approvals"] : []),
    ...(vol ? ["My roster"] : []),
    ...(me.approved ? ["Dashboard", ...Object.keys(T), "Needs analysis"] : []),
    ...(me.approved && ["admin","operations"].includes(me.role) ? ["Households"] : []),
    ...(boss ? ["Scheduler"] : []),
    ...(me.approved && me.role === "admin" ? ["Users"] : []),
    ...(me.platform_admin || (me.approved && me.role === "admin") ? ["Coverage"] : []),
    ...(me.approved && me.role === "admin" ? ["History"] : [])
  ];
  if (!tabs.includes(tab)) tab = tabs[0] || "Admin Dashboard";

  let h = `<div class="panel">
    <h2>${me.platform_admin ? "Platform Admin" : "Welcome to Living Souls NPO"}</h2>
    <p>Signed in as <b>${esc(user.email)}</b> ${me.platform_admin ? "· Platform Admin" : ""}</p>
    <button class="btn btn-danger" onclick="db.auth.signOut().then(()=>location.reload())">Sign out</button>
  </div>
  <div style="margin:16px 0;display:flex;gap:8px;flex-wrap:wrap;">` +
  tabs.map(t => `<button class="btn ${t===tab?'btn-primary':'btn-outline'}" onclick="tab='${t}';portal()">${t}</button>`).join("") +
  `</div>`;

  // ---- ADMIN DASHBOARD ----
  if (tab === "Admin Dashboard") {
    const [structures, profiles, volunteers, donations, payments, sponsors, resources, slots] = await Promise.all([
      db.from("structures").select().order("created_at", { ascending: false }),
      db.from("profiles").select(),
      db.from("volunteers").select(),
      db.from("donations").select(),
      db.from("payments").select(),
      db.from("sponsors").select(),
      db.from("resources").select(),
      db.from("slots").select()
    ]);
    const S = ok(structures), P = ok(profiles), V = ok(volunteers), D = ok(donations), Pay = ok(payments), Sp = ok(sponsors), Res = ok(resources), Sl = ok(slots);

    const totalFunding = D.reduce((n, r) => n + Number(r.amount || 0), 0) + Sp.reduce((n, r) => n + Number(r.amount || 0), 0);
    const totalSpent = Pay.reduce((n, r) => n + Number(r.amount || 0), 0);
    const balance = totalFunding - totalSpent;

    // Top 10 donors (from donations grouped by donor)
    const donorMap = {};
    D.forEach(r => { donorMap[r.donor] = (donorMap[r.donor] || 0) + Number(r.amount || 0); });
    const topDonors = Object.entries(donorMap).sort((a,b) => b[1]-a[1]).slice(0,10);

    // Top 10 sponsors
    const sponsorMap = {};
    Sp.forEach(r => { sponsorMap[r.name] = (sponsorMap[r.name] || 0) + Number(r.amount || 0); });
    const topSponsors = Object.entries(sponsorMap).sort((a,b) => b[1]-a[1]).slice(0,10);

    // Top volunteers by slot hours
    const volCount = {};
    Sl.forEach(s => { volCount[s.volunteer_id] = (volCount[s.volunteer_id] || 0) + 1; });
    const topVols = Object.entries(volCount).sort((a,b) => b[1]-a[1]).slice(0,10).map(([id, hrs]) => {
      const v = V.find(x => x.id === id);
      return [v ? v.name : id, hrs + " hrs"];
    });

    // Top NPOs by funding received / volunteers
    const topNpos = S.map(s => {
      const vols = V.filter(v => v.structure_id === s.id).length;
      const fund = D.filter(d => d.structure_id === s.id).reduce((n, r) => n + Number(r.amount || 0), 0)
                 + Sp.filter(sp => sp.structure_id === s.id).reduce((n, r) => n + Number(r.amount || 0), 0);
      return [s.name, s.municipality, vols, fund];
    }).sort((a,b) => b[3]-a[3]).slice(0,10);

    // Top spenders (structures by payments)
    const spenderMap = {};
    Pay.forEach(p => { const st = S.find(s => s.id === p.structure_id); const name = st ? st.name : "Unassigned"; spenderMap[name] = (spenderMap[name] || 0) + Number(p.amount || 0); });
    const topSpenders = Object.entries(spenderMap).sort((a,b) => b[1]-a[1]).slice(0,10);

    // Institutions detail rows
    const instRows = S.map(s => {
      const fund = D.filter(d => d.structure_id === s.id).reduce((n, r) => n + Number(r.amount || 0), 0)
                 + Sp.filter(sp => sp.structure_id === s.id).reduce((n, r) => n + Number(r.amount || 0), 0);
      const spent = Pay.filter(p => p.structure_id === s.id).reduce((n, r) => n + Number(r.amount || 0), 0);
      const vols = V.filter(v => v.structure_id === s.id).map(v => v.name).join(", ") || "—";
      const spNames = Sp.filter(sp => sp.structure_id === s.id).map(sp => sp.name).join(", ") || "—";
      const donors = [...new Set(D.filter(d => d.structure_id === s.id).map(d => d.donor))].join(", ") || "—";
      const resItems = Res.filter(r => r.structure_id === s.id).map(r => `${r.item} (${r.qty} ${r.unit || ""})`).join(", ") || "—";
      return [
        `<b>${esc(s.name)}</b><br><small>${esc(s.type)} · ${esc(s.reg_no)}</small>`,
        `${esc(s.municipality)}<br><small>Wards: ${esc(s.wards || "—")}</small>`,
        new Date(s.created_at).toLocaleString("en-ZA"),
        s.status,
        `R${fund.toLocaleString()}`,
        `R${spent.toLocaleString()}`,
        `R${(fund - spent).toLocaleString()}`,
        esc(resItems),
        esc(spNames),
        esc(donors),
        esc(vols)
      ];
    });

    h += `<div class="panel" style="max-width:100%;">
      <h3>Combined Sponsorship Funding: R${totalFunding.toLocaleString()} · Spent: R${totalSpent.toLocaleString()} · Balance: R${balance.toLocaleString()}</h3>
      ${table(["Top 10 Donors","Total (R)"], topDonors.map(([n,a]) => [esc(n), a.toLocaleString()]))}
      ${table(["Top 10 Sponsors","Total (R)"], topSponsors.map(([n,a]) => [esc(n), a.toLocaleString()]))}
      ${table(["Top 10 Volunteers","Hours"], topVols)}
      ${table(["Top 10 NPOs","Municipality","Volunteers","Funding (R)"], topNpos.map(([n,m,v,a]) => [esc(n), esc(m), v, a.toLocaleString()]))}
      ${table(["Top Spenders (encouraged)","Total (R)"], topSpenders.map(([n,a]) => [esc(n), a.toLocaleString()]))}
      <h3>All Institutions</h3>
      ${table(["Institution","Municipality / Wards","Registered","Status","Received","Spent","Balance","Resources","Sponsors","Donors","Volunteers"], instRows)}
    </div>`;

    h += `<form class="panel" onsubmit="add(event,'sponsors')">
      <h3>Add Sponsor</h3>
      <label>Sponsor name<input name="name" required></label>
      <label>Type<select name="type">${opts(["Corporate","Individual","Foundation","Church","Government"])}</select></label>
      <label>Amount (R)<input name="amount" type="number" min="0" required></label>
      <label>Date<input name="date" type="date" required></label>
      <button class="btn btn-primary">Save sponsor</button>
    </form>`;

    h += `<form class="panel" onsubmit="add(event,'resources')">
      <h3>Add Resource / Item</h3>
      <label>Item<input name="item" required></label>
      <label>Quantity<input name="qty" type="number" min="0" required></label>
      <label>Unit<input name="unit" placeholder="kg / boxes"></label>
      <label>Sponsor<input name="sponsor"></label>
      <label>Received<input name="received" type="date" required></label>
      <button class="btn btn-primary">Save resource</button>
    </form>`;
  }

  // ---- APPROVALS (Approve / Reject / Divert) ----
  else if (tab === "Approvals") {
    const list = ok(await db.from("structures").select().order("created_at", { ascending: false }));
    const rows = list.map(x => {
      const same = list.filter(s => s.municipality === x.municipality && s.status === "approved" && s.id !== x.id).map(s => s.name);
      return [
        `<b>${esc(x.name)}</b><br><small>${esc(x.type)} · Reg: ${esc(x.reg_no)}</small>`,
        `${esc(x.address)}<br><small>${esc(x.phone)}</small>`,
        `${esc(x.municipality)}<br><small>Wards: ${esc(x.wards || "—")}</small>`,
        new Date(x.created_at).toLocaleString("en-ZA"),
        esc(x.status),
        same.length ? `<small>Others: ${esc(same.join(", "))}</small>` : "—",
        `
        <button class="btn btn-primary" onclick="decideStructure('${x.id}','approved')">Approve</button>
        <button class="btn btn-danger" onclick="adminReject('${x.id}')">Reject</button>
        <details style="margin-top:6px"><summary style="cursor:pointer;color:var(--forest);font-size:.85rem">Divert</summary>
          <select id="div-m-${x.id}">${muni(x.municipality)}</select>
          <input id="div-w-${x.id}" placeholder="New wards (comma)" value="${esc(x.wards || "")}" style="margin-top:4px">
          <button class="btn btn-outline" style="margin-top:4px" onclick="adminMoveAndDivert('${x.id}', document.getElementById('div-m-${x.id}').value, document.getElementById('div-w-${x.id}').value)">Send diversion</button>
        </details>`
      ];
    });
    h += `<div class="panel" style="max-width:100%;overflow-x:auto;">
      ${table(["Organisation","Address","Municipality / Wards","Registered","Status","Same-municipality overlaps","Actions"], rows)}
    </div>`;
  }

  // ---- Other tabs (My roster, Dashboard, T, Needs, Households, Scheduler, Users, Coverage, History) ----
  else if (tab === "My roster") {
    const s = ok(await db.from("slots").select().eq("volunteer_id", user.id));
    h += `<div class="panel">${grid((d, hr) => s.filter(x => x.day === d && x.hour === hr).map(x => `${esc(x.task)}<br><small>${esc(x.place)}</small>`).join(""))}</div>`;
  } else if (tab === "Dashboard") {
    const [f, d, v, p] = await Promise.all(["donations","distributions","trips","payments"].map(async t => ok(await db.from(t).select())));
    const sum = (a, k) => a.reduce((n, r) => n + Number(r[k] || 0), 0);
    h += `<div class="panel">` + table(["Measure","Total"], [
      ["Parcels",sum(d,"parcels")],["Families",sum(d,"families")],["Homeless households",sum(d,"homeless_households")],["Homeless people",sum(d,"homeless_people")],["Funds received (R)",sum(f,"amount")],["Approved payments (R)",sum(p.filter(x => x.status === "Approved"),"amount")]
    ]) + `</div>`;
  } else if (T[tab]) {
    const [t, w, cols] = T[tab], pay = t === "payments", rows = ok(await db.from(t).select().order("id", { ascending: false }));
    if (me.role === w || me.role === "admin" || me.platform_admin) {
      h += `<form class="panel" onsubmit="add(event,'${t}')">${cols.map(field).join("")}<button class="btn btn-primary">Save</button></form>`;
    }
    h += `<div class="panel" style="overflow-x:auto">` + table(cols, rows.map(r => cols.map(c => esc(r[c])))) + `</div>`;
  } else if (tab === "Needs analysis") {
    const past = ok(await db.from("needs").select().order("updated_at", { ascending: false }));
    const last = past[0] || { data: {} };
    h += `<form class="panel" onsubmit="saveNeeds(event)"><label>Municipality<select name="municipality">${muni(last.municipality || vol?.municipality || area)}</select></label><label>Ward or area<input name="ward" required value="${esc(last.ward)}"></label>${NEEDS.map(n => `<label>${n}<input name="${n}" type="number" min="0" value="${esc(last.data[n])}"></label>`).join("")}<button class="btn btn-primary">Save</button></form>` + table(["Updated","Municipality","Ward","Households"], past.map(x => [new Date(x.updated_at).toLocaleDateString("en-ZA"), esc(x.municipality), esc(x.ward), esc(x.data.Households)]));
  } else if (tab === "Households") {
    const list = ok(await db.from("households").select().order("id", { ascending: false }));
    h += `<form class="panel" onsubmit="addHousehold(event)"><label>Municipality<select name="municipality">${muni(vol?.municipality || area)}</select></label><label>Street address<input name="address" required></label><label><input type="checkbox" name="child_headed" style="display:inline;width:auto"> A minor is heading this household</label><label>Adult contact (18+)<input name="adult_name"></label><label>Phone<input name="phone"></label><button class="btn btn-primary">Save</button></form>` + table(["Address","Contact","Consent","Follow-up"], list.map(x => [esc(x.address), esc(x.child_headed ? "Child-headed" : x.adult_name)+"<br>"+esc(x.phone), x.consent === "Given" ? "Given" : "Pending", x.case_status || "—"]));
  } else if (tab === "Users") {
    const u = ok(await db.from("profiles").select());
    h += `<div class="panel" style="overflow-x:auto">` + table(["Email","Role","Approved"], u.map(x => [esc(x.email), `<select onchange="change('profiles','${x.id}',{role:this.value})">${opts(ROLES, x.role)}</select>`, `<input type="checkbox" ${x.approved ? "checked" : ""} onchange="change('profiles','${x.id}',{approved:this.checked})">`])) + `</div>`;
  } else if (tab === "Coverage") {
    const c = ok(await db.rpc("coverage"));
    h += `<div class="panel" style="overflow-x:auto">` + table(["Municipality","Structures","Need","Capacity","Flag"], c.map(x => [esc(x.municipality), x.structures, x.need ?? "—", x.capacity, x.flag])) + `</div>`;
  } else if (tab === "History") {
    const log = ok(await db.from("audit_log").select().order("id", { ascending: false }).limit(100));
    h += `<div class="panel" style="overflow-x:auto">` + table(["When","Table","Action"], log.map(x => [new Date(x.at).toLocaleString("en-ZA"), x.table_name, x.action])) + `</div>`;
  }

  box.innerHTML = h;
}
window.portal = portal;

async function add(e, t) { e.preventDefault(); ok(await db.from(t).insert(values(e.target))); portal(); }
async function change(t, id, v) { ok(await db.from(t).update(v).eq("id", id)); portal(); }
window.add = add; window.change = change;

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