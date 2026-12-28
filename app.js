// ============================================================
// LIVING SOULS — app.js (Full: Municipality Intelligence + Data Import)
// ============================================================

const URL_ = "https://tjqdolsicbchmjkhqscu.supabase.co";
const KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRqcWRvbHNpY2JjaG1qa2hxc2N1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc0ODQ4NzUsImV4cCI6MjExMzA2MDg3NX0.aqTQFis1u27TCI6z7BCkV6geHQ_PS4GUeuDctKfQap4"; // <-- PASTE YOUR FULL SUPABASE ANON KEY

const db = URL_ && !URL_.includes("YOURPROJECT") ? supabase.createClient(URL_, KEY) : null;
window.db = db;

const $ = i => document.getElementById(i);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const opts = (a, sel) => a.map(x => `<option ${x === sel ? "selected" : ""}>${esc(x)}</option>`).join("");
const DAYS = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
const HOURS = [6,7,8,9];
const POS = ["Packing","Driver","Distribution","Field coordinator","Operations","Logistics","Finance admin","Accountant","Scheduler","Admin support (from home)"];
const ROLES_ALL = ["volunteer","leads","finance_admin","accountant","operations","logistics","scheduler","donor","admin","platform_admin"];
const ROLES_FOR_ADMIN = ["volunteer","leads","finance_admin","accountant","operations","logistics","scheduler","donor"];

const muni = sel => {
  if (window.MUNI) return Object.entries(MUNI).map(([p, a]) => `<optgroup label="${p}">${opts(a, sel)}</optgroup>`).join("");
  return opts(["City of Tshwane","City of Johannesburg","City of Cape Town","City of Ekurhuleni","eThekwini","Nelson Mandela Bay","Buffalo City","Mangaung"], sel);
};

