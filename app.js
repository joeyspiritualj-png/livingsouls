// ============================================================
// LIVING SOULS — app.js
// Full flow: email token link -> create password -> structure -> profile -> dashboard
// ============================================================

// 1. PASTE YOUR SUPABASE URL AND ANON KEY HERE:
const URL_ = "https://tjqdolsicbchmjkhqscu.supabase.co";
const KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRqcWRvbHNpY2JjaG1qa2hxc2N1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc0ODQ4NzUsImV4cCI6MjExMzA2MDg3NX0.aqTQFis1u27TCI6z7BCkV6geHQ_PS4GUeuDctKfQap4"; // <-- replace with your Supabase anon public key
// ============================================================

const db = URL_ && !URL_.includes("YOURPROJECT") ? supabase.createClient(URL_, KEY) : null;
window.db = db;

const $ = i => document.getElementById(i);
const box = $("account");
const authPanel = $("authPanel");

const esc = v => String(v ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const DAYS = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
const HOURS = [6,7,8,9];
const POS = ["Packing","Driver","Distribution","Field coordinator","Operations","Logistics","Finance admin","Accountant","Scheduler","Admin support (from home)"];
const ROLES = ["volunteer","leads","finance_admin","accountant","operations","logistics","scheduler","donor","admin"];

const opts = (a, sel) => a.map(x => `<option ${x === sel ? "selected" : ""}>${esc(x)}</option>`).join("");
const muni = sel => (window.MUNI ? Object.entries(MUNI).map(([p, a]) => `<optgroup label="${p}">${opts(a, sel)}</optgroup>`).join("") : "");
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
const ok = r => {
  if (r.error) {
    alert(r.error.message);
    throw r.error;
  }
  return r.data;
};
const values = f => Object.fromEntries(new FormData(f));

let user, me, vol, tab = "My roster", area = "City of Tshwane";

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
  const sec = document.getElementById("account-section");
  if (sec) sec.scrollIntoView({ behavior: "smooth", block: "start" });
}
window.scrollToAccount = scrollToAccount;

async function load() {
  if (!db) {
    if (box) box.innerHTML = `<div class="panel"><h2>Supabase not configured</h2><p>Add your Project URL and anon key at the top of app.js.</p></div>`;
    return;
  }

  const userRes = await db.auth.getUser();
  user = userRes.data.user;

  // 1. Not signed in -> show auth tabs
  if (!user) {
    if (authPanel) authPanel.style.display = "block";
    if (box) box.style.display = "none";
    return;
  }

  // 2. Signed in -> hide public auth tabs, show portal mount
  if (authPanel) authPanel.style.display = "none";
  if (box) box.style.display = "block";

  // 3. Ensure profile row exists
  let profileRes = await db.from("profiles").select().eq("id", user.id).maybeSingle();
  if (profileRes.error) {
    box.innerHTML = `<div class="panel"><h2>Error loading profile</h2><p>${esc(profileRes.error.message)}</p></div>`;
    return;
  }

  if (!profileRes.data) {
    await db.from("profiles").insert({ id: user.id, email: user.email });
    profileRes = await db.from("profiles").select().eq("id", user.id).single();
  }
  me = profileRes.data;

  // 4. First-time token link user: force password creation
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

  // 5. Password done: load volunteer record
  vol = ok(await db.from("volunteers").select().eq("id", user.id).maybeSingle());

  // 6. No structure yet -> join or register one
  if (!me.structure_id && !me.platform_admin) {
    chooseStructure();
    scrollToAccount();
    return;
  }

  // 7. No volunteer profile yet -> onboarding form
  if (!vol) {
    onboard();
    scrollToAccount();
    return;
  }

  // 8. All done -> portal/dashboard
  portal();
  scrollToAccount();
}
window.load = load;

async function setPw(e) {
  e.preventDefault();
  const { error } = await db.auth.updateUser({
    password: $("pw").value,
    data: { has_password: true }
  });
  if (error) { alert(error.message); return; }
  load();
}
window.setPw = setPw;