const ok = r => { if (r.error) { alert(r.error.message); throw r.error; } return r.data; };
const values = f => Object.fromEntries(new FormData(f));
const hh = h => String(h).padStart(2, "0") + "H00";
function fmtR(n) { return "R " + Number(n || 0).toLocaleString("en-ZA", { maximumFractionDigits: 0 }); }
function fmtN(n) { return Number(n || 0).toLocaleString("en-ZA"); }
function fmtPct(n) { return n == null || n === "" ? "—" : (Number(n)*100).toFixed(1) + "%"; }
function fmtDT(iso) { return iso ? new Date(iso).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" }) : "—"; }
function monthKey(d) { const x = new Date(d || Date.now()); return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,"0")}`; }
function monthLabel(k) { const [y,m] = k.split("-"); return new Date(y, m-1, 1).toLocaleString("en-ZA", { month: "short" }); }

let user, me, vol, activeNav = "dashboard";

// ================= BOOT & GATE =================
async function load() {
  if (!db) return;
  const userRes = await db.auth.getUser();
  user = userRes.data.user;

  const pub = $("publicView"), app = $("appView"), gate = $("gateView");
  pub.classList.add("hidden"); app.classList.add("hidden"); gate.classList.add("hidden");
  if (!user) { pub.classList.remove("hidden"); return; }

  let pRes = await db.from("profiles").select().eq("id", user.id).maybeSingle();
  if (!pRes.data) {
    await db.from("profiles").insert({ id: user.id, email: user.email });
    pRes = await db.from("profiles").select().eq("id", user.id).single();
  }
  me = pRes.data;

  if (user.user_metadata?.has_password !== true) {
    gate.classList.remove("hidden");
    $("gateBox").innerHTML = `<div class="auth-wrap"><h2>Create your password</h2>
      <p style="font-size:.92rem;color:var(--muted);margin-top:4px;">Choose a password (min 8 characters).</p>
      <form onsubmit="setPw(event)"><label>New password</label>
        <input id="pw" type="password" minlength="8" required>
        <button class="btn btn-primary btn-block" style="margin-top:16px;">Save password & continue</button></form></div>`;
    return;
  }

  try {
    await db.rpc("claim_invitation");
    pRes = await db.from("profiles").select().eq("id", user.id).single();
    me = pRes.data;
  } catch (_) {}

  const isLivingSoulsAdmin = me.platform_admin || me.role === "admin";
  if (isLivingSoulsAdmin && me.admin_profile_completed !== true) {
    gate.classList.remove("hidden");
    $("gateBox").innerHTML = `<form class="auth-wrap" onsubmit="saveAdminProfile(event)">
      <h2>Your administrator profile</h2>
      <label>Full name</label><input name="full_name" required value="${esc(user.user_metadata?.full_name || "")}">
      <label>Phone</label><input name="admin_phone" required>
      <label>Your role</label><select name="admin_kind" required>
        <option value="platform_admin" ${me.platform_admin ? "selected" : ""}>Platform Admin (Executive)</option>
        <option value="admin" ${!me.platform_admin ? "selected" : ""}>Admin</option></select>
      <label>Region / Area (optional)</label><input name="admin_region">
      <button class="btn btn-primary btn-block" style="margin-top:16px;">Save & continue</button></form>`;
    return;
  }

  vol = ok(await db.from("volunteers").select().eq("id", user.id).maybeSingle());

  if (!isLivingSoulsAdmin) {
    if (!me.structure_id) { gate.classList.remove("hidden"); await renderChooseStructureGate(); return; }
    const st = ok(await db.from("structures").select().eq("id", me.structure_id).single());
    if (st.status === "diverted" && st.diversion_status === "pending") {
      gate.classList.remove("hidden");
      $("gateBox").innerHTML = `<div class="auth-wrap"><h2>Proposed relocation for ${esc(st.name)}</h2>
        <div style="background:var(--cream);padding:12px;border-radius:8px;font-size:.92rem;margin-top:10px;">
          <div><b>Municipality:</b> ${esc(st.diverted_municipality || "—")}</div>
          <div><b>Wards:</b> ${esc(st.diverted_wards || "—")}</div>
        </div>
        <div style="display:flex;gap:10px;margin-top:16px;">
          <button class="btn btn-primary" onclick="respondDiversion('${st.id}', true)">Accept relocation</button>
          <button class="btn btn-danger" onclick="respondDiversion('${st.id}', false)">Decline</button>
        </div></div>`;
      return;
    }
    if (st.status === "declined") {
      gate.classList.remove("hidden");
      $("gateBox").innerHTML = `<div class="auth-wrap"><h2>Registration not approved</h2>
        <p style="margin:10px 0;">Reason: ${esc(st.rejection_reason || "Not specified")}</p>
        <button class="btn btn-danger" onclick="signOut()">Sign out</button></div>`;
      return;
    }
    if (st.status !== "approved") {
      gate.classList.remove("hidden");
      $("gateBox").innerHTML = `<div class="auth-wrap"><h2>Pending approval</h2>
        <p style="margin:10px 0;">Your organisation <b>${esc(st.name)}</b> is awaiting approval.</p>
        <button class="btn btn-danger" onclick="signOut()">Sign out</button></div>`;
      return;
    }
    if (!vol) { gate.classList.remove("hidden"); renderOnboardGate(); return; }
  }

  app.classList.remove("hidden");
  activeNav = "dashboard";
  await buildSidebar();
  await renderWorkspace();
}
window.load = load;

async function signOut() { await db.auth.signOut(); location.reload(); }
window.signOut = signOut;

async function setPw(e) {
  e.preventDefault();
  const { error } = await db.auth.updateUser({ password: $("pw").value, data: { has_password: true } });
  if (error) { alert(error.message); return; }
  load();
}
window.setPw = setPw;

async function saveAdminProfile(e) {
  e.preventDefault();
  const f = values(e.target);
  try {
    ok(await db.from("profiles").update({
      admin_phone: f.admin_phone,
      admin_region: f.admin_region || null,
      admin_kind: f.admin_kind,
      admin_profile_completed: true
    }).eq("id", user.id));
    await db.auth.updateUser({ data: { full_name: f.full_name } });
    load();
  } catch (err) { alert("Save failed: " + err.message); }
}
window.saveAdminProfile = saveAdminProfile;

async function respondDiversion(s, accept) { ok(await db.rpc("respond_diversion", { s, accept })); load(); }
window.respondDiversion = respondDiversion;

async function renderChooseStructureGate() {
  const list = ok(await db.rpc("list_structures"));
  const structureOptions = list.length
    ? list.map(x => `<option value="${x.id}">${esc(x.name)} (${esc(x.municipality)})</option>`).join("")
    : `<option value="">No approved structures yet — register yours below</option>`;
  $("gateBox").innerHTML = `
    <form class="auth-wrap" style="margin-bottom:18px;" onsubmit="join(event)">
      <h2>Volunteer with a structure</h2>
      <label>Choose structure</label><select name="s" required><option value="">Choose</option>${structureOptions}</select>
      <button class="btn btn-primary btn-block" style="margin-top:14px;">Join</button>
    </form>
    <form class="auth-wrap" onsubmit="registerStructure(event)">
      <h2>Or register your organisation</h2>
      <label>Name</label><input name="name" required>
      <label>Type</label><select name="type">${opts(["NPO","NPC","NGO","Church","Trust"])}</select>
      <label>Registration number</label><input name="reg_no" required>
      <label>Street address</label><input name="address" required>
      <label>Phone</label><input name="phone" required>
      <label>Municipality</label><select name="municipality">${muni("City of Tshwane")}</select>
      <label>Wards served</label><input name="wards">
      <button class="btn btn-primary btn-block" style="margin-top:14px;">Register organisation</button>
    </form>`;
}

function renderOnboardGate() {
  $("gateBox").innerHTML = `<form class="auth-wrap" onsubmit="registerVolunteer(event)">
    <h2>Your volunteer profile</h2>
    <label>Full name</label><input name="name" required value="${esc(user.user_metadata?.full_name || "")}">
    <label>Home address</label><input name="address" required>
    <label>SA ID or passport number</label><input name="id_number" required pattern="[A-Za-z0-9]{6,13}">
    <label>Position</label><select name="position">${opts(POS)}</select>
    <label>Municipality</label><select name="municipality">${muni("City of Tshwane")}</select>
    <label>Availability</label>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0;">
      ${DAYS.map((d, i) => `<label style="display:inline-flex;align-items:center;gap:4px;margin:0;font-weight:400;font-size:.82rem;background:var(--cream);padding:5px 9px;border-radius:6px;"><input type="checkbox" class="av" value="${i}-6" style="width:auto;"> ${d} 06H</label>`).join("")}
    </div>
    <label style="display:flex;align-items:flex-start;gap:8px;font-weight:400;font-size:.86rem;">
      <input type="checkbox" required style="width:auto;margin-top:3px;">I offer my time freely, without pay, and agree to Living Souls keeping these details.</label>
    <button class="btn btn-primary btn-block" style="margin-top:14px;">Sign and submit</button></form>`;
}

async function join(e) { e.preventDefault(); ok(await db.rpc("join_structure", values(e.target))); load(); }
async function registerStructure(e) { e.preventDefault(); ok(await db.rpc("register_structure", { d: values(e.target) })); load(); }
async function registerVolunteer(e) {
  e.preventDefault();
  const picked = [...document.querySelectorAll(".av:checked")].map(x => x.value.split("-"));
  if (!picked.length) return alert("Tick at least one availability slot.");
  ok(await db.from("volunteers").insert({ id: user.id, email: user.email, ...values(e.target) }));
  ok(await db.from("slots").insert(picked.map(([day, hour]) => ({ volunteer_id: user.id, day: Number(day), hour: Number(hour), task: "General", place: "To be assigned" }))));
  load();
}
window.join = join; window.registerStructure = registerStructure; window.registerVolunteer = registerVolunteer;

// ================= SIDEBAR =================
async function buildSidebar() {
  $("sideEmail").textContent = user.email;
  const isAdmin = me.platform_admin || me.role === "admin";
  $("sideRole").textContent = me.platform_admin ? "Platform Executive Admin" : (me.role === "admin" ? "Organisation Admin" : (me.approved ? me.role.replace("_"," ") : "Pending Role"));

  const pendingCount = isAdmin
    ? (await db.from("structures").select("id").in("status", ["pending", "diverted"])).data?.length || 0
    : 0;

  const groups = [];
  if (isAdmin) {
    groups.push({ title: "Executive", items: [
      { id: "dashboard", label: me.platform_admin ? "Executive Dashboard" : "Admin Dashboard" },
      { id: "trackers", label: "Tracker Management" },
      { id: "approvals", label: "Registrations & Approvals", badge: pendingCount || null },
      { id: "stakeholders", label: "Stakeholders & Sponsors" },
      { id: "network", label: "NPO & NGO Network" },
      { id: "municipalities", label: "Municipalities" }
    ]});
    groups.push({ title: "Governance", items: [
      { id: "users", label: "Users & Invitations" },
      { id: "coverage", label: "Municipal Coverage" },
      { id: "history", label: "Audit Log" },
      ...(me.platform_admin ? [{ id: "data-import", label: "Data Import" }] : [])
    ]});
    groups.push({ title: "Own Organisation", items: [
      { id: "org-dashboard", label: "My NPO Dashboard" },
      { id: "roster", label: "My Roster" },
      { id: "funds", label: "Funds & Donations" },
      { id: "sponsors", label: "Sponsors" },
      { id: "resources", label: "Resources & Stock" },
      { id: "payments", label: "Expenses & Payments" },
      { id: "distributions", label: "Distributions" },
      { id: "vehicles", label: "Vehicles & Trips" },
      { id: "needs", label: "Needs Analysis" },
      { id: "households", label: "Households" },
      { id: "scheduler", label: "Scheduler" },
      { id: "team", label: "Our Volunteers" }
    ]});
  } else {
    groups.push({ title: "My Workspace", items: [
      { id: "org-dashboard", label: "My Dashboard" },
      { id: "roster", label: "My Roster" },
      { id: "needs", label: "Needs Analysis" }
    ]});
    if (["finance_admin","operations","logistics","accountant","scheduler"].includes(me.role)) {
      groups.push({ title: "Organisation Operations", items: [
        { id: "trackers", label: "Tracker Management" },
        { id: "municipalities", label: "Municipalities" },
        { id: "funds", label: "Funds & Donations" },
        { id: "sponsors", label: "Sponsors" },
        { id: "resources", label: "Resources & Stock" },
        { id: "payments", label: "Expenses & Payments" },
        { id: "distributions", label: "Distributions" },
        { id: "vehicles", label: "Vehicles & Trips" },
        { id: "households", label: "Households" }
      ]});
    }
  }

  $("sidebarNav").innerHTML = groups.map(g => `
    <div class="side-group">
      <div class="side-group-title">${g.title}</div>
      ${g.items.map(it => `<div class="side-item ${activeNav === it.id ? "active" : ""}" onclick="navigate('${it.id}')">
        <span>${it.label}</span>${it.badge ? `<span class="side-badge">${it.badge}</span>` : ""}</div>`).join("")}
    </div>`).join("");
}

function navigate(id) { activeNav = id; buildSidebar().then(renderWorkspace); }
window.navigate = navigate;

// ================= ROUTER =================
async function renderWorkspace() {
  const ws = $("workspace");
  const isAdmin = me.platform_admin || me.role === "admin";
  const titleMap = {
    dashboard: me.platform_admin ? "Executive Dashboard" : (isAdmin ? "Admin Dashboard" : "My Dashboard"),
    trackers: "Tracker Management", "tracker-detail": "Tracker",
    approvals: "Registrations & Approvals", stakeholders: "Stakeholders & Sponsors",
    network: "NPO & NGO Network", municipalities: "Municipalities",
    "municipality-detail": "Municipality Detail",
    "data-import": "Data Import",
    "org-dashboard": "My NPO Dashboard", roster: "My Roster", needs: "Needs Analysis",
    funds: "Funds & Donations", sponsors: "Sponsors", resources: "Resources & Stock",
    payments: "Expenses & Payments", distributions: "Distributions",
    vehicles: "Vehicles & Trips", households: "Households", scheduler: "Scheduler",
    team: "Our Volunteers", users: "Users & Invitations", coverage: "Municipal Coverage",
    history: "Audit Log"
  };
  $("pageTitle").textContent = titleMap[activeNav] || activeNav;
  $("topbarMeta").textContent = me.platform_admin ? "Platform-wide" : (isAdmin ? "Admin visibility" : "Structure portal");
  ws.innerHTML = `<div class="dash-card">Loading...</div>`;
  try {
    if (activeNav === "dashboard") await renderExecutiveDashboard(ws);
    else if (activeNav === "trackers") await renderTrackers(ws);
    else if (activeNav === "tracker-detail") await renderTrackerDetail(ws);
    else if (activeNav === "approvals") await renderApprovals(ws);
    else if (activeNav === "stakeholders") await renderStakeholders(ws);
    else if (activeNav === "network") await renderNetwork(ws);
    else if (activeNav === "municipalities") await renderMunicipalities(ws);
    else if (activeNav === "municipality-detail") await renderMunicipalityDetail(ws);
    else if (activeNav === "data-import") await renderDataImport(ws);
    else if (activeNav === "org-dashboard") await renderOrgDashboard(ws);
    else if (activeNav === "roster") await renderRoster(ws);
    else if (activeNav === "needs") await renderNeeds(ws);
    else if (activeNav === "funds") await renderRecordTab(ws, "donations", ["donor","amount","date"], "Donor");
    else if (activeNav === "sponsors") await renderRecordTab(ws, "sponsors", ["name","type","amount","date"], "Sponsor");
    else if (activeNav === "resources") await renderRecordTab(ws, "resources", ["item","qty","unit","sponsor","received"], "Resource");
    else if (activeNav === "payments") await renderPayments(ws);
    else if (activeNav === "distributions") await renderRecordTab(ws, "distributions", ["municipality","site","parcels","families","homeless_households","homeless_people","date"], "Distribution");
    else if (activeNav === "vehicles") await renderRecordTab(ws, "trips", ["vehicle","type","driver","petrol","hire","date"], "Trip");
    else if (activeNav === "households") await renderHouseholds(ws);
    else if (activeNav === "scheduler") await renderScheduler(ws);
    else if (activeNav === "team") await renderTeam(ws);
    else if (activeNav === "users") await renderUsers(ws);
    else if (activeNav === "coverage") await renderCoverage(ws);
    else if (activeNav === "history") await renderHistory(ws);
  } catch (err) {
    ws.innerHTML = `<div class="dash-card" style="border-left:4px solid var(--danger);"><h3>Unable to load view</h3><p>${esc(err.message)}</p></div>`;
  }
}

// ================= CSV HELPER =================
function parseCsv(text) {
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) return { headers: [], rows: [] };
  const headers = lines[0].split(",").map(h => h.trim().replace(/^"|"$/g, ""));
  const rows = lines.slice(1).map(line => {
    // naive CSV split — handles most quoted values
    const cells = [];
    let cur = "", inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') inQ = !inQ;
      else if (ch === "," && !inQ) { cells.push(cur.trim()); cur = ""; }
      else cur += ch;
    }
    cells.push(cur.trim());
    const obj = {};
    headers.forEach((h, i) => obj[h] = cells[i] ?? "");
    return obj;
  });
  return { headers, rows };
}

// Map CSV headers (case-insensitive, trimmed) to DB field names
const HEADER_MAP = {
  master: {
    "Province": "province",
    "District / metro": "district",
    "Municipality": "name",
    "MDB code": "mdb_code",
    "Type": "type"
  },
  demographics: {
    "MDB code": "mdb_code",
    "Year": "year",
    "Population": "population",
    "Under 15": "under_15",
    "Age 15-64": "age_15_64",
    "Over 65": "over_65",
    "Dependency ratio": "dependency_ratio",
    "Males per 100 females": "males_per_100_females",
    "Growth per year": "growth_per_year",
    "Unemployment": "unemployment",
    "Youth unemployment": "youth_unemployment",
    "No schooling": "no_schooling",
    "Matric": "matric",
    "Higher education": "higher_education",
    "Households": "households",
    "Avg household size": "avg_household_size",
    "Female-headed households": "female_headed_households",
    "Formal dwellings": "formal_dwellings",
    "Housing owned": "housing_owned",
    "Flush toilet (sewerage)": "flush_toilet",
    "Weekly refuse removal": "weekly_refuse_removal",
    "Piped water inside": "piped_water_inside",
    "Electricity for lighting": "electricity_for_lighting"
  },
  financials: {
    "MDB code": "mdb_code",
    "Financial year": "financial_year",
    "Audit outcome": "audit_outcome",
    "Property rates": "property_rates",
    "Service charges": "service_charges",
    "Investment revenue": "investment_revenue",
    "Transfers - operational": "transfers_operational",
    "Other own revenue": "other_own_revenue",
    "Total revenue (excl. capital transfers)": "total_revenue",
    "Employee costs": "employee_costs",
    "Councillor remuneration": "councillor_remuneration",
    "Depreciation": "depreciation",
    "Finance charges": "finance_charges",
    "Bulk purchases & inventory": "bulk_purchases",
    "Transfers & subsidies": "transfers_subsidies",
    "Other expenditure": "other_expenditure",
    "Total expenditure": "total_expenditure",
    "Surplus / (deficit)": "surplus_deficit",
    "Capital transfers (monetary)": "capital_transfers_monetary",
    "Capital expenditure": "capital_expenditure",
    "Current assets": "current_assets",
    "Non-current assets": "non_current_assets",
    "Current liabilities": "current_liabilities",
    "Non-current liabilities": "non_current_liabilities",
    "Community wealth / equity": "community_wealth",
    "Cash at year end": "cash_at_year_end",
    "Unauthorised expenditure": "unauthorised_expenditure",
    "Irregular expenditure": "irregular_expenditure",
    "Fruitless & wasteful expenditure": "fruitless_wasteful_expenditure"
  },
  contacts: {
    "MDB code": "mdb_code",
    "Postal address": "postal_address",
    "Physical address": "physical_address",
    "Telephone": "telephone",
    "Website": "website",
    "Service delivery (phone": "service_phone",
    "email)": "service_email",
    "Accounts (phone": "accounts_phone",
    "email)2": "accounts_email",
    "Source": "source_url"
  },
  management: {
    "MDB code": "mdb_code",
    "Executive mayor": "executive_mayor",
    "Party": "mayor_party",
    "Deputy mayor": "deputy_mayor",
    "Speaker": "speaker",
    "Municipal manager (source)": "municipal_manager",
    "Status / notes": "status_notes"
  },
  overview: {
    "MDB code": "mdb_code",
    "Area (km²)": "area_km2",
    "Cities / towns": "cities_towns",
    "Main economic sectors": "main_sectors",
    "Demographic data": "demographic_source",
    "Source page": "source_url"
  }
};

function mapRows(rows, mapping) {
  return rows.map(r => {
    const out = {};
    Object.entries(mapping).forEach(([csvKey, dbKey]) => {
      if (r[csvKey] !== undefined) out[dbKey] = r[csvKey];
    });
    // also try lowercased key match
    Object.keys(r).forEach(k => {
      const hit = Object.entries(mapping).find(([ck]) => ck.toLowerCase() === k.toLowerCase());
      if (hit) out[hit[1]] = r[k];
    });
    return out;
  }).filter(o => Object.values(o).some(v => v !== "" && v !== null && v !== undefined));
}

// ================= DATA IMPORT =================
async function renderDataImport(ws) {
  if (!me.platform_admin) {
    ws.innerHTML = `<div class="dash-card"><h3>Not allowed</h3><p>Only Platform Admin can import municipality data.</p></div>`;
    return;
  }

  ws.innerHTML = `
    <div class="dash-card" style="margin-bottom:16px;">
      <h3>Upload Municipality Data</h3>
      <p style="font-size:.9rem;color:var(--muted);margin-bottom:12px;">
        Convert each Excel sheet to CSV (File → Save As → CSV in Excel), then upload. The system maps headers automatically to the matching database columns.
      </p>
      <div class="row2">
        <div>
          <label>1. Master list (name, province, type, district, mdb_code)</label>
          <input type="file" accept=".csv" onchange="uploadMuniFile(this.files[0], 'master')">
          <p style="font-size:.8rem;color:var(--muted);margin-top:4px;">Run this first. Extract unique rows from Demographic + Overview.</p>
        </div>
        <div>
          <label>2. Demographic.xls → CSV</label>
          <input type="file" accept=".csv" onchange="uploadMuniFile(this.files[0], 'demographics')">
          <p style="font-size:.8rem;color:var(--muted);margin-top:4px;">Census years 2011, 2016, 2022</p>
        </div>
        <div>
          <label>3. Financial.xls → CSV</label>
          <input type="file" accept=".csv" onchange="uploadMuniFile(this.files[0], 'financials')">
          <p style="font-size:.8rem;color:var(--muted);margin-top:4px;">Financial years 2022/23 – 2024/25</p>
        </div>
        <div>
          <label>4. Contacts.xls → CSV</label>
          <input type="file" accept=".csv" onchange="uploadMuniFile(this.files[0], 'contacts')">
        </div>
        <div>
          <label>5. Management.xls → CSV</label>
          <input type="file" accept=".csv" onchange="uploadMuniFile(this.files[0], 'management')">
        </div>
        <div>
          <label>6. Overview.xls → CSV</label>
          <input type="file" accept=".csv" onchange="uploadMuniFile(this.files[0], 'overview')">
        </div>
      </div>
      <div id="uploadStatus" style="margin-top:16px;font-size:.9rem;"></div>
    </div>

    <div class="dash-card">
      <h3>Current Data Summary</h3>
      <div id="importSummary">Loading...</div>
    </div>`;

  // Show current counts
  try {
    const [m, d, f, c, mg, o] = await Promise.all([
      db.from("municipalities").select("id", { count: "exact", head: true }),
      db.from("municipality_demographics").select("id", { count: "exact", head: true }),
      db.from("municipality_financials").select("id", { count: "exact", head: true }),
      db.from("municipality_contacts").select("mdb_code", { count: "exact", head: true }),
      db.from("municipality_management").select("mdb_code", { count: "exact", head: true }),
      db.from("municipality_overview").select("mdb_code", { count: "exact", head: true })
    ]);
    $("importSummary").innerHTML = `<div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Municipalities (master)</div><div class="kpi-value">${m.count || 0}</div></div>
      <div class="kpi-card"><div class="kpi-label">Demographic rows</div><div class="kpi-value">${d.count || 0}</div></div>
      <div class="kpi-card"><div class="kpi-label">Financial rows</div><div class="kpi-value">${f.count || 0}</div></div>
      <div class="kpi-card"><div class="kpi-label">Contacts</div><div class="kpi-value">${c.count || 0}</div></div>
      <div class="kpi-card"><div class="kpi-label">Management</div><div class="kpi-value">${mg.count || 0}</div></div>
      <div class="kpi-card"><div class="kpi-label">Overview</div><div class="kpi-value">${o.count || 0}</div></div>
    </div>`;
  } catch (err) {
    $("importSummary").innerHTML = `<p>${esc(err.message)}</p>`;
  }
}

async function uploadMuniFile(file, kind) {
  if (!file) return;
  const status = $("uploadStatus");
  status.textContent = `Reading ${kind}...`;
  try {
    const text = await file.text();
    const { headers, rows } = parseCsv(text);
    if (!rows.length) { status.textContent = "No data rows in CSV."; return; }

    status.textContent = `Parsing ${rows.length} rows...`;

    // 1. Always upsert master first if name/mdb present
    const masterRows = mapRows(rows, HEADER_MAP.master).filter(r => r.mdb_code && r.name);
    if (masterRows.length) {
      await db.rpc("muni_upsert_master", { rows: masterRows });
    }

    // 2. Upsert the actual dataset
    let result = 0;
    if (kind === "master") {
      const mapped = mapRows(rows, HEADER_MAP.master);
      result = ok(await db.rpc("muni_upsert_master", { rows: mapped }));
    } else if (kind === "demographics") {
      const mapped = mapRows(rows, HEADER_MAP.demographics);
      result = ok(await db.rpc("muni_upsert_demographics", { rows: mapped }));
    } else if (kind === "financials") {
      const mapped = mapRows(rows, HEADER_MAP.financials);
      result = ok(await db.rpc("muni_upsert_financials", { rows: mapped }));
    } else if (kind === "contacts") {
      const mapped = mapRows(rows, HEADER_MAP.contacts);
      result = ok(await db.rpc("muni_upsert_contacts", { rows: mapped }));
    } else if (kind === "management") {
      const mapped = mapRows(rows, HEADER_MAP.management);
      result = ok(await db.rpc("muni_upsert_management", { rows: mapped }));
    } else if (kind === "overview") {
      const mapped = mapRows(rows, HEADER_MAP.overview);
      result = ok(await db.rpc("muni_upsert_overview", { rows: mapped }));
    }

    status.textContent = `✅ ${kind} imported: ${result} rows. ${masterRows.length ? masterRows.length + " master rows also upserted." : ""}`;
    status.style.color = "var(--ok)";
  } catch (err) {
    status.textContent = "❌ Upload failed: " + err.message;
    status.style.color = "var(--danger)";
    console.error(err);
  }
}
window.uploadMuniFile = uploadMuniFile;

// ================= MUNICIPALITIES DASHBOARD =================
async function renderMunicipalities(ws) {
  const isAdmin = me.platform_admin || me.role === "admin";
  const search = window._muniSearch || "";
  const prov = window._muniProvince || "";
  const typeF = window._muniType || "";
  const sortBy = window._muniSort || "need_desc";

  const res = await db.from("municipality_intel").select("*");
  let rows = res.data || [];

  const provinces = [...new Set(rows.map(r => r.province))].sort();
  const types = [...new Set(rows.map(r => r.type))].sort();

  rows = rows.filter(r => {
    if (prov && r.province !== prov) return false;
    if (typeF && r.type !== typeF) return false;
    if (search) {
      const q = search.toLowerCase();
      return (r.name || "").toLowerCase().includes(q)
          || (r.province || "").toLowerCase().includes(q)
          || (r.district || "").toLowerCase().includes(q)
          || (r.mdb_code || "").toLowerCase().includes(q);
    }
    return true;
  });

  if (sortBy === "need_desc") rows.sort((a,b) => Number(b.need_score || 0) - Number(a.need_score || 0));
  if (sortBy === "need_asc") rows.sort((a,b) => Number(a.need_score || 0) - Number(b.need_score || 0));
  if (sortBy === "name") rows.sort((a,b) => (a.name || "").localeCompare(b.name || ""));
  if (sortBy === "pop_desc") rows.sort((a,b) => Number(b.population || 0) - Number(a.population || 0));
  if (sortBy === "unemp_desc") rows.sort((a,b) => Number(b.unemployment || 0) - Number(a.unemployment || 0));
  if (sortBy === "youth_desc") rows.sort((a,b) => Number(b.youth_unemployment || 0) - Number(a.youth_unemployment || 0));
  if (sortBy === "npo_desc") rows.sort((a,b) => Number(b.active_npo_count || 0) - Number(a.active_npo_count || 0));

  const totalPop = rows.reduce((n,r) => n + Number(r.population || 0), 0);
  const totalHouseholds = rows.reduce((n,r) => n + Number(r.households || 0), 0);
  const avgUnemp = rows.filter(r => r.unemployment != null).reduce((n,r) => n + Number(r.unemployment), 0) / Math.max(rows.filter(r => r.unemployment != null).length, 1);
  const avgYouth = rows.filter(r => r.youth_unemployment != null).reduce((n,r) => n + Number(r.youth_unemployment), 0) / Math.max(rows.filter(r => r.youth_unemployment != null).length, 1);
  const totalNpos = rows.reduce((n,r) => n + Number(r.active_npo_count || 0), 0);

  ws.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Municipalities Shown</div><div class="kpi-value">${rows.length}</div><div class="kpi-sub">of ${res.data?.length || 0} total</div></div>
      <div class="kpi-card"><div class="kpi-label">Total Population</div><div class="kpi-value">${fmtN(totalPop)}</div></div>
      <div class="kpi-card red"><div class="kpi-label">Avg Unemployment</div><div class="kpi-value">${(avgUnemp*100).toFixed(1)}%</div></div>
      <div class="kpi-card red"><div class="kpi-label">Avg Youth Unemployment</div><div class="kpi-value">${(avgYouth*100).toFixed(1)}%</div></div>
      <div class="kpi-card green"><div class="kpi-label">Active NPOs</div><div class="kpi-value">${totalNpos}</div></div>
    </div>

    <div class="dash-card" style="margin-bottom:16px;">
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;">
        <div style="flex:1;min-width:220px;"><label>Search</label>
          <input placeholder="Municipality / province / district / mdb" value="${esc(search)}" oninput="_muniSearch=this.value; renderWorkspace()"></div>
        <div style="min-width:180px;"><label>Province</label>
          <select onchange="_muniProvince=this.value; renderWorkspace()">
            <option value="">All provinces</option>
            ${provinces.map(p => `<option ${prov===p?"selected":""}>${esc(p)}</option>`).join("")}
          </select></div>
        <div style="min-width:160px;"><label>Type</label>
          <select onchange="_muniType=this.value; renderWorkspace()">
            <option value="">All types</option>
            ${types.map(t => `<option ${typeF===t?"selected":""}>${esc(t)}</option>`).join("")}
          </select></div>
        <div style="min-width:200px;"><label>Sort by</label>
          <select onchange="_muniSort=this.value; renderWorkspace()">
            <option value="need_desc" ${sortBy==="need_desc"?"selected":""}>Need score (high → low)</option>
            <option value="need_asc" ${sortBy==="need_asc"?"selected":""}>Need score (low → high)</option>
            <option value="name" ${sortBy==="name"?"selected":""}>Name</option>
            <option value="pop_desc" ${sortBy==="pop_desc"?"selected":""}>Population</option>
            <option value="unemp_desc" ${sortBy==="unemp_desc"?"selected":""}>Unemployment</option>
            <option value="youth_desc" ${sortBy==="youth_desc"?"selected":""}>Youth unemployment</option>
            <option value="npo_desc" ${sortBy==="npo_desc"?"selected":""}>Active NPOs</option>
          </select></div>
      </div>
    </div>

    <div class="dash-card" style="margin-bottom:16px;">
      <h3>AI Query Presets</h3>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;">
        <div style="flex:1;min-width:240px;">
          <select id="muniQueryPreset">
            <option value="">Choose preset...</option>
            <option value="top10_need">Top 10 highest need municipalities</option>
            <option value="top10_unemp">Top 10 unemployment</option>
            <option value="top10_youth">Top 10 youth unemployment</option>
            <option value="top10_female">Top 10 female-headed households</option>
            <option value="no_npo">High need, zero NPO coverage</option>
            <option value="well_covered">Well covered (3+ NPOs)</option>
            <option value="bad_audit">Municipalities with irregular/fruitless spend</option>
            <option value="clean_audit">Clean audits with surplus</option>
          </select>
        </div>
        <button class="btn btn-primary" onclick="runMuniQuery()">Run</button>
      </div>
      <div id="muniQueryResult" style="margin-top:14px;"></div>
    </div>

    <div class="dash-card">
      <h3>All Municipalities, Metros & Districts (${rows.length})</h3>
      <div class="data-table-wrap">
        <table>
          <thead><tr>
            <th>Municipality</th><th>Type</th><th>Province</th><th>District</th>
            <th>Population</th><th>Households</th>
            <th>Unemp.</th><th>Youth Unemp.</th><th>Female-headed</th>
            <th>Water</th><th>Electricity</th>
            <th>NPOs</th><th>Need</th><th>Coverage</th><th></th>
          </tr></thead>
          <tbody>
            ${rows.map(r => `<tr>
              <td><b>${esc(r.name)}</b><br><small>${esc(r.mdb_code || "")}</small></td>
              <td>${esc(r.type)}</td>
              <td>${esc(r.province)}</td>
              <td>${esc(r.district || "—")}</td>
              <td>${r.population ? fmtN(r.population) : "—"}</td>
              <td>${r.households ? fmtN(r.households) : "—"}</td>
              <td>${fmtPct(r.unemployment)}</td>
              <td>${fmtPct(r.youth_unemployment)}</td>
              <td>${fmtPct(r.female_headed_households)}</td>
              <td>${fmtPct(r.piped_water_inside)}</td>
              <td>${fmtPct(r.electricity_for_lighting)}</td>
              <td>${r.active_npo_count || 0}</td>
              <td><b>${r.need_score != null ? Number(r.need_score).toFixed(3) : "—"}</b></td>
              <td>${esc(r.coverage_flag || "—")}</td>
              <td><button class="btn btn-outline btn-sm" onclick="_openMuni('${esc(r.mdb_code)}')">View</button></td>
            </tr>`).join("") || `<tr><td colspan="15">No municipalities found. Go to Data Import to load data.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>`;
}

window._openMuni = function(mdb) { window._openMuniMdb = mdb; navigate("municipality-detail"); };

// ================= MUNICIPALITY DETAIL =================
async function renderMunicipalityDetail(ws) {
  const mdb = window._openMuniMdb;
  if (!mdb) return navigate("municipalities");

  const [intelRes, histDemo, histFin] = await Promise.all([
    db.from("municipality_intel").select("*").eq("mdb_code", mdb).maybeSingle(),
    db.from("municipality_demographics").select("*").eq("mdb_code", mdb).order("year"),
    db.from("municipality_financials").select("*").eq("mdb_code", mdb).order("financial_year")
  ]);
  const m = intelRes.data;
  if (!m) return ws.innerHTML = `<div class="dash-card">Municipality not found.</div>`;
  const demoHist = histDemo.data || [];
  const finHist = histFin.data || [];

  const structuresRes = await db.from("structures").select().eq("municipality", m.name);
  const structures = structuresRes.data || [];

  ws.innerHTML = `
    <div style="margin-bottom:12px;">
      <button class="btn btn-outline btn-sm" onclick="navigate('municipalities')">← All municipalities</button>
    </div>

    <div class="dash-card" style="margin-bottom:16px;">
      <h2>${esc(m.name)}</h2>
      <p style="font-size:.92rem;color:var(--muted);">${esc(m.type)} · ${esc(m.province)} ${m.district ? "· " + esc(m.district) : ""} · MDB ${esc(m.mdb_code)} ${m.area_km2 ? "· " + fmtN(m.area_km2) + " km²" : ""}</p>
      ${m.cities_towns ? `<p style="font-size:.88rem;margin-top:8px;"><b>Towns:</b> ${esc(m.cities_towns)}</p>` : ""}
      ${m.main_sectors ? `<p style="font-size:.88rem;margin-top:4px;"><b>Sectors:</b> ${esc(m.main_sectors)}</p>` : ""}
    </div>

    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Population</div><div class="kpi-value">${fmtN(m.population)}</div><div class="kpi-sub">${m.demo_year ? "Census " + m.demo_year : "Not captured"}</div></div>
      <div class="kpi-card"><div class="kpi-label">Households</div><div class="kpi-value">${fmtN(m.households)}</div></div>
      <div class="kpi-card red"><div class="kpi-label">Unemployment</div><div class="kpi-value">${fmtPct(m.unemployment)}</div></div>
      <div class="kpi-card red"><div class="kpi-label">Youth unemployment</div><div class="kpi-value">${fmtPct(m.youth_unemployment)}</div></div>
      <div class="kpi-card red"><div class="kpi-label">Female-headed HH</div><div class="kpi-value">${fmtPct(m.female_headed_households)}</div></div>
      <div class="kpi-card green"><div class="kpi-label">Need Score</div><div class="kpi-value">${m.need_score != null ? Number(m.need_score).toFixed(3) : "—"}</div></div>
      <div class="kpi-card"><div class="kpi-label">Active NPOs</div><div class="kpi-value">${m.active_npo_count || 0}</div></div>
      <div class="kpi-card"><div class="kpi-label">Coverage</div><div class="kpi-value" style="font-size:1rem;">${esc(m.coverage_flag || "—")}</div></div>
    </div>

    <div class="dash-grid">
      <div class="dash-card span-6">
        <h3>Demographic Snapshot (${m.demo_year || "—"})</h3>
        <table><tbody>
          <tr><td><b>Age structure</b></td><td>Under 15: ${fmtPct(m.under_15)} · 15–64: ${fmtPct(m.age_15_64)} · Over 65: ${fmtPct(m.over_65)}</td></tr>
          <tr><td><b>Dependency ratio</b></td><td>${m.dependency_ratio ?? "—"}</td></tr>
          <tr><td><b>Education</b></td><td>No schooling: ${fmtPct(m.no_schooling)} · Matric: ${fmtPct(m.matric)} · Higher: ${fmtPct(m.higher_education)}</td></tr>
          <tr><td><b>Avg household size</b></td><td>${m.avg_household_size ?? "—"}</td></tr>
          <tr><td><b>Formal dwellings</b></td><td>${fmtPct(m.formal_dwellings)}</td></tr>
          <tr><td><b>Housing owned</b></td><td>${fmtPct(m.housing_owned)}</td></tr>
          <tr><td><b>Flush toilet</b></td><td>${fmtPct(m.flush_toilet)}</td></tr>
          <tr><td><b>Weekly refuse removal</b></td><td>${fmtPct(m.weekly_refuse_removal)}</td></tr>
          <tr><td><b>Piped water inside</b></td><td>${fmtPct(m.piped_water_inside)}</td></tr>
          <tr><td><b>Electricity for lighting</b></td><td>${fmtPct(m.electricity_for_lighting)}</td></tr>
        </tbody></table>
      </div>

      <div class="dash-card span-6">
        <h3>Financial Snapshot (${m.financial_year || "—"})</h3>
        <table><tbody>
          <tr><td><b>Audit outcome</b></td><td>${esc(m.audit_outcome || "—")}</td></tr>
          <tr><td><b>Total revenue</b></td><td>${m.total_revenue ? fmtR(m.total_revenue * 1000) : "—"}</td></tr>
          <tr><td><b>Total expenditure</b></td><td>${m.total_expenditure ? fmtR(m.total_expenditure * 1000) : "—"}</td></tr>
          <tr><td><b>Surplus / (deficit)</b></td><td>${m.surplus_deficit != null ? fmtR(m.surplus_deficit * 1000) : "—"}</td></tr>
          <tr><td><b>Cash at year end</b></td><td>${m.cash_at_year_end != null ? fmtR(m.cash_at_year_end * 1000) : "—"}</td></tr>
          <tr><td><b>Capital expenditure</b></td><td>${m.capital_expenditure != null ? fmtR(m.capital_expenditure * 1000) : "—"}</td></tr>
          <tr><td><b>Unauthorised</b></td><td>${m.unauthorised_expenditure != null ? fmtR(m.unauthorised_expenditure * 1000) : "—"}</td></tr>
          <tr><td><b>Irregular</b></td><td>${m.irregular_expenditure != null ? fmtR(m.irregular_expenditure * 1000) : "—"}</td></tr>
          <tr><td><b>Fruitless & wasteful</b></td><td>${m.fruitless_wasteful_expenditure != null ? fmtR(m.fruitless_wasteful_expenditure * 1000) : "—"}</td></tr>
        </tbody></table>
      </div>

      <div class="dash-card span-6">
        <h3>Management</h3>
        <table><tbody>
          <tr><td><b>Executive mayor</b></td><td>${esc(m.executive_mayor || "—")} ${m.mayor_party ? `(${esc(m.mayor_party)})` : ""}</td></tr>
          <tr><td><b>Deputy mayor</b></td><td>${esc(m.deputy_mayor || "—")}</td></tr>
          <tr><td><b>Speaker</b></td><td>${esc(m.speaker || "—")}</td></tr>
          <tr><td><b>Municipal manager</b></td><td>${esc(m.municipal_manager || "—")}<br><small>${esc(m.manager_source || "")}</small></td></tr>
          <tr><td><b>Notes</b></td><td>${esc(m.status_notes || "—")}</td></tr>
        </tbody></table>
      </div>

      <div class="dash-card span-6">
        <h3>Contacts</h3>
        <table><tbody>
          <tr><td><b>Phone</b></td><td>${esc(m.telephone || "—")}</td></tr>
          <tr><td><b>Website</b></td><td>${esc(m.website || "—")}</td></tr>
          <tr><td><b>Physical address</b></td><td>${esc(m.physical_address || "—")}</td></tr>
          <tr><td><b>Postal address</b></td><td>${esc(m.postal_address || "—")}</td></tr>
          <tr><td><b>Service delivery</b></td><td>${esc(m.service_phone || "—")}<br>${esc(m.service_email || "—")}</td></tr>
          <tr><td><b>Accounts</b></td><td>${esc(m.accounts_phone || "—")}<br>${esc(m.accounts_email || "—")}</td></tr>
        </tbody></table>
      </div>

      <div class="dash-card span-12">
        <h3>Existing Structures in this Municipality (${structures.length})</h3>
        <div class="data-table-wrap">
          <table><thead><tr><th>Organisation</th><th>Type</th><th>Wards</th><th>Status</th></tr></thead>
            <tbody>${structures.map(s => `<tr><td><b>${esc(s.name)}</b></td><td>${esc(s.type)}</td><td>${esc(s.wards||"—")}</td><td><span class="pill pill-${s.status === "approved" ? "approved" : s.status === "declined" ? "declined" : "pending"}">${esc(s.status)}</span></td></tr>`).join("") || `<tr><td colspan="4">No structures in this municipality yet</td></tr>`}</tbody></table>
        </div>
      </div>

      ${demoHist.length > 1 ? `<div class="dash-card span-12">
        <h3>Demographic Trend (${demoHist.map(d => d.year).join(", ")})</h3>
        <div class="data-table-wrap"><table>
          <thead><tr><th>Year</th><th>Population</th><th>Unemployment</th><th>Youth unemployment</th><th>Female-headed</th><th>Piped water</th><th>Electricity</th></tr></thead>
          <tbody>${demoHist.map(d => `<tr>
            <td><b>${d.year}</b></td>
            <td>${fmtN(d.population)}</td>
            <td>${fmtPct(d.unemployment)}</td>
            <td>${fmtPct(d.youth_unemployment)}</td>
            <td>${fmtPct(d.female_headed_households)}</td>
            <td>${fmtPct(d.piped_water_inside)}</td>
            <td>${fmtPct(d.electricity_for_lighting)}</td>
          </tr>`).join("")}</tbody>
        </table></div>
      </div>` : ""}

      ${finHist.length > 1 ? `<div class="dash-card span-12">
        <h3>Financial Trend</h3>
        <div class="data-table-wrap"><table>
          <thead><tr><th>Year</th><th>Audit</th><th>Revenue</th><th>Expenditure</th><th>Surplus</th><th>Cash</th></tr></thead>
          <tbody>${finHist.map(f => `<tr>
            <td><b>${f.financial_year}</b></td>
            <td>${esc(f.audit_outcome || "—")}</td>
            <td>${f.total_revenue ? fmtR(f.total_revenue * 1000) : "—"}</td>
            <td>${f.total_expenditure ? fmtR(f.total_expenditure * 1000) : "—"}</td>
            <td>${f.surplus_deficit != null ? fmtR(f.surplus_deficit * 1000) : "—"}</td>
            <td>${f.cash_at_year_end != null ? fmtR(f.cash_at_year_end * 1000) : "—"}</td>
          </tr>`).join("")}</tbody>
        </table></div>
      </div>` : ""}
    </div>`;
}

// ================= AI QUERY ON MUNICIPALITIES =================
async function runMuniQuery() {
  const preset = $("muniQueryPreset").value;
  const box = $("muniQueryResult");
  if (!preset) { box.innerHTML = "<p>Choose a preset.</p>"; return; }

  const res = await db.from("municipality_intel").select("*");
  let rows = res.data || [];
  let title = "";
  let list = [];

  const byScore = r => Number(r.need_score || 0);
  if (preset === "top10_need") { title = "Top 10 highest-need municipalities"; list = [...rows].filter(r => r.need_score != null).sort((a,b) => byScore(b) - byScore(a)).slice(0, 10); }
  else if (preset === "top10_unemp") { title = "Top 10 unemployment"; list = [...rows].filter(r => r.unemployment != null).sort((a,b) => Number(b.unemployment) - Number(a.unemployment)).slice(0, 10); }
  else if (preset === "top10_youth") { title = "Top 10 youth unemployment"; list = [...rows].filter(r => r.youth_unemployment != null).sort((a,b) => Number(b.youth_unemployment) - Number(a.youth_unemployment)).slice(0, 10); }
  else if (preset === "top10_female") { title = "Top 10 female-headed households"; list = [...rows].filter(r => r.female_headed_households != null).sort((a,b) => Number(b.female_headed_households) - Number(a.female_headed_households)).slice(0, 10); }
  else if (preset === "no_npo") { title = "High need, zero NPO coverage"; list = [...rows].filter(r => Number(r.active_npo_count || 0) === 0 && r.need_score != null).sort((a,b) => byScore(b) - byScore(a)).slice(0, 15); }
  else if (preset === "well_covered") { title = "Well covered (3+ NPOs)"; list = [...rows].filter(r => Number(r.active_npo_count || 0) >= 3).sort((a,b) => byScore(a) - byScore(b)).slice(0, 15); }
  else if (preset === "bad_audit") { title = "Irregular / fruitless spend"; list = [...rows].filter(r => Number(r.irregular_expenditure || 0) > 0 || Number(r.fruitless_wasteful_expenditure || 0) > 0).slice(0, 15); }
  else if (preset === "clean_audit") { title = "Clean audits with surplus"; list = [...rows].filter(r => (r.audit_outcome || "").toLowerCase().includes("clean") && Number(r.surplus_deficit || 0) > 0).slice(0, 15); }

  box.innerHTML = `<h4 style="margin-bottom:8px;">${esc(title)} (${list.length})</h4>
    <div class="data-table-wrap"><table><thead><tr>
      <th>Municipality</th><th>Province</th><th>Type</th><th>Population</th><th>Unemployment</th><th>Youth</th><th>NPOs</th><th>Need</th>
    </tr></thead>
    <tbody>${list.map(r => `<tr>
      <td><b>${esc(r.name)}</b></td><td>${esc(r.province)}</td><td>${esc(r.type)}</td>
      <td>${fmtN(r.population)}</td><td>${fmtPct(r.unemployment)}</td><td>${fmtPct(r.youth_unemployment)}</td>
      <td>${r.active_npo_count || 0}</td><td><b>${r.need_score != null ? Number(r.need_score).toFixed(3) : "—"}</b></td>
    </tr>`).join("") || `<tr><td colspan="8">No municipalities matched</td></tr>`}</tbody></table></div>`;
}
window.runMuniQuery = runMuniQuery;

// ================= EXECUTIVE DASHBOARD =================
async function renderExecutiveDashboard(ws) {
  const [S, V, D, Pay, Sp, Res, Sl] = await Promise.all([
    db.from("structures").select(), db.from("volunteers").select(), db.from("donations").select(),
    db.from("payments").select(), db.from("sponsors").select(), db.from("resources").select(), db.from("slots").select()
  ]);
  const structures = S.data || [], volunteers = V.data || [], donations = D.data || [], payments = Pay.data || [], sponsors = Sp.data || [], resources = Res.data || [], slots = Sl.data || [];
  const totalFunding = donations.reduce((n,r) => n + Number(r.amount||0), 0) + sponsors.reduce((n,r) => n + Number(r.amount||0), 0);
  const totalSpent = payments.reduce((n,r) => n + Number(r.amount||0), 0);
  const balance = totalFunding - totalSpent;
  const pendingApprovals = structures.filter(s => s.status === "pending" || s.status === "diverted").length;
  const activeNpos = structures.filter(s => s.status === "approved").length;

  const donorAgg = {}; donations.forEach(r => { const k = r.donor || "Anonymous"; donorAgg[k] = (donorAgg[k] || 0) + Number(r.amount || 0); });
  const topDonors = Object.entries(donorAgg).sort((a,b) => b[1]-a[1]).slice(0, 10);
  const sponsorAgg = {}; sponsors.forEach(r => { const k = r.name || "Sponsor"; sponsorAgg[k] = (sponsorAgg[k] || 0) + Number(r.amount || 0); });
  const topSponsors = Object.entries(sponsorAgg).sort((a,b) => b[1]-a[1]).slice(0, 10);
  const volAgg = {}; slots.forEach(s => { const v = volunteers.find(x => x.id === s.volunteer_id); const name = v ? v.name : s.volunteer_id; volAgg[name] = (volAgg[name] || 0) + Number(s.hours || 1); });
  const topVols = Object.entries(volAgg).sort((a,b) => b[1]-a[1]).slice(0, 10);
  const npoRows = structures.map(s => {
    const fund = donations.filter(d => d.structure_id === s.id).reduce((n,r) => n + Number(r.amount||0), 0) + sponsors.filter(sp => sp.structure_id === s.id).reduce((n,r) => n + Number(r.amount||0), 0);
    const spent = payments.filter(p => p.structure_id === s.id).reduce((n,r) => n + Number(r.amount||0), 0);
    return { name: s.name, municipality: s.municipality, status: s.status, fund, spent, balance: fund - spent };
  });
  const topNpos = [...npoRows].sort((a,b) => b.fund - a.fund).slice(0, 10);
  const spenderAgg = {}; payments.forEach(p => { const st = structures.find(s => s.id === p.structure_id); const k = st ? st.name : "Unassigned"; spenderAgg[k] = (spenderAgg[k] || 0) + Number(p.amount || 0); });
  const topSpenders = Object.entries(spenderAgg).sort((a,b) => b[1]-a[1]).slice(0, 10);
  const months = []; const now = new Date();
  for (let i = 5; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); months.push(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`); }
  const monthlyIn = months.map(m => donations.filter(d => monthKey(d.date) === m).reduce((n,r) => n + Number(r.amount||0), 0));
  const monthlyOut = months.map(m => payments.filter(p => monthKey(p.date) === m).reduce((n,r) => n + Number(r.amount||0), 0));
  const maxCash = Math.max(...monthlyIn, ...monthlyOut, 100);

  ws.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Combined Funding</div><div class="kpi-value">${fmtR(totalFunding)}</div><div class="kpi-sub">Donations + Sponsorships</div></div>
      <div class="kpi-card red"><div class="kpi-label">Total Spent</div><div class="kpi-value">${fmtR(totalSpent)}</div><div class="kpi-sub">Approved & operational</div></div>
      <div class="kpi-card green"><div class="kpi-label">Net Cash Balance</div><div class="kpi-value">${fmtR(balance)}</div><div class="kpi-sub">Available across network</div></div>
      <div class="kpi-card"><div class="kpi-label">Approved NPOs / NGOs</div><div class="kpi-value">${activeNpos}</div><div class="kpi-sub">${pendingApprovals} pending approval</div></div>
      <div class="kpi-card green"><div class="kpi-label">Volunteers</div><div class="kpi-value">${volunteers.length}</div><div class="kpi-sub">${slots.reduce((n,s) => n + Number(s.hours || 1), 0)} rostered hours</div></div>
    </div>
    <div class="dash-grid">
      <div class="dash-card span-8"><h3>Monthly Cashflow <small>Last 6 months · <span style="color:var(--terracotta)">Inflow</span> vs <span style="color:var(--forest)">Outflow</span></small></h3>
        <div class="bar-chart">${months.map((m, i) => `<div class="bar-col">
          <div style="display:flex;gap:4px;align-items:flex-end;height:100%;width:100%;justify-content:center;">
            <div class="bar in" style="height:${Math.round((monthlyIn[i]/maxCash)*100)}%" title="In: ${fmtR(monthlyIn[i])}"></div>
            <div class="bar" style="height:${Math.round((monthlyOut[i]/maxCash)*100)}%" title="Out: ${fmtR(monthlyOut[i])}"></div>
          </div><div class="bar-label">${monthLabel(m)}</div></div>`).join("")}</div></div>
      <div class="dash-card span-4"><h3>Top 10 NPOs <small>by funding</small></h3>
        <ol class="rank-list">${topNpos.map((x, i) => `<li class="rank-item"><span class="rank-num">${i+1}</span><span class="rank-name" title="${esc(x.name)}">${esc(x.name)}</span><span class="rank-val">${fmtR(x.fund)}</span></li>`).join("") || `<li class="rank-item">No data yet</li>`}</ol></div>
      <div class="dash-card span-4"><h3>Top 10 Donors</h3>
        <ol class="rank-list">${topDonors.map(([n,a], i) => `<li class="rank-item"><span class="rank-num">${i+1}</span><span class="rank-name">${esc(n)}</span><span class="rank-val">${fmtR(a)}</span></li>`).join("") || `<li class="rank-item">No donations yet</li>`}</ol></div>
      <div class="dash-card span-4"><h3>Top 10 Sponsors</h3>
        <ol class="rank-list">${topSponsors.map(([n,a], i) => `<li class="rank-item"><span class="rank-num">${i+1}</span><span class="rank-name">${esc(n)}</span><span class="rank-val">${fmtR(a)}</span></li>`).join("") || `<li class="rank-item">No sponsors yet</li>`}</ol></div>
      <div class="dash-card span-4"><h3>Top 10 Volunteers <small>hours</small></h3>
        <ol class="rank-list">${topVols.map(([n,h], i) => `<li class="rank-item"><span class="rank-num">${i+1}</span><span class="rank-name">${esc(n)}</span><span class="rank-val">${h} hrs</span></li>`).join("") || `<li class="rank-item">No hours logged</li>`}</ol></div>
      <div class="dash-card span-6"><h3>Top Spenders <small>operational impact — encouraged</small></h3>
        <ol class="rank-list">${topSpenders.map(([n,a], i) => `<li class="rank-item"><span class="rank-num">${i+1}</span><span class="rank-name">${esc(n)}</span><span class="rank-val">${fmtR(a)}</span></li>`).join("") || `<li class="rank-item">No payments logged</li>`}</ol></div>
      <div class="dash-card span-6"><h3>Network Financial Snapshot <small>read-only overview</small></h3>
        <div class="data-table-wrap"><table><thead><tr><th>Organisation</th><th>Municipality</th><th>Received</th><th>Spent</th><th>Balance</th></tr></thead>
          <tbody>${npoRows.map(x => `<tr><td><b>${esc(x.name)}</b></td><td>${esc(x.municipality || "—")}</td><td>${fmtR(x.fund)}</td><td>${fmtR(x.spent)}</td><td><b>${fmtR(x.balance)}</b></td></tr>`).join("") || `<tr><td colspan="5">No organisations registered</td></tr>`}</tbody></table></div></div>
    </div>`;
}

// ================= TRACKER, APPROVALS, ETC. =================
// (kept from previous version — no changes)

async function renderTrackers(ws) {
  const isDrill = me.platform_admin || me.role === "admin";
  const canEdit = ["admin","operations","logistics","finance_admin","accountant","scheduler"].includes(me.role) || me.platform_admin;
  const period = window._trackerPeriod || "month";
  const now = new Date();
  let from = new Date(now.getFullYear(), now.getMonth(), 1);
  let to = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  if (period === "day") { from = new Date(now); to = new Date(now); }
  if (period === "week") { from = new Date(now); from.setDate(now.getDate() - now.getDay() + 1); to = new Date(from); to.setDate(from.getDate() + 6); }
  if (period === "3m") { from = new Date(now); from.setMonth(now.getMonth() - 2); from.setDate(1); to = new Date(now.getFullYear(), now.getMonth() + 1, 0); }
  let structures = [];
  if (isDrill) structures = (await db.from("structures").select("id,name,municipality").order("name")).data || [];
  const selectedStructure = window._trackerStructure || "";
  const sumRes = await db.rpc("tracker_summary", { p_structure: selectedStructure || null, p_from: from.toISOString().slice(0,10), p_to: to.toISOString().slice(0,10) });
  const summaries = sumRes.data || [];
  const totals = summaries.reduce((acc, r) => {
    acc.tasksOpen += Number(r.tasks_open || 0); acc.tasksDone += Number(r.tasks_done || 0);
    acc.deliveries += Number(r.deliveries_count || 0); acc.parcels += Number(r.parcels_total || 0);
    acc.funding += Number(r.funding_total || 0); acc.resources += Number(r.resources_total || 0);
    return acc;
  }, { tasksOpen: 0, tasksDone: 0, deliveries: 0, parcels: 0, funding: 0, resources: 0 });

  ws.innerHTML = `
    <div class="dash-card" style="margin-bottom:16px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
        <div><div style="font-weight:700;color:var(--forest);">Period</div>
          <div class="period-row">${["day","week","month","3m"].map(p => `<button class="btn ${period===p?'btn-primary':'btn-outline'} btn-sm" onclick="_setTrackerPeriod('${p}')">${p==="3m"?"3 months":p}</button>`).join("")}</div>
        </div>
        ${isDrill ? `<div><div style="font-weight:700;color:var(--forest);">Drill down: structure</div>
          <select style="min-width:240px" onchange="_setTrackerStructure(this.value)">
            <option value="">All structures</option>
            ${structures.map(s => `<option value="${s.id}" ${selectedStructure===s.id?"selected":""}>${esc(s.name)} (${esc(s.municipality||"—")})</option>`).join("")}
          </select></div>` : ""}
      </div>
    </div>
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Open Tasks</div><div class="kpi-value">${totals.tasksOpen}</div></div>
      <div class="kpi-card green"><div class="kpi-label">Completed Tasks</div><div class="kpi-value">${totals.tasksDone}</div></div>
      <div class="kpi-card"><div class="kpi-label">Deliveries</div><div class="kpi-value">${totals.deliveries}</div><div class="kpi-sub">${totals.parcels} parcels</div></div>
      <div class="kpi-card green"><div class="kpi-label">Funding in period</div><div class="kpi-value">${fmtR(totals.funding)}</div></div>
      <div class="kpi-card"><div class="kpi-label">Resources in period</div><div class="kpi-value">${totals.resources}</div></div>
    </div>
    <div class="dash-card" style="margin-bottom:18px;"><h3>Trackers</h3>
      <div class="data-table-wrap"><table><thead><tr><th>Tracker</th><th>Structure</th><th>Status</th><th>Open</th><th>Done</th><th>Deliveries</th><th>Parcels</th><th>Funding</th><th>Resources</th><th></th></tr></thead>
        <tbody>${summaries.map(r => `<tr><td><b>${esc(r.tracker_name)}</b></td><td>${esc(r.structure_name || "—")}</td>
          <td><span class="pill pill-${r.status==="completed"?"approved":r.status==="on_hold"?"pending":"diverted"}">${esc(r.status)}</span></td>
          <td>${r.tasks_open}</td><td>${r.tasks_done}</td><td>${r.deliveries_count}</td><td>${r.parcels_total}</td>
          <td>${fmtR(r.funding_total)}</td><td>${r.resources_total}</td>
          <td><button class="btn btn-outline btn-sm" onclick="_openTracker(${r.tracker_id})">Open</button></td></tr>`).join("") || `<tr><td colspan="10">No trackers yet</td></tr>`}</tbody></table></div></div>
    ${canEdit ? `<div class="dash-card"><h3>Create Tracker</h3>
      <form onsubmit="createTracker(event)"><div class="row2">
        <div><label>Name</label><input name="name" required placeholder="e.g. Christmas 2026 Drive"></div>
        <div><label>Status</label><select name="status">${opts(["planned","active","on_hold","completed"],"active")}</select></div>
        <div><label>Start date</label><input name="period_start" type="date" required value="${new Date().toISOString().slice(0,10)}"></div>
        <div><label>End date</label><input name="period_end" type="date"></div>
      </div><label>Description</label><input name="description">
      <button class="btn btn-primary" style="margin-top:14px;">Create tracker</button></form></div>` : ""}`;
}
window._setTrackerPeriod = function(p) { window._trackerPeriod = p; renderWorkspace(); };
window._setTrackerStructure = function(s) { window._trackerStructure = s; renderWorkspace(); };
window._openTracker = function(id) { window._openTrackerId = id; navigate("tracker-detail"); };
async function createTracker(e) { e.preventDefault(); const f = values(e.target);
  ok(await db.from("trackers").insert({ name: f.name, status: f.status, period_start: f.period_start, period_end: f.period_end || null, description: f.description || null, structure_id: me.structure_id || null }));
  renderWorkspace(); }
window.createTracker = createTracker;

async function renderTrackerDetail(ws) {
  const id = window._openTrackerId;
  if (!id) return navigate("trackers");
  const [tRes, tkRes, dlRes, fnRes, rsRes, vRes] = await Promise.all([
    db.from("trackers").select("*").eq("id", id).single(),
    db.from("tracker_tasks").select().eq("tracker_id", id).order("id", { ascending: false }),
    db.from("tracker_deliveries").select().eq("tracker_id", id).order("delivery_date", { ascending: false }),
    db.from("tracker_funding").select().eq("tracker_id", id).order("received_date", { ascending: false }),
    db.from("tracker_resources").select().eq("tracker_id", id).order("received_date", { ascending: false }),
    db.from("volunteers").select("id,name").eq("structure_id", me.structure_id || "")
  ]);
  const t = tRes.data;
  const tasks = tkRes.data || [], deliveries = dlRes.data || [], funding = fnRes.data || [], resources = rsRes.data || [], vols = vRes.data || [];
  ws.innerHTML = `<div class="dash-card" style="margin-bottom:16px;"><div style="display:flex;justify-content:space-between;align-items:center;">
    <div><h3 style="margin:0">${esc(t.name)}</h3><small style="color:var(--muted)">${esc(t.description || "")}</small></div>
    <button class="btn btn-outline btn-sm" onclick="navigate('trackers')">← Back</button></div></div>
    <div class="dash-card" style="margin-bottom:16px;"><h3>Add Task</h3>
      <form onsubmit="addTrackerTask(event)"><div class="row2">
        <div><label>Title</label><input name="title" required></div>
        <div><label>Assignee</label><select name="assignee_id"><option value="">Unassigned</option>${vols.map(v => `<option value="${v.id}">${esc(v.name)}</option>`).join("")}</select></div>
        <div><label>Priority</label><select name="priority">${opts(["low","normal","high","urgent"],"normal")}</select></div>
        <div><label>Status</label><select name="status">${opts(["todo","in_progress","blocked","done"],"todo")}</select></div>
        <div><label>Due date</label><input name="due_date" type="date"></div>
      </div><label>Description</label><input name="description">
      <button class="btn btn-primary" style="margin-top:10px;">Save task</button></form>
      <div class="data-table-wrap" style="margin-top:16px;"><table><thead><tr><th>Title</th><th>Assignee</th><th>Status</th><th>Priority</th><th>Due</th><th></th></tr></thead>
        <tbody>${tasks.map(x => `<tr><td><b>${esc(x.title)}</b></td><td>${esc((vols.find(v => v.id === x.assignee_id) || {}).name || "—")}</td><td>${esc(x.status)}</td><td>${esc(x.priority)}</td><td>${esc(x.due_date||"—")}</td><td><button class="btn btn-outline btn-sm" onclick="markTaskDone(${x.id})">Done</button></td></tr>`).join("") || `<tr><td colspan="6">No tasks yet</td></tr>`}</tbody></table></div></div>
    <div class="dash-card" style="margin-bottom:16px;"><h3>Deliveries</h3>
      <form onsubmit="addTrackerDelivery(event)"><div class="row2">
        <div><label>Site</label><input name="site" required></div>
        <div><label>Date</label><input name="delivery_date" type="date" required value="${new Date().toISOString().slice(0,10)}"></div>
        <div><label>Parcels</label><input name="parcels" type="number" min="0" required></div>
        <div><label>Families</label><input name="families" type="number" min="0"></div>
        <div><label>Status</label><select name="status">${opts(["planned","in_transit","delivered","failed"],"planned")}</select></div>
      </div><button class="btn btn-primary" style="margin-top:10px;">Save delivery</button></form>
      <div class="data-table-wrap" style="margin-top:16px;"><table><thead><tr><th>Date</th><th>Site</th><th>Parcels</th><th>Families</th><th>Status</th></tr></thead>
        <tbody>${deliveries.map(x => `<tr><td>${esc(x.delivery_date)}</td><td>${esc(x.site)}</td><td>${x.parcels}</td><td>${x.families}</td><td>${esc(x.status)}</td></tr>`).join("") || `<tr><td colspan="5">No deliveries yet</td></tr>`}</tbody></table></div></div>
    <div class="dash-card" style="margin-bottom:16px;"><h3>Funding</h3>
      <form onsubmit="addTrackerFunding(event)"><div class="row2">
        <div><label>Source</label><input name="source_name" required></div>
        <div><label>Type</label><select name="source_type">${opts(["donor","sponsor","government","other"])}</select></div>
        <div><label>Amount (R)</label><input name="amount" type="number" min="0" required></div>
        <div><label>Date</label><input name="received_date" type="date" required value="${new Date().toISOString().slice(0,10)}"></div>
        <div><label>Status</label><select name="status">${opts(["pledged","confirmed","received","cancelled"],"received")}</select></div>
      </div><button class="btn btn-primary" style="margin-top:10px;">Save funding</button></form>
      <div class="data-table-wrap" style="margin-top:16px;"><table><thead><tr><th>Source</th><th>Type</th><th>Amount</th><th>Date</th><th>Status</th></tr></thead>
        <tbody>${funding.map(x => `<tr><td>${esc(x.source_name)}</td><td>${esc(x.source_type)}</td><td>${fmtR(x.amount)}</td><td>${esc(x.received_date)}</td><td>${esc(x.status)}</td></tr>`).join("") || `<tr><td colspan="5">No funding yet</td></tr>`}</tbody></table></div></div>
    <div class="dash-card"><h3>Resources</h3>
      <form onsubmit="addTrackerResource(event)"><div class="row2">
        <div><label>Item</label><input name="item" required></div>
        <div><label>Qty</label><input name="qty" type="number" min="0" required></div>
        <div><label>Unit</label><input name="unit" placeholder="kg / boxes"></div>
        <div><label>Source</label><input name="source_name"></div>
        <div><label>Date</label><input name="received_date" type="date" required value="${new Date().toISOString().slice(0,10)}"></div>
        <div><label>Status</label><select name="status">${opts(["planned","in_transit","received","distributed"],"received")}</select></div>
      </div><button class="btn btn-primary" style="margin-top:10px;">Save resource</button></form>
      <div class="data-table-wrap" style="margin-top:16px;"><table><thead><tr><th>Item</th><th>Qty</th><th>Unit</th><th>Source</th><th>Date</th><th>Status</th></tr></thead>
        <tbody>${resources.map(x => `<tr><td>${esc(x.item)}</td><td>${x.qty}</td><td>${esc(x.unit||"—")}</td><td>${esc(x.source_name||"—")}</td><td>${esc(x.received_date)}</td><td>${esc(x.status)}</td></tr>`).join("") || `<tr><td colspan="6">No resources yet</td></tr>`}</tbody></table></div></div>`;
}
async function addTrackerTask(e) { e.preventDefault(); const f = values(e.target);
  ok(await db.from("tracker_tasks").insert({ tracker_id: window._openTrackerId, title: f.title, description: f.description || null, assignee_id: f.assignee_id || null, priority: f.priority, status: f.status, due_date: f.due_date || null })); renderWorkspace(); }
window.addTrackerTask = addTrackerTask;
async function addTrackerDelivery(e) { e.preventDefault(); const f = values(e.target);
  ok(await db.from("tracker_deliveries").insert({ tracker_id: window._openTrackerId, site: f.site, delivery_date: f.delivery_date, parcels: Number(f.parcels||0), families: Number(f.families||0), status: f.status })); renderWorkspace(); }
window.addTrackerDelivery = addTrackerDelivery;
async function addTrackerFunding(e) { e.preventDefault(); const f = values(e.target);
  ok(await db.from("tracker_funding").insert({ tracker_id: window._openTrackerId, source_name: f.source_name, source_type: f.source_type, amount: Number(f.amount||0), received_date: f.received_date, status: f.status })); renderWorkspace(); }
window.addTrackerFunding = addTrackerFunding;
async function addTrackerResource(e) { e.preventDefault(); const f = values(e.target);
  ok(await db.from("tracker_resources").insert({ tracker_id: window._openTrackerId, item: f.item, qty: Number(f.qty||0), unit: f.unit || null, source_name: f.source_name || null, received_date: f.received_date, status: f.status })); renderWorkspace(); }
window.addTrackerResource = addTrackerResource;
async function markTaskDone(id) { ok(await db.from("tracker_tasks").update({ status: "done", completed_at: new Date().toISOString() }).eq("id", id)); renderWorkspace(); }
window.markTaskDone = markTaskDone;

// ================= APPROVALS with Placement Intelligence =================
async function renderApprovals(ws) {
  const list = ok(await db.from("structures").select().order("created_at", { ascending: false }));
  const rows = list.map(x => {
    const pillClass = x.status === "approved" ? "pill-approved" : x.status === "pending" ? "pill-pending" : x.status === "declined" ? "pill-declined" : "pill-diverted";
    return `<tr>
      <td><b>${esc(x.name)}</b><br><small>${esc(x.type)} · Reg: ${esc(x.reg_no)}</small></td>
      <td>${esc(x.address)}<br><small>${esc(x.phone)}</small></td>
      <td><b>${esc(x.municipality || "—")}</b><br><small>Wards: ${esc(x.wards || "—")}</small></td>
      <td>${fmtDT(x.created_at)}</td>
      <td><span class="pill ${pillClass}">${esc(x.status)}</span></td>
      <td>
        <div class="action-row">
          <button class="btn btn-primary btn-sm" onclick="approveStructure('${x.id}')">Approve</button>
          <button class="btn btn-danger btn-sm" onclick="rejectStructure('${x.id}')">Reject</button>
          <button class="btn btn-outline btn-sm" onclick="showPlacement('${esc(x.municipality||"")}', '${x.id}')">Placement Intelligence</button>
        </div>
        <details class="divert-box"><summary>Divert to new municipality / ward</summary>
          <div class="divert-fields">
            <select id="div-m-${x.id}">${muni(x.municipality || "")}</select>
            <input id="div-w-${x.id}" placeholder="New wards" value="${esc(x.wards || "")}">
            <button class="btn btn-forest btn-sm" onclick="divertStructure('${x.id}')">Send diversion proposal</button>
          </div></details>
        <div id="placement-${x.id}" style="margin-top:8px;"></div>
      </td></tr>`;
  }).join("");

  ws.innerHTML = `<div class="dash-card"><h3>New Registrations & Municipal Placement</h3>
    <p style="font-size:.88rem;color:var(--muted);margin-bottom:14px;">Approve directly, reject with reason, or divert the applicant. Use <b>Placement Intelligence</b> to see nearby municipalities with higher need score and lower NPO coverage.</p>
    <div class="data-table-wrap"><table>
      <thead><tr><th>Organisation</th><th>Address</th><th>Municipality / Wards</th><th>Registered</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="6">No registrations yet</td></tr>`}</tbody></table></div></div>`;
}

async function showPlacement(muniName, structureId) {
  const box = $("placement-" + structureId);
  if (!box) return;
  if (!muniName) { box.innerHTML = `<p style="color:var(--danger);">Applicant has no municipality.</p>`; return; }
  box.innerHTML = "Analysing placement...";
  try {
    const { data, error } = await db.rpc("placement_suggestion", { selected_municipality: muniName });
    if (error) throw error;
    const rows = data || [];
    if (!rows.length) { box.innerHTML = `<p style="color:var(--muted);font-size:.82rem;">No adjacent alternatives found.</p>`; return; }
    box.innerHTML = `<div style="background:var(--cream);padding:10px;border-radius:8px;font-size:.82rem;max-width:420px;">
      <b>Alternative placements in ${esc(rows[0].suggested_province)}:</b>
      <ul style="margin:6px 0 0 16px;padding:0;">
        ${rows.slice(0,3).map(r => `<li style="margin-bottom:4px;">
          <b>${esc(r.suggested_municipality)}</b> — need score ${Number(r.suggested_need_score).toFixed(1)}, active NPOs: ${r.suggested_npo_count} (${esc(r.reason)})
        </li>`).join("")}
      </ul></div>`;
  } catch (err) { box.innerHTML = `<p style="color:var(--danger);">${esc(err.message)}</p>`; }
}
window.showPlacement = showPlacement;