async function chooseStructure() {
  const list = ok(await db.rpc("list_structures"));
  box.innerHTML = `
    <form class="panel" onsubmit="join(event)">
      <h2>Volunteer with a structure</h2>
      <label>Choose structure
        <select name="s" required>
          <option value="">Choose</option>
          ${list.map(x => `<option value="${x.id}">${esc(x.name)} (${esc(x.municipality)})</option>`).join("")}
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

async function join(e) {
  e.preventDefault();
  ok(await db.rpc("join_structure", values(e.target)));
  load();
}
window.join = join;

async function registerStructure(e) {
  e.preventDefault();
  ok(await db.rpc("register_structure", { d: values(e.target) }));
  load();
}
window.registerStructure = registerStructure;

const NEEDS = ["Households","Families","Individuals","Child-headed households","Elderly-headed households","Age 0 to 5","Primary school","Secondary school","School leavers","Adults","60 and over","Homeless","Living with disability","Unemployed adults","No income or grant","Family parcels","Street packs","Baby food packs","Special diets","Children's clothing","Adult clothing","Shoes","Blankets","School uniforms","School shoes","Stationery packs","School meals","No water","No cooking facilities","No electricity","Need shelter","Hygiene packs","Health or social work referrals"];

async function saveNeeds(e) {
  e.preventDefault();
  const { municipality, ward, ...data } = values(e.target);
  ok(await db.from("needs").insert({ municipality, ward, data }));
  alert("Saved.");
  portal();
}
window.saveNeeds = saveNeeds;

async function decideStructure(s, decision) {
  ok(await db.rpc("decide_structure", { s, decision }));
  portal();
}
window.decideStructure = decideStructure;

async function addHousehold(e) {
  e.preventDefault();
  const d = values(e.target);
  d.child_headed = !!d.child_headed;
  ok(await db.from("households").insert(d));
  portal();
}
window.addHousehold = addHousehold;

async function saveCapacity(e) {
  e.preventDefault();
  ok(await db.from("capacity").upsert({ structure_id: me.structure_id, ...values(e.target), updated_at: new Date().toISOString() }));
  portal();
}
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
  const r = await fetch("/api/roster", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + data.session.access_token },
    body: JSON.stringify({ id })
  });
  alert(r.ok ? "Agreement and schedule emailed." : "Saved, but the email failed. Please contact livingsouls@gmail.com.");
}
window.sendSchedule = sendSchedule;

async function portal() {
  const boss = me.approved && ["admin","scheduler"].includes(me.role);
  const tabs = [
    "My roster",
    ...(me.approved ? ["Dashboard", ...Object.keys(T)] : []),
    ...(me.approved ? ["Needs analysis"] : []),
    ...(me.approved && ["admin","operations"].includes(me.role) ? ["Households"] : []),
    ...(boss ? ["Scheduler"] : []),
    ...(me.approved && me.role === "admin" ? ["Users"] : []),
    ...(me.platform_admin || (me.approved && me.role === "admin") ? ["Coverage"] : []),
    ...(me.approved && me.role === "admin" ? ["History"] : []),
    ...(me.platform_admin ? ["Approvals"] : [])
  ];

  let h = `<h2>Welcome to Living Souls NPO, ${esc(vol.name)}</h2>
    <p>Your volunteer position is <b>${esc(vol.position)}</b>. ${me.approved ? "Access: " + me.role : "An admin still has to approve your access."}
    <button class="btn" onclick="db.auth.signOut().then(load)">Sign out</button></p>` +
    tabs.map(t => `<button class="btn" onclick="tab='${t}';portal()">${t}</button>`).join("");

  if (tab === "My roster") {
    const s = ok(await db.from("slots").select().eq("volunteer_id", user.id));
    h += `<p>${esc(vol.municipality)}, this week</p>` + grid((d, hr) => s.filter(x => x.day === d && x.hour === hr).map(x => `${esc(x.task)}<br><small>${esc(x.place)}</small>`).join(""));
  } else if (tab === "Dashboard") {
    const [f, d, v, p] = await Promise.all(["donations","distributions","trips","payments"].map(async t => ok(await db.from(t).select())));
    const sum = (a, k) => a.reduce((n, r) => n + Number(r[k] || 0), 0);
    const cars = t => new Set(v.filter(r => r.type === t).map(r => r.vehicle)).size;
    h += table(["Measure","Total"], [
      ["Parcels",sum(d,"parcels")],
      ["Families",sum(d,"families")],
      ["Homeless households",sum(d,"homeless_households")],
      ["Homeless people",sum(d,"homeless_people")],
      ["Funds received (R)",sum(f,"amount")],
      ["Approved payments (R)",sum(p.filter(x => x.status === "Approved"),"amount")],
      ["Private vehicles",cars("Private")],
      ["Hired vehicles",cars("Hired")],
      ["Petrol (R)",sum(v,"petrol")],
      ["Hire cost (R)",sum(v,"hire")]
    ]) + table(["Donor","Amount","Date"], f.map(r => [esc(r.donor), esc(r.amount), r.date]));
  } else if (T[tab]) {
    const [t, w, cols] = T[tab], pay = t === "payments", rows = ok(await db.from(t).select().order("id", { ascending: false }));
    if (me.role === w || (me.role === "admin" && !pay)) {
      h += `<form class="panel" onsubmit="add(event,'${t}')">${cols.map(field).join("")}<button class="btn btn-primary">Save</button></form>`;
    }
    h += table(pay ? [...cols, "Status"] : cols, rows.map(r => [
      ...cols.map(c => esc(r[c])),
      ...(pay ? [r.status === "Pending" && me.role === "accountant"
        ? `<button onclick="decide(${r.id},'Approved')">Approve</button> <button onclick="decide(${r.id},'Rejected')">Reject</button>`
        : r.status] : [])
    ]));
  } else if (tab === "Scheduler") {
    const people = ok(await db.from("volunteers").select("*, slots(*)").eq("municipality", area));
    const ops = ok(await db.from("distributions").select().eq("municipality", area));
    const centres = ok(await db.from("centres").select().order("name"));
    const sites = centres.filter(c => c.municipality === area);
    const prov = window.MUNI ? Object.keys(MUNI).find(p => MUNI[p].includes(area)) : null;
    const free = centres.filter(c => !c.municipality && (prov === "Metros" || c.province === prov));
    const slots = people.flatMap(p => p.slots.map(s => ({ ...s, who: p.name })));

    h += `<datalist id="sites"><option value="Home">${sites.map(c => `<option value="${esc(c.name)}">`).join("")}</datalist>`;
    h += `<label>Municipality<select onchange="area=this.value;portal()">${muni(area)}</select></label>`;
    h += `<h3>Distribution centres</h3>` + (sites.length
      ? table(["Centre", ...DAYS], sites.map(c => [
          `${esc(c.name)} <small>(${esc(c.note || "added")})</small><br><input value="${esc(c.address)}" placeholder="Street address" aria-label="Address" onchange="change('centres',${c.id},{address:this.value})">`,
          ...DAYS.map((_, d) => slots.filter(s => s.place === c.name && s.day === d).map(s => `${esc(s.who)} ${hh(s.hour)}`).join("<br>"))
        ]))
      : `<p>No centre is linked to this municipality yet. Link one or add a hall or church.</p>`);
    h += `<label>Link a Thusong centre<select onchange="change('centres',this.value,{municipality:area})"><option value="">Choose</option>${free.map(c => `<option value="${c.id}">${esc(c.name)} (${c.province})</option>`).join("")}</select></label>`;
    h += `<form onsubmit="addSite(event)"><label>Or add another public site<input name="name" required></label><button class="btn">Add site</button></form><h3>Volunteer times</h3>`;
    h += grid((d, hr) => people.flatMap(p => p.slots.filter(s => s.day === d && s.hour === hr).map(s => `<p>${esc(p.name)}<br><small>${esc(p.position)}: ${esc(s.task)}, ${esc(s.place)}</small></p>`)).join(""));
    h += people.map(p => `<div class="panel"><b>${esc(p.name)}</b><label>Position<select onchange="change('volunteers','${p.id}',{position:this.value})">${opts(POS, p.position)}</select></label>` +
      table(["Day","Time","Task","Place",""], p.slots.map(s => [
        `<select onchange="change('slots',${s.id},{day:this.selectedIndex})">${opts(DAYS, DAYS[s.day])}</select>`,
        `<select onchange="change('slots',${s.id},{hour:6+this.selectedIndex})">${opts(HOURS.map(hh), hh(s.hour))}</select>`,
        ...["task","place"].map(k => `<input value="${esc(s[k])}" aria-label="${k}" ${k === "place" ? 'list="sites"' : ""} onchange="change('slots',${s.id},{${k}:this.value})">`),
        `<button onclick="drop(${s.id})">Remove</button>`
      ])) + `<button class="btn" onclick="sendSchedule('${p.id}')">Email updated schedule</button></div>`).join("");
    h += `<h3>Operations here</h3>` + table(["Date","Site","Parcels","Families","Homeless people"], ops.map(o => [o.date, esc(o.site), o.parcels, o.families, o.homeless_people]));
  } else if (tab === "Needs analysis") {
    const past = ok(await db.from("needs").select().order("updated_at", { ascending: false }));
    const last = past[0] || { data: {} };
    h += `<form class="panel" onsubmit="saveNeeds(event)"><label>Municipality<select name="municipality">${muni(last.municipality || vol.municipality)}</select></label><label>Ward or area<input name="ward" required value="${esc(last.ward)}"></label>${NEEDS.map(n => `<label>${n}<input name="${n}" type="number" min="0" value="${esc(last.data[n])}"></label>`).join("")}<button class="btn btn-primary">Save</button></form>` + table(["Updated","Municipality","Ward","Households"], past.map(x => [new Date(x.updated_at).toLocaleDateString("en-ZA"), esc(x.municipality), esc(x.ward), esc(x.data.Households)]));
  } else if (tab === "Households") {
    const list = ok(await db.from("households").select().order("child_headed", { ascending: false }).order("id", { ascending: false }));
    const open = list.filter(x => x.case_status === "Call social worker").length;
    h += (open ? `<p class="panel"><b>${open} child-headed household(s) still need a social worker called today.</b> In danger: police 10111, Childline 116.</p>` : "")
      + `<form class="panel" onsubmit="addHousehold(event)"><label>Municipality<select name="municipality">${muni(vol.municipality)}</select></label><label>Street address<input name="address" required></label><label><input type="checkbox" name="child_headed" style="display:inline;width:auto" onchange="this.form.adult_name.disabled=this.checked;if(this.checked)alert('Give the food now. Record no child names. Call a social worker today.')"> A minor is heading this household</label><label>Adult contact (18+)<input name="adult_name"></label><label>Phone to reach the household<input name="phone"></label><button class="btn btn-primary">Save</button></form>`
      + table(["Address","Contact","Consent","Child protection follow-up"], list.map(x => {
          const set = k => `onchange="change('households',${x.id},{${k}:this.value||null})"`;
          return [
            esc(x.address) + (x.possible_duplicate ? "<br><b>Possible duplicate: confirm</b>" : ""),
            esc(x.child_headed ? "Child-headed" : x.adult_name) + "<br>" + esc(x.phone),
            x.consent === "Given" ? "Given" : `<button onclick="change('households',${x.id},{consent:'Given'})">Record consent</button>`,
            x.child_headed ? `<select aria-label="Status" ${set("case_status")}>${opts(["Call social worker","Social worker called","Assessed","Referred","Closed"], x.case_status)}</select><input aria-label="Social worker" placeholder="Social worker" value="${esc(x.social_worker)}" ${set("social_worker")}><input aria-label="Who consented" placeholder="Who consented, and their authority" value="${esc(x.consent_by)}" ${set("consent_by")}><label>Follow up<input type="date" value="${esc(x.follow_up)}" ${set("follow_up")}></label>` : ""
          ];
        }));
  } else if (tab === "Coverage") {
    const c = ok(await db.rpc("coverage"));
    const o = ok(await db.rpc("overlaps"));
    const prov = m => window.MUNI ? Object.keys(MUNI).find(p => MUNI[p].includes(m)) : null;
    const spare = c.filter(x => x.flag === "Concentrated");
    const advice = x => !["Gap","Under-served"].includes(x.flag) ? "" : spare.filter(y => prov(y.municipality) === prov(x.municipality)).map(y => `Ask structures in ${esc(y.municipality)} (spare ${y.capacity - y.need})`).join("<br>") || "Recruit or support a local structure";
    const total = window.MUNI ? Object.values(MUNI).flat().length : 0;

    if (me.approved) {
      h += `<form class="panel" onsubmit="saveCapacity(event)"><label>Municipality<select name="municipality">${muni(vol.municipality)}</select></label><label>Family parcels your structure can deliver per month<input name="parcels" type="number" min="0" required></label><button class="btn btn-primary">Save capacity</button></form>`;
    }
    h += `<p><b>${total - c.filter(x => x.structures > 0).length} of ${total} municipalities have no active structure.</b></p>`
      + table(["Municipality","Structures","Need","Capacity","Coverage","Flag","Suggestion"], c.map(x => [esc(x.municipality), x.structures, x.need ?? "Not captured", x.capacity, x.need > 0 ? Math.round(100 * x.capacity / x.need) + "%" : "Unknown", x.flag, advice(x)]))
      + `<h3>Overlaps</h3>` + table(["Site","Day","Organisations"], o.map(x => [esc(x.place), DAYS[x.day], esc(x.organisations)]));
  } else if (tab === "History") {
    const log = ok(await db.from("audit_log").select().order("id", { ascending: false }).limit(100));
    h += table(["When","Record","Action","Before","After"], log.map(x => [new Date(x.at).toLocaleString("en-ZA"), x.table_name, x.action, esc(x.old_row && JSON.stringify(x.old_row)), esc(x.new_row && JSON.stringify(x.new_row))]));
  } else if (tab === "Approvals") {
    const list = ok(await db.from("structures").select().order("name"));
    h += table(["Organisation","Type","Reg. number","Address","Municipality","Status",""], list.map(x => [
      ...[x.name, x.type, x.reg_no, x.address, x.municipality, x.status].map(esc),
      ["approved","returned","declined"].map(d => `<button onclick="decideStructure('${x.id}','${d}')">${d}</button>`).join(" ")
    ]));
  } else if (tab === "Users") {
    const u = ok(await db.from("profiles").select());
    h += table(["Email","Role","Approved"], u.map(x => [
      esc(x.email),
      `<select onchange="change('profiles','${x.id}',{role:this.value})">${opts(ROLES, x.role)}</select>`,
      `<input type="checkbox" ${x.approved ? "checked" : ""} onchange="change('profiles','${x.id}',{approved:this.checked})">`
    ]));
  }

  box.innerHTML = h;
}
window.portal = portal;

async function add(e, t) { e.preventDefault(); ok(await db.from(t).insert(values(e.target))); portal(); }
async function addSite(e) { e.preventDefault(); ok(await db.from("centres").insert({ ...values(e.target), municipality: area })); portal(); }
async function decide(id, status) { ok(await db.from("payments").update({ status, approved_by: user.id }).eq("id", id)); portal(); }
async function change(t, id, v) { ok(await db.from(t).update(v).eq("id", id)); portal(); }
async function drop(id) { ok(await db.from("slots").delete().eq("id", id)); portal(); }

window.add = add;
window.addSite = addSite;
window.decide = decide;
window.change = change;
window.drop = drop;

// Boot
(async function boot() {
  if (!db) { load(); return; }

  // If URL has auth tokens from the magic-link redirect, clean the hash after Supabase parses it
  if (window.location.hash.includes("access_token") || window.location.hash.includes("refresh_token")) {
    setTimeout(() => {
      history.replaceState(null, "", window.location.pathname);
    }, 1000);
  }

  db.auth.onAuthStateChange((event, session) => {
    console.log("Auth event:", event, session?.user?.email);
    if (event === "SIGNED_IN" || event === "PASSWORD_RECOVERY" || event === "TOKEN_REFRESHED") {
      load();
    }
  });

  load();
})();