async function approveStructure(id) {
  ok(await db.rpc("decide_structure", { s: id, decision: "approved" }));
  await fetch("/api/structure-decision", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ structure_id: id, decision: "approved" }) });
  renderWorkspace();
}
async function rejectStructure(id) {
  const reason = prompt("Reason for rejection:", "Area already served or incomplete registration details");
  if (reason === null) return;
  ok(await db.rpc("admin_reject_structure", { s: id, reason }));
  await fetch("/api/structure-decision", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ structure_id: id, decision: "rejected", reason }) });
  renderWorkspace();
}
async function divertStructure(id) {
  const newMuni = $("div-m-" + id)?.value; const newWards = $("div-w-" + id)?.value?.trim();
  if (!newMuni) return alert("Select a municipality.");
  ok(await db.rpc("admin_divert_structure", { s: id, new_muni: newMuni, new_wards: newWards }));
  await fetch("/api/structure-decision", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ structure_id: id, decision: "diverted", new_municipality: newMuni, new_wards: newWards }) });
  renderWorkspace();
}
window.approveStructure = approveStructure; window.rejectStructure = rejectStructure; window.divertStructure = divertStructure;

// ================= STAKEHOLDERS, NETWORK, ORG DASH, RECORD TABS, PAYMENTS, USERS, ETC. =================
// (kept as-is — see prior full file; unchanged except Municipality features above)
// Paste the remaining functions from the previous app.js unchanged:
//   renderStakeholders, renderNetwork, renderOrgDashboard, renderRecordTab,
//   addRecord, renderPayments, decidePayment, renderUsers, sendInvite,
//   updateUserRole, deleteInvitation, renderTeam, renderRoster, NEEDS,
//   renderNeeds, saveNeeds, renderHouseholds, renderScheduler, addSlot,
//   renderCoverage, renderHistory, and the boot block.
//
// (Continues below — the remaining unchanged functions from your existing app.js go here.)

// ===== PASTE FROM HERE: all remaining functions from previous app.js that were not redefined in this file =====

async function renderStakeholders(ws) {
  const [Sp, D, S] = await Promise.all([db.from("sponsors").select().order("date", { ascending: false }), db.from("donations").select().order("date", { ascending: false }), db.from("structures").select()]);
  const sponsors = Sp.data || [], donations = D.data || [], structures = S.data || [];
  const sName = id => structures.find(x => x.id === id)?.name || "—";
  ws.innerHTML = `<div class="dash-grid">
    <div class="dash-card span-12"><h3>Sponsors <small>All organisations & sponsorships</small></h3>
      <div class="data-table-wrap"><table><thead><tr><th>Sponsor</th><th>Type</th><th>Organisation</th><th>Amount</th><th>Date</th><th>Notes</th></tr></thead>
        <tbody>${sponsors.map(x => `<tr><td><b>${esc(x.name)}</b></td><td>${esc(x.type || "—")}</td><td>${esc(sName(x.structure_id))}</td><td><b>${fmtR(x.amount)}</b></td><td>${esc(x.date || "—")}</td><td>${esc(x.notes || "—")}</td></tr>`).join("") || `<tr><td colspan="6">No sponsors recorded yet</td></tr>`}</tbody></table></div></div>
    <div class="dash-card span-12"><h3>Donors & Pledges</h3>
      <div class="data-table-wrap"><table><thead><tr><th>Donor</th><th>Organisation</th><th>Amount</th><th>Date</th><th>Reference</th><th>Status</th></tr></thead>
        <tbody>${donations.map(x => `<tr><td><b>${esc(x.donor)}</b></td><td>${esc(sName(x.structure_id))}</td><td><b>${fmtR(x.amount)}</b></td><td>${esc(x.date || "—")}</td><td>${esc(x.reference || "—")}</td><td>${esc(x.status || "Pending")}</td></tr>`).join("") || `<tr><td colspan="6">No donors recorded yet</td></tr>`}</tbody></table></div></div></div>`;
}

async function renderNetwork(ws) {
  const [S, V, D, Pay, Sp, Res] = await Promise.all([db.from("structures").select().order("name"), db.from("volunteers").select(), db.from("donations").select(), db.from("payments").select(), db.from("sponsors").select(), db.from("resources").select()]);
  const structures = S.data || [], volunteers = V.data || [], donations = D.data || [], payments = Pay.data || [], sponsors = Sp.data || [], resources = Res.data || [];
  ws.innerHTML = `<div class="dash-card"><h3>All Organisations, Volunteers & Financial Status <small>Read-only network view</small></h3>
    <div class="data-table-wrap"><table>
      <thead><tr><th>Organisation</th><th>Municipality / Wards</th><th>Status</th><th>Volunteers</th><th>Donors</th><th>Sponsors</th><th>Resources</th><th>Funding</th><th>Spent</th><th>Balance</th></tr></thead>
      <tbody>${structures.map(s => {
        const vols = volunteers.filter(v => v.structure_id === s.id);
        const dons = [...new Set(donations.filter(d => d.structure_id === s.id).map(d => d.donor))];
        const sps = sponsors.filter(sp => sp.structure_id === s.id);
        const res = resources.filter(r => r.structure_id === s.id);
        const fund = donations.filter(d => d.structure_id === s.id).reduce((n,r) => n + Number(r.amount||0), 0) + sps.reduce((n,r) => n + Number(r.amount||0), 0);
        const spent = payments.filter(p => p.structure_id === s.id).reduce((n,r) => n + Number(r.amount||0), 0);
        return `<tr><td><b>${esc(s.name)}</b><br><small>${esc(s.type)}</small></td><td>${esc(s.municipality || "—")}<br><small>${esc(s.wards || "—")}</small></td>
          <td><span class="pill pill-${s.status === "approved" ? "approved" : s.status === "declined" ? "declined" : "pending"}">${esc(s.status)}</span></td>
          <td>${vols.length ? vols.map(v => esc(v.name)).join(", ") : "—"}</td><td>${dons.length ? esc(dons.join(", ")) : "—"}</td>
          <td>${sps.length ? esc(sps.map(x => x.name).join(", ")) : "—"}</td><td>${res.length ? res.map(r => `${esc(r.item)} (${r.qty})`).join(", ") : "—"}</td>
          <td>${fmtR(fund)}</td><td>${fmtR(spent)}</td><td><b>${fmtR(fund - spent)}</b></td></tr>`;
      }).join("") || `<tr><td colspan="10">No organisations yet</td></tr>`}</tbody></table></div></div>`;
}

async function renderOrgDashboard(ws) {
  const [D, Pay, Sp, Res, V, Sl] = await Promise.all([db.from("donations").select(), db.from("payments").select(), db.from("sponsors").select(), db.from("resources").select(), db.from("volunteers").select(), db.from("slots").select()]);
  const donations = D.data || [], payments = Pay.data || [], sponsors = Sp.data || [], resources = Res.data || [], volunteers = V.data || [], slots = Sl.data || [];
  const fund = donations.reduce((n,r) => n + Number(r.amount||0), 0) + sponsors.reduce((n,r) => n + Number(r.amount||0), 0);
  const spent = payments.reduce((n,r) => n + Number(r.amount||0), 0);
  ws.innerHTML = `<div class="kpi-grid">
    <div class="kpi-card"><div class="kpi-label">Funding Received</div><div class="kpi-value">${fmtR(fund)}</div></div>
    <div class="kpi-card red"><div class="kpi-label">Spent</div><div class="kpi-value">${fmtR(spent)}</div></div>
    <div class="kpi-card green"><div class="kpi-label">Balance</div><div class="kpi-value">${fmtR(fund - spent)}</div></div>
    <div class="kpi-card"><div class="kpi-label">Volunteers</div><div class="kpi-value">${volunteers.length}</div><div class="kpi-sub">${slots.length} slots</div></div>
    <div class="kpi-card green"><div class="kpi-label">Resources Logged</div><div class="kpi-value">${resources.length}</div></div></div>
    <div class="dash-card"><h3>Quick Actions</h3><div class="action-row">
      <button class="btn btn-primary" onclick="navigate('funds')">+ Record Donation</button>
      <button class="btn btn-forest" onclick="navigate('sponsors')">+ Record Sponsor</button>
      <button class="btn btn-outline" onclick="navigate('payments')">+ Log Expense</button>
      <button class="btn btn-outline" onclick="navigate('resources')">+ Add Resource</button>
    </div></div>`;
}

async function renderRecordTab(ws, tableName, cols, label) {
  const rows = ok(await db.from(tableName).select().order("id", { ascending: false }));
  const typeMap = { amount: "number", qty: "number", parcels: "number", families: "number", homeless_households: "number", homeless_people: "number", petrol: "number", hire: "number", date: "date", received: "date" };
  const fieldsHtml = cols.map(c => {
    if (c === "type") return `<label>Type</label><select name="type">${opts(["Corporate","Individual","Foundation","Church","Government","Private","Hired","NPO"])}</select>`;
    if (c === "municipality") return `<label>Municipality</label><select name="municipality">${muni(vol?.municipality || "City of Tshwane")}</select>`;
    return `<label>${c.replace(/_/g," ")}</label><input name="${c}" type="${typeMap[c] || "text"}" required>`;
  }).join("");
  ws.innerHTML = `<div class="dash-card" style="margin-bottom:18px;"><h3>Add ${label}</h3>
    <form onsubmit="addRecord(event,'${tableName}')"><div class="row2">${fieldsHtml}</div>
      <button class="btn btn-primary" style="margin-top:14px;">Save ${label}</button></form></div>
    <div class="dash-card"><h3>${label} Records</h3><div class="data-table-wrap"><table>
      <thead><tr>${cols.map(c => `<th>${c.replace(/_/g," ")}</th>`).join("")}</tr></thead>
      <tbody>${rows.map(r => `<tr>${cols.map(c => `<td>${esc(r[c] ?? "—")}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="${cols.length}">No records yet</td></tr>`}</tbody></table></div></div>`;
}
async function addRecord(e, tableName) { e.preventDefault(); ok(await db.from(tableName).insert(values(e.target))); renderWorkspace(); }
window.addRecord = addRecord;

async function renderPayments(ws) {
  const rows = ok(await db.from("payments").select().order("id", { ascending: false }));
  ws.innerHTML = `<div class="dash-card" style="margin-bottom:18px;"><h3>Prepare Payment</h3>
    <form onsubmit="addRecord(event,'payments')"><div class="row2">
      <div><label>Payee</label><input name="payee" required></div>
      <div><label>Amount (R)</label><input name="amount" type="number" min="1" required></div>
      <div><label>Reason</label><input name="reason" required></div>
      <div><label>Date</label><input name="date" type="date" required></div>
    </div><button class="btn btn-primary" style="margin-top:14px;">Submit Payment</button></form></div>
    <div class="dash-card"><h3>Payments & Approvals</h3><div class="data-table-wrap"><table>
      <thead><tr><th>Payee</th><th>Amount</th><th>Reason</th><th>Date</th><th>Status</th><th>Action</th></tr></thead>
      <tbody>${rows.map(r => `<tr><td>${esc(r.payee)}</td><td><b>${fmtR(r.amount)}</b></td><td>${esc(r.reason || "—")}</td><td>${esc(r.date || "—")}</td><td>${esc(r.status || "Pending")}</td>
        <td>${r.status === "Pending" && (me.role === "accountant" || me.role === "admin" || me.platform_admin)
          ? `<button class="btn btn-forest btn-sm" onclick="decidePayment(${r.id},'Approved')">Approve</button>
             <button class="btn btn-danger btn-sm" onclick="decidePayment(${r.id},'Rejected')">Reject</button>` : "—"}</td></tr>`).join("") || `<tr><td colspan="6">No payments yet</td></tr>`}</tbody></table></div></div>`;
}
async function decidePayment(id, status) { ok(await db.from("payments").update({ status, approved_by: user.id }).eq("id", id)); renderWorkspace(); }
window.decidePayment = decidePayment;

async function renderUsers(ws) {
  const isPlatform = !!me.platform_admin;
  const [pRes, iRes] = await Promise.all([db.rpc("list_visible_profiles"), db.rpc("list_invitations")]);
  const profiles = pRes.data || [];
  const invitations = iRes.data || [];
  const inviteRoleOptions = isPlatform ? ROLES_ALL : ROLES_FOR_ADMIN;
  ws.innerHTML = `
    <div class="dash-card" style="margin-bottom:18px;"><h3>Invite a User</h3>
      <p style="font-size:.86rem;color:var(--muted);margin-bottom:10px;">${isPlatform ? "Platform Admin can invite any role including Admin and Platform Admin." : "Organisation Admin can invite operational roles only (not Admin or Platform Admin)."}</p>
      <form onsubmit="sendInvite(event)"><div class="row2">
        <div><label>Email</label><input name="email" type="email" required></div>
        <div><label>Full name</label><input name="full_name" required></div>
        <div><label>Role</label><select name="role">${opts(inviteRoleOptions, "volunteer")}</select></div>
      </div><button class="btn btn-primary" style="margin-top:14px;">Send Invitation</button></form></div>
    <div class="dash-card" style="margin-bottom:18px;"><h3>Pending & Sent Invitations</h3>
      <div class="data-table-wrap"><table>
        <thead><tr><th>Email</th><th>Name</th><th>Role</th><th>Status</th><th>Sent</th><th></th></tr></thead>
        <tbody>${invitations.map(x => `<tr><td>${esc(x.email)}</td><td>${esc(x.full_name || "—")}</td><td>${esc(x.role.replace("_"," "))}</td>
          <td>${esc(x.status)}</td><td>${fmtDT(x.created_at)}</td>
          <td>${["pending","sent"].includes(x.status) ? `<button class="btn btn-danger btn-sm" onclick="deleteInvitation(${x.id})">Delete</button>` : "—"}</td></tr>`).join("") || `<tr><td colspan="6">No invitations yet</td></tr>`}</tbody></table></div></div>
    <div class="dash-card"><h3>Users & Roles <small>${isPlatform ? "all profiles" : "your organisation only — platform admins hidden"}</small></h3>
      <div class="data-table-wrap"><table>
        <thead><tr><th>Email</th><th>Role</th><th>Approved</th><th>Structure</th></tr></thead>
        <tbody>${profiles.map(x => `<tr><td>${esc(x.email)}</td>
          <td>${isPlatform ? `<select onchange="updateUserRole('${x.id}', this.value, ${x.approved})">${opts(ROLES_ALL, x.role)}</select>` : `<select onchange="updateUserRole('${x.id}', this.value, ${x.approved})">${opts(ROLES_FOR_ADMIN, x.role)}</select>`}</td>
          <td><input type="checkbox" ${x.approved ? "checked" : ""} onchange="updateUserRole('${x.id}', '${x.role}', this.checked)" style="width:auto"></td>
          <td>${x.structure_id ? "Assigned" : "—"}</td></tr>`).join("") || `<tr><td colspan="4">No users visible</td></tr>`}</tbody></table></div></div>`;
}
async function sendInvite(e) {
  e.preventDefault(); const f = values(e.target); const isPlatform = !!me.platform_admin; const role = f.role;
  if (!isPlatform && ["admin","platform_admin"].includes(role)) return alert("Only Platform Admin can invite Admin or Platform Admin.");
  try {
    if (isPlatform) ok(await db.rpc("invite_user_platform", { p_email: f.email, p_name: f.full_name, p_role: role, p_structure: me.structure_id || null }));
    else ok(await db.rpc("invite_user_structure", { p_email: f.email, p_name: f.full_name, p_role: role }));
    const r = await fetch("/api/send-invite", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: f.email, full_name: f.full_name, role, structure_name: "" }) });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) alert("Invite saved to DB, but email failed: " + (out.error || r.status));
    else alert("Invitation saved and email sent to " + f.email);
    renderWorkspace();
  } catch (err) { alert("Invite error: " + err.message); }
}
window.sendInvite = sendInvite;
async function updateUserRole(id, role, approved) {
  try { ok(await db.rpc("update_user_role", { uid: id, new_role: role, new_approved: !!approved })); renderWorkspace(); }
  catch (err) { alert(err.message); }
}
window.updateUserRole = updateUserRole;
async function deleteInvitation(id) {
  if (!confirm("Delete this pending invitation?")) return;
  try { ok(await db.rpc("delete_invitation", { inv_id: id })); renderWorkspace(); }
  catch (err) { alert("Delete failed: " + err.message); }
}
window.deleteInvitation = deleteInvitation;

async function renderTeam(ws) {
  const v = ok(await db.from("volunteers").select("*, slots(*)").eq("structure_id", me.structure_id));
  ws.innerHTML = `<div class="dash-card"><h3>Our Volunteers</h3><div class="data-table-wrap"><table>
    <thead><tr><th>Name</th><th>Position</th><th>Municipality</th><th>Email</th><th>Slots</th></tr></thead>
    <tbody>${v.map(x => `<tr><td><b>${esc(x.name)}</b></td><td>${esc(x.position || "—")}</td><td>${esc(x.municipality || "—")}</td><td>${esc(x.email || "—")}</td><td>${(x.slots || []).length}</td></tr>`).join("") || `<tr><td colspan="5">No volunteers yet</td></tr>`}</tbody></table></div></div>`;
}
async function renderRoster(ws) {
  const s = ok(await db.from("slots").select().eq("volunteer_id", user.id));
  ws.innerHTML = `<div class="dash-card"><h3>My Weekly Roster</h3><div class="data-table-wrap"><table>
    <thead><tr><th>Day</th><th>Hour</th><th>Task</th><th>Place</th></tr></thead>
    <tbody>${s.map(x => `<tr><td>${DAYS[x.day] || x.day}</td><td>${hh(x.hour)}</td><td>${esc(x.task || "General")}</td><td>${esc(x.place || "To be assigned")}</td></tr>`).join("") || `<tr><td colspan="4">No shifts assigned yet</td></tr>`}</tbody></table></div></div>`;
}
const NEEDS = ["Households","Families","Individuals","Child-headed households","Elderly-headed households","Age 0 to 5","Primary school","Secondary school","School leavers","Adults","60 and over","Homeless","Living with disability","Unemployed adults","No income or grant","Family parcels","Street packs","Baby food packs","Special diets","Children's clothing","Adult clothing","Shoes","Blankets","School uniforms","School shoes","Stationery packs","School meals","No water","No cooking facilities","No electricity","Need shelter","Hygiene packs","Health or social work referrals"];
async function renderNeeds(ws) {
  const past = ok(await db.from("needs").select().order("updated_at", { ascending: false }));
  const last = past[0] || { data: {} };
  ws.innerHTML = `<div class="dash-card" style="margin-bottom:18px;"><h3>Save Needs Analysis</h3>
    <form onsubmit="saveNeeds(event)"><div class="row2">
      <div><label>Municipality</label><select name="municipality">${muni(last.municipality || vol?.municipality || "City of Tshwane")}</select></div>
      <div><label>Ward / Area</label><input name="ward" required value="${esc(last.ward || "")}"></div></div>
      <div class="row2" style="margin-top:10px;">${NEEDS.map(n => `<div><label>${n}</label><input name="${n}" type="number" min="0" value="${esc(last.data[n] ?? "")}"></div>`).join("")}</div>
      <button class="btn btn-primary" style="margin-top:14px;">Save Needs</button></form></div>
    <div class="dash-card"><h3>History</h3><div class="data-table-wrap"><table>
      <thead><tr><th>Updated</th><th>Municipality</th><th>Ward</th><th>Households</th></tr></thead>
      <tbody>${past.map(x => `<tr><td>${fmtDT(x.updated_at)}</td><td>${esc(x.municipality)}</td><td>${esc(x.ward)}</td><td>${esc(x.data.Households || "—")}</td></tr>`).join("") || `<tr><td colspan="4">No entries yet</td></tr>`}</tbody></table></div></div>`;
}
async function saveNeeds(e) { e.preventDefault(); const { municipality, ward, ...data } = values(e.target); ok(await db.from("needs").insert({ municipality, ward, data })); renderWorkspace(); }
window.saveNeeds = saveNeeds;

async function renderHouseholds(ws) {
  const list = ok(await db.from("households").select().order("id", { ascending: false }));
  ws.innerHTML = `<div class="dash-card" style="margin-bottom:18px;"><h3>Record Household</h3>
    <form onsubmit="addRecord(event,'households')"><div class="row2">
      <div><label>Municipality</label><select name="municipality">${muni(vol?.municipality || "City of Tshwane")}</select></div>
      <div><label>Street address</label><input name="address" required></div>
      <div><label>Adult contact (18+)</label><input name="adult_name"></div>
      <div><label>Phone</label><input name="phone"></div></div>
      <button class="btn btn-primary" style="margin-top:14px;">Save Household</button></form></div>
    <div class="dash-card"><h3>Households</h3><div class="data-table-wrap"><table>
      <thead><tr><th>Address</th><th>Contact</th><th>Child-headed</th><th>Consent</th><th>Follow-up</th></tr></thead>
      <tbody>${list.map(x => `<tr><td>${esc(x.address)}</td><td>${esc(x.adult_name || "—")}<br><small>${esc(x.phone || "")}</small></td><td>${x.child_headed ? "Yes" : "No"}</td><td>${esc(x.consent || "Pending")}</td><td>${esc(x.case_status || "—")}</td></tr>`).join("") || `<tr><td colspan="5">No households yet</td></tr>`}</tbody></table></div></div>`;
}

async function renderScheduler(ws) {
  const v = ok(await db.from("volunteers").select("*, slots(*)").eq("structure_id", me.structure_id));
  ws.innerHTML = `<div class="dash-card" style="margin-bottom:16px;"><h3>Add Slot</h3>
    <form onsubmit="addSlot(event)"><div class="row2">
      <div><label>Volunteer</label><select name="volunteer"><option value="">Choose</option>${v.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select></div>
      <div><label>Day</label><select name="day">${DAYS.map((d, i) => `<option value="${i}">${d}</option>`).join("")}</select></div>
      <div><label>Hour</label><select name="hour">${HOURS.map(h => `<option value="${h}">${hh(h)}</option>`).join("")}</select></div>
      <div><label>Task</label><input name="task" placeholder="Packing / Driver / Distribution"></div>
      <div><label>Place</label><input name="place" placeholder="Site / centre name"></div></div>
      <button class="btn btn-primary" style="margin-top:14px;">Add slot</button></form></div>
    <div class="dash-card"><h3>Scheduler — Volunteers & Shifts</h3><div class="data-table-wrap"><table>
      <thead><tr><th>Volunteer</th><th>Position</th><th>Shifts</th></tr></thead>
      <tbody>${v.map(p => `<tr><td><b>${esc(p.name)}</b></td><td>${esc(p.position || "—")}</td><td>${(p.slots || []).map(s => `${DAYS[s.day] || s.day} ${hh(s.hour)} (${esc(s.task || "General")}, ${esc(s.place || "—")})`).join("<br>") || "—"}</td></tr>`).join("") || `<tr><td colspan="3">No volunteers</td></tr>`}</tbody></table></div></div>`;
}
async function addSlot(e) {
  e.preventDefault(); const f = values(e.target);
  if (!f.volunteer) return alert("Choose a volunteer.");
  try { ok(await db.rpc("add_volunteer_slot", { p_volunteer: f.volunteer, p_day: Number(f.day), p_hour: Number(f.hour), p_task: f.task || "General", p_place: f.place || "To be assigned" })); renderWorkspace(); }
  catch (err) { alert("Add slot failed: " + err.message); }
}
window.addSlot = addSlot;

async function renderCoverage(ws) {
  const c = ok(await db.rpc("coverage"));
  ws.innerHTML = `<div class="dash-card"><h3>Municipal Coverage</h3><div class="data-table-wrap"><table>
    <thead><tr><th>Municipality</th><th>Structures</th><th>Need</th><th>Capacity</th><th>Flag</th></tr></thead>
    <tbody>${c.map(x => `<tr><td>${esc(x.municipality)}</td><td>${x.structures}</td><td>${x.need ?? "—"}</td><td>${x.capacity ?? "—"}</td><td>${esc(x.flag)}</td></tr>`).join("") || `<tr><td colspan="5">No coverage data</td></tr>`}</tbody></table></div></div>`;
}

async function renderHistory(ws) {
  const log = ok(await db.from("audit_log").select().order("id", { ascending: false }).limit(150));
  ws.innerHTML = `<div class="dash-card"><h3>Audit Log</h3><div class="data-table-wrap"><table>
    <thead><tr><th>Timestamp</th><th>Table</th><th>Action</th></tr></thead>
    <tbody>${log.map(x => `<tr><td>${fmtDT(x.at)}</td><td>${esc(x.table_name)}</td><td>${esc(x.action)}</td></tr>`).join("") || `<tr><td colspan="3">No audit entries yet</td></tr>`}</tbody></table></div></div>`;
}

// ================= BOOT =================
(async function boot() {
  if (!db) return;
  if (window.location.hash.includes("access_token") || window.location.hash.includes("refresh_token")) {
    setTimeout(() => history.replaceState(null, "", window.location.pathname), 800);
  }
  db.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_IN" || event === "PASSWORD_RECOVERY" || event === "TOKEN_REFRESHED") load();
  });
  load();
})();