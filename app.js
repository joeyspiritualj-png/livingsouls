// ============================================================
// LIVING SOULS — app.js (Auth, Admin Profile, Trackers, Unified Scheduler)
// ============================================================

const URL_ = "https://tjqdolsicbchmjkhqscu.supabase.co";
const KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRqcWRvbHNpY2JjaG1qa2hxc2N1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc0ODQ4NzUsImV4cCI6MjExMzA2MDg3NX0.aqTQFis1u27TCI6z7BCkV6geHQ_PS4GUeuDctKfQap4"; // <-- KEEP YOUR FULL SUPABASE ANON KEY HERE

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
  pub.classList.add("hidden");
  app.classList.add("hidden");
  gate.classList.add("hidden");

  if (!user) { pub.classList.remove("hidden"); return; }

  let pRes = await db.from("profiles").select().eq("id", user.id).maybeSingle();
  if (!pRes.data) {
    await db.from("profiles").insert({ id: user.id, email: user.email });
    pRes = await db.from("profiles").select().eq("id", user.id).single();
  }
  me = pRes.data;

  if (user.user_metadata?.has_password !== true) {
    gate.classList.remove("hidden");
    $("gateBox").innerHTML = `<div class="auth-wrap">
      <h2>Create your password</h2>
      <p style="font-size:.92rem;color:var(--muted);margin-top:4px;">Choose a password (min 8 characters).</p>
      <form onsubmit="setPw(event)">
        <label>New password</label>
        <input id="pw" type="password" minlength="8" required>
        <button class="btn btn-primary btn-block" style="margin-top:16px;">Save password & continue</button>
      </form>
    </div>`;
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
      <p style="font-size:.92rem;color:var(--muted);margin-top:4px;">Complete your Living Souls staff details.</p>
      <label>Full name</label>
      <input name="full_name" required value="${esc(user.user_metadata?.full_name || "")}">
      <label>Phone</label>
      <input name="admin_phone" required>
      <label>Your role</label>
      <select name="admin_kind" required>
        <option value="platform_admin" ${me.platform_admin ? "selected" : ""}>Platform Admin (Executive)</option>
        <option value="admin" ${!me.platform_admin ? "selected" : ""}>Admin</option>
      </select>
      <label>Region / Area (optional)</label>
      <input name="admin_region" placeholder="e.g. Gauteng / National">
      <button class="btn btn-primary btn-block" style="margin-top:16px;">Save & continue</button>
    </form>`;
    return;
  }

  vol = ok(await db.from("volunteers").select().eq("id", user.id).maybeSingle());

  if (!isLivingSoulsAdmin) {
    if (!me.structure_id) {
      gate.classList.remove("hidden");
      await renderChooseStructureGate();
      return;
    }
    const st = ok(await db.from("structures").select().eq("id", me.structure_id).single());
    if (st.status === "diverted" && st.diversion_status === "pending") {
      gate.classList.remove("hidden");
      $("gateBox").innerHTML = `<div class="auth-wrap">
        <h2>Proposed relocation for ${esc(st.name)}</h2>
        <div style="background:var(--cream);padding:12px;border-radius:8px;font-size:.92rem;margin-top:10px;">
          <div><b>Municipality:</b> ${esc(st.diverted_municipality || "—")}</div>
          <div><b>Wards:</b> ${esc(st.diverted_wards || "—")}</div>
        </div>
        <div style="display:flex;gap:10px;margin-top:16px;">
          <button class="btn btn-primary" onclick="respondDiversion('${st.id}', true)">Accept relocation</button>
          <button class="btn btn-danger" onclick="respondDiversion('${st.id}', false)">Decline</button>
        </div>
      </div>`;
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
    if (!vol) {
      gate.classList.remove("hidden");
      renderOnboardGate();
      return;
    }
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

async function respondDiversion(s, accept) {
  ok(await db.rpc("respond_diversion", { s, accept }));
  load();
}
window.respondDiversion = respondDiversion;

async function renderChooseStructureGate() {
  const list = ok(await db.rpc("list_structures"));
  const structureOptions = list.length
    ? list.map(x => `<option value="${x.id}">${esc(x.name)} (${esc(x.municipality)})</option>`).join("")
    : `<option value="">No approved structures yet — register yours below</option>`;

  $("gateBox").innerHTML = `
    <form class="auth-wrap" style="margin-bottom:18px;" onsubmit="join(event)">
      <h2>Volunteer with a structure</h2>
      <label>Choose structure</label>
      <select name="s" required><option value="">Choose</option>${structureOptions}</select>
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
      <input type="checkbox" required style="width:auto;margin-top:3px;">
      I offer my time freely, without pay, and agree to Living Souls keeping these details.
    </label>
    <button class="btn btn-primary btn-block" style="margin-top:14px;">Sign and submit</button>
  </form>`;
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
  $("sideRole").textContent = me.platform_admin
    ? "Platform Executive Admin"
    : (me.role === "admin" ? "Organisation Admin" : (me.approved ? me.role.replace("_"," ") : "Pending Role"));

  const pendingCount = isAdmin
    ? (await db.from("structures").select("id").in("status", ["pending", "diverted"])).data?.length || 0
    : 0;

  const groups = [];

  if (isAdmin) {
    groups.push({
      title: "Executive",
      items: [
        { id: "dashboard", label: me.platform_admin ? "Executive Dashboard" : "Admin Dashboard" },
        { id: "trackers", label: "Tracker Management" },
        { id: "approvals", label: "Registrations & Approvals", badge: pendingCount || null },
        { id: "stakeholders", label: "Stakeholders & Sponsors" },
        { id: "network", label: "NPO & NGO Network" }
      ]
    });
    groups.push({
      title: "Governance",
      items: [
        { id: "users", label: "Users & Invitations" },
        { id: "coverage", label: "Municipal Coverage" },
        { id: "history", label: "Audit Log" }
      ]
    });
    groups.push({
      title: "Own Organisation",
      items: [
        { id: "org-dashboard", label: "My NPO Dashboard" },
        { id: "roster", label: "Roster & Scheduling" },
        { id: "funds", label: "Funds & Donations" },
        { id: "sponsors", label: "Sponsors" },
        { id: "resources", label: "Resources & Stock" },
        { id: "payments", label: "Expenses & Payments" },
        { id: "distributions", label: "Distributions" },
        { id: "vehicles", label: "Vehicles & Trips" },
        { id: "needs", label: "Needs Analysis" },
        { id: "households", label: "Households" }
      ]
    });
  } else {
    groups.push({
      title: "My Workspace",
      items: [
        { id: "org-dashboard", label: "My Dashboard" },
        { id: "roster", label: "Roster & Scheduling" },
        { id: "needs", label: "Needs Analysis" }
      ]
    });
    if (["finance_admin","operations","logistics","accountant","scheduler"].includes(me.role)) {
      groups.push({
        title: "Organisation Operations",
        items: [
          { id: "trackers", label: "Tracker Management" },
          { id: "funds", label: "Funds & Donations" },
          { id: "sponsors", label: "Sponsors" },
          { id: "resources", label: "Resources & Stock" },
          { id: "payments", label: "Expenses & Payments" },
          { id: "distributions", label: "Distributions" },
          { id: "vehicles", label: "Vehicles & Trips" },
          { id: "households", label: "Households" }
        ]
      });
    }
  }

  $("sidebarNav").innerHTML = groups.map(g => `
    <div class="side-group">
      <div class="side-group-title">${g.title}</div>
      ${g.items.map(it => `
        <div class="side-item ${activeNav === it.id ? "active" : ""}" onclick="navigate('${it.id}')">
          <span>${it.label}</span>
          ${it.badge ? `<span class="side-badge">${it.badge}</span>` : ""}
        </div>`).join("")}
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
    trackers: "Tracker Management",
    "tracker-detail": "Tracker",
    approvals: "Registrations & Approvals",
    stakeholders: "Stakeholders & Sponsors",
    network: "NPO & NGO Network",
    "org-dashboard": "My NPO Dashboard",
    roster: "Roster & Scheduling",
    needs: "Needs Analysis",
    funds: "Funds & Donations",
    sponsors: "Sponsors",
    resources: "Resources & Stock",
    payments: "Expenses & Payments",
    distributions: "Distributions",
    vehicles: "Vehicles & Trips",
    households: "Households",
    users: "Users & Invitations",
    coverage: "Municipal Coverage",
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
    else if (activeNav === "org-dashboard") await renderOrgDashboard(ws);
    else if (activeNav === "roster") await renderRosterPage(ws);
    else if (activeNav === "needs") await renderNeeds(ws);
    else if (activeNav === "funds") await renderRecordTab(ws, "donations", ["donor","amount","date"], "Donor");
    else if (activeNav === "sponsors") await renderRecordTab(ws, "sponsors", ["name","type","amount","date"], "Sponsor");
    else if (activeNav === "resources") await renderRecordTab(ws, "resources", ["item","qty","unit","sponsor","received"], "Resource");
    else if (activeNav === "payments") await renderPayments(ws);
    else if (activeNav === "distributions") await renderRecordTab(ws, "distributions", ["municipality","site","parcels","families","homeless_households","homeless_people","date"], "Distribution");
    else if (activeNav === "vehicles") await renderRecordTab(ws, "trips", ["vehicle","type","driver","petrol","hire","date"], "Trip");
    else if (activeNav === "households") await renderHouseholds(ws);
    else if (activeNav === "users") await renderUsers(ws);
    else if (activeNav === "coverage") await renderCoverage(ws);
    else if (activeNav === "history") await renderHistory(ws);
  } catch (err) {
    ws.innerHTML = `<div class="dash-card" style="border-left:4px solid var(--danger);"><h3>Unable to load view</h3><p>${esc(err.message)}</p></div>`;
  }
}

// ================= EXECUTIVE DASHBOARD =================
async function renderExecutiveDashboard(ws) {
  const [S, V, D, Pay, Sp, Res, Sl] = await Promise.all([
    db.from("structures").select(),
    db.from("volunteers").select(),
    db.from("donations").select(),
    db.from("payments").select(),
    db.from("sponsors").select(),
    db.from("resources").select(),
    db.from("slots").select()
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
      <div class="dash-card span-8">
        <h3>Monthly Cashflow <small>Last 6 months · <span style="color:var(--terracotta)">Inflow</span> vs <span style="color:var(--forest)">Outflow</span></small></h3>
        <div class="bar-chart">
          ${months.map((m, i) => `
            <div class="bar-col">
              <div style="display:flex;gap:4px;align-items:flex-end;height:100%;width:100%;justify-content:center;">
                <div class="bar in" style="height:${Math.round((monthlyIn[i]/maxCash)*100)}%" title="In: ${fmtR(monthlyIn[i])}"></div>
                <div class="bar" style="height:${Math.round((monthlyOut[i]/maxCash)*100)}%" title="Out: ${fmtR(monthlyOut[i])}"></div>
              </div>
              <div class="bar-label">${monthLabel(m)}</div>
            </div>`).join("")}
        </div>
      </div>
      <div class="dash-card span-4">
        <h3>Top 10 NPOs <small>by funding</small></h3>
        <ol class="rank-list">
          ${topNpos.map((x, i) => `
            <li class="rank-item">
              <span class="rank-num">${i+1}</span>
              <span class="rank-name" title="${esc(x.name)}">${esc(x.name)}</span>
              <span class="rank-val">${fmtR(x.fund)}</span>
            </li>`).join("") || `<li class="rank-item">No data yet</li>`}
        </ol>
      </div>
      <div class="dash-card span-4">
        <h3>Top 10 Donors</h3>
        <ol class="rank-list">
          ${topDonors.map(([n,a], i) => `<li class="rank-item"><span class="rank-num">${i+1}</span><span class="rank-name">${esc(n)}</span><span class="rank-val">${fmtR(a)}</span></li>`).join("") || `<li class="rank-item">No donations yet</li>`}
        </ol>
      </div>
      <div class="dash-card span-4">
        <h3>Top 10 Sponsors</h3>
        <ol class="rank-list">
          ${topSponsors.map(([n,a], i) => `<li class="rank-item"><span class="rank-num">${i+1}</span><span class="rank-name">${esc(n)}</span><span class="rank-val">${fmtR(a)}</span></li>`).join("") || `<li class="rank-item">No sponsors yet</li>`}
        </ol>
      </div>
      <div class="dash-card span-4">
        <h3>Top 10 Volunteers <small>hours</small></h3>
        <ol class="rank-list">
          ${topVols.map(([n,h], i) => `<li class="rank-item"><span class="rank-num">${i+1}</span><span class="rank-name">${esc(n)}</span><span class="rank-val">${h} hrs</span></li>`).join("") || `<li class="rank-item">No hours logged</li>`}
        </ol>
      </div>
      <div class="dash-card span-6">
        <h3>Top Spenders <small>operational impact — encouraged</small></h3>
        <ol class="rank-list">
          ${topSpenders.map(([n,a], i) => `<li class="rank-item"><span class="rank-num">${i+1}</span><span class="rank-name">${esc(n)}</span><span class="rank-val">${fmtR(a)}</span></li>`).join("") || `<li class="rank-item">No payments logged</li>`}
        </ol>
      </div>
      <div class="dash-card span-6">
        <h3>Network Financial Snapshot <small>read-only overview</small></h3>
        <div class="data-table-wrap">
          <table>
            <thead><tr><th>Organisation</th><th>Municipality</th><th>Received</th><th>Spent</th><th>Balance</th></tr></thead>
            <tbody>
              ${npoRows.map(x => `<tr>
                <td><b>${esc(x.name)}</b></td>
                <td>${esc(x.municipality || "—")}</td>
                <td>${fmtR(x.fund)}</td>
                <td>${fmtR(x.spent)}</td>
                <td><b>${fmtR(x.balance)}</b></td>
              </tr>`).join("") || `<tr><td colspan="5">No organisations registered</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    </div>`;
}

// ================= TRACKER MANAGEMENT =================
async function renderTrackers(ws) {
  const isDrill = me.platform_admin || me.role === "admin";
  const canEdit = ["admin","operations","logistics","finance_admin","accountant","scheduler"].includes(me.role) || me.platform_admin;

  const period = window._trackerPeriod || "month";
  const now = new Date();
  let from = new Date(now.getFullYear(), now.getMonth(), 1);
  let to = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  if (period === "day")   { from = new Date(now); to = new Date(now); }
  if (period === "week")  { from = new Date(now); from.setDate(now.getDate() - now.getDay() + 1); to = new Date(from); to.setDate(from.getDate() + 6); }
  if (period === "3m")    { from = new Date(now); from.setMonth(now.getMonth() - 2); from.setDate(1); to = new Date(now.getFullYear(), now.getMonth() + 1, 0); }

  let structures = [];
  if (isDrill) {
    const sRes = await db.from("structures").select("id,name,municipality").order("name");
    structures = sRes.data || [];
  }
  const selectedStructure = window._trackerStructure || "";

  const sumRes = await db.rpc("tracker_summary", {
    p_structure: selectedStructure || null,
    p_from: from.toISOString().slice(0,10),
    p_to: to.toISOString().slice(0,10)
  });
  const summaries = sumRes.data || [];

  const totals = summaries.reduce((acc, r) => {
    acc.tasksOpen += Number(r.tasks_open || 0);
    acc.tasksDone += Number(r.tasks_done || 0);
    acc.deliveries += Number(r.deliveries_count || 0);
    acc.parcels += Number(r.parcels_total || 0);
    acc.funding += Number(r.funding_total || 0);
    acc.resources += Number(r.resources_total || 0);
    return acc;
  }, { tasksOpen: 0, tasksDone: 0, deliveries: 0, parcels: 0, funding: 0, resources: 0 });

  ws.innerHTML = `
    <div class="dash-card" style="margin-bottom:16px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
        <div>
          <div style="font-weight:700;color:var(--forest);">Period</div>
          <div class="period-row">
            ${["day","week","month","3m"].map(p =>
              `<button class="btn ${period===p?'btn-primary':'btn-outline'} btn-sm" onclick="_setTrackerPeriod('${p}')">${p==="3m"?"3 months":p}</button>`
            ).join("")}
          </div>
        </div>
        ${isDrill ? `
          <div>
            <div style="font-weight:700;color:var(--forest);">Drill down: structure</div>
            <select style="min-width:240px" onchange="_setTrackerStructure(this.value)">
              <option value="">All structures</option>
              ${structures.map(s => `<option value="${s.id}" ${selectedStructure===s.id?"selected":""}>${esc(s.name)} (${esc(s.municipality||"—")})</option>`).join("")}
            </select>
          </div>` : ""}
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Open Tasks</div><div class="kpi-value">${totals.tasksOpen}</div></div>
      <div class="kpi-card green"><div class="kpi-label">Completed Tasks</div><div class="kpi-value">${totals.tasksDone}</div></div>
      <div class="kpi-card"><div class="kpi-label">Deliveries</div><div class="kpi-value">${totals.deliveries}</div><div class="kpi-sub">${totals.parcels} parcels</div></div>
      <div class="kpi-card green"><div class="kpi-label">Funding in period</div><div class="kpi-value">${fmtR(totals.funding)}</div></div>
      <div class="kpi-card"><div class="kpi-label">Resources in period</div><div class="kpi-value">${totals.resources}</div></div>
    </div>

    <div class="dash-card" style="margin-bottom:18px;">
      <h3>Trackers</h3>
      <div class="data-table-wrap">
        <table>
          <thead><tr>
            <th>Tracker</th><th>Structure</th><th>Status</th>
            <th>Open</th><th>Done</th><th>Deliveries</th><th>Parcels</th>
            <th>Funding</th><th>Resources</th><th></th>
          </tr></thead>
          <tbody>
            ${summaries.map(r => `<tr>
              <td><b>${esc(r.tracker_name)}</b></td>
              <td>${esc(r.structure_name || "—")}</td>
              <td><span class="pill pill-${r.status==="completed"?"approved":r.status==="on_hold"?"pending":"diverted"}">${esc(r.status)}</span></td>
              <td>${r.tasks_open}</td><td>${r.tasks_done}</td>
              <td>${r.deliveries_count}</td><td>${r.parcels_total}</td>
              <td>${fmtR(r.funding_total)}</td><td>${r.resources_total}</td>
              <td><button class="btn btn-outline btn-sm" onclick="_openTracker(${r.tracker_id})">Open</button></td>
            </tr>`).join("") || `<tr><td colspan="10">No trackers yet</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>

    ${canEdit ? `
      <div class="dash-card">
        <h3>Create Tracker</h3>
        <form onsubmit="createTracker(event)">
          <div class="row2">
            <div><label>Name</label><input name="name" required placeholder="e.g. Christmas 2026 Drive"></div>
            <div><label>Status</label><select name="status">${opts(["planned","active","on_hold","completed"],"active")}</select></div>
            <div><label>Start date</label><input name="period_start" type="date" required value="${new Date().toISOString().slice(0,10)}"></div>
            <div><label>End date</label><input name="period_end" type="date"></div>
          </div>
          <label>Description</label>
          <input name="description" placeholder="Short purpose of this tracker">
          <button class="btn btn-primary" style="margin-top:14px;">Create tracker</button>
        </form>
      </div>` : ""}
  `;
}

window._setTrackerPeriod = function(p) { window._trackerPeriod = p; renderWorkspace(); };
window._setTrackerStructure = function(s) { window._trackerStructure = s; renderWorkspace(); };
window._openTracker = function(id) { window._openTrackerId = id; navigate("tracker-detail"); };

async function createTracker(e) {
  e.preventDefault();
  const f = values(e.target);
  ok(await db.from("trackers").insert({
    name: f.name,
    status: f.status,
    period_start: f.period_start,
    period_end: f.period_end || null,
    description: f.description || null,
    structure_id: me.structure_id || null
  }));
  renderWorkspace();
}
window.createTracker = createTracker;

async function renderTrackerDetail(ws) {
  const id = window._openTrackerId;
  if (!id) return navigate("trackers");

  const [tRes, tkRes, dlRes, fnRes, rsRes] = await Promise.all([
    db.from("trackers").select("*").eq("id", id).single(),
    db.from("tracker_tasks").select().eq("tracker_id", id).order("id", { ascending: false }),
    db.from("tracker_deliveries").select().eq("tracker_id", id).order("delivery_date", { ascending: false }),
    db.from("tracker_funding").select().eq("tracker_id", id).order("received_date", { ascending: false }),
    db.from("tracker_resources").select().eq("tracker_id", id).order("received_date", { ascending: false })
  ]);
  const t = tRes.data;
  const tasks = tkRes.data || [], deliveries = dlRes.data || [], funding = fnRes.data || [], resources = rsRes.data || [];

  let vols = [];
  if (t?.structure_id) {
    const vRes = await db.from("volunteers").select("id,name").eq("structure_id", t.structure_id);
    vols = vRes.data || [];
  }

  ws.innerHTML = `
    <div class="dash-card" style="margin-bottom:16px;">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <div><h3 style="margin:0">${esc(t.name)}</h3>
        <small style="color:var(--muted)">${esc(t.description || "")}</small></div>
        <button class="btn btn-outline btn-sm" onclick="navigate('trackers')">← Back</button>
      </div>
    </div>

    <div class="dash-card" style="margin-bottom:16px;">
      <h3>Add Task</h3>
      <form onsubmit="addTrackerTask(event)">
        <div class="row2">
          <div><label>Title</label><input name="title" required></div>
          <div><label>Assignee</label><select name="assignee_id"><option value="">Unassigned</option>${vols.map(v => `<option value="${v.id}">${esc(v.name)}</option>`).join("")}</select></div>
          <div><label>Priority</label><select name="priority">${opts(["low","normal","high","urgent"],"normal")}</select></div>
          <div><label>Status</label><select name="status">${opts(["todo","in_progress","blocked","done"],"todo")}</select></div>
          <div><label>Due date</label><input name="due_date" type="date"></div>
        </div>
        <label>Description</label><input name="description">
        <button class="btn btn-primary" style="margin-top:10px;">Save task</button>
      </form>
      <div class="data-table-wrap" style="margin-top:16px;">
        <table><thead><tr><th>Title</th><th>Assignee</th><th>Status</th><th>Priority</th><th>Due</th><th></th></tr></thead>
          <tbody>${tasks.map(x => `<tr>
            <td><b>${esc(x.title)}</b></td>
            <td>${esc((vols.find(v => v.id === x.assignee_id) || {}).name || "—")}</td>
            <td>${esc(x.status)}</td><td>${esc(x.priority)}</td><td>${esc(x.due_date||"—")}</td>
            <td><button class="btn btn-outline btn-sm" onclick="markTaskDone(${x.id})">Done</button></td>
          </tr>`).join("") || `<tr><td colspan="6">No tasks yet</td></tr>`}</tbody></table>
      </div>
    </div>

    <div class="dash-card" style="margin-bottom:16px;">
      <h3>Deliveries</h3>
      <form onsubmit="addTrackerDelivery(event)">
        <div class="row2">
          <div><label>Site</label><input name="site" required></div>
          <div><label>Date</label><input name="delivery_date" type="date" required value="${new Date().toISOString().slice(0,10)}"></div>
          <div><label>Parcels</label><input name="parcels" type="number" min="0" required></div>
          <div><label>Families</label><input name="families" type="number" min="0"></div>
          <div><label>Status</label><select name="status">${opts(["planned","in_transit","delivered","failed"],"planned")}</select></div>
        </div>
        <button class="btn btn-primary" style="margin-top:10px;">Save delivery</button>
      </form>
      <div class="data-table-wrap" style="margin-top:16px;">
        <table><thead><tr><th>Date</th><th>Site</th><th>Parcels</th><th>Families</th><th>Status</th></tr></thead>
          <tbody>${deliveries.map(x => `<tr><td>${esc(x.delivery_date)}</td><td>${esc(x.site)}</td><td>${x.parcels}</td><td>${x.families}</td><td>${esc(x.status)}</td></tr>`).join("") || `<tr><td colspan="5">No deliveries yet</td></tr>`}</tbody></table>
      </div>
    </div>

    <div class="dash-card" style="margin-bottom:16px;">
      <h3>Funding</h3>
      <form onsubmit="addTrackerFunding(event)">
        <div class="row2">
          <div><label>Source</label><input name="source_name" required></div>
          <div><label>Type</label><select name="source_type">${opts(["donor","sponsor","government","other"])}</select></div>
          <div><label>Amount (R)</label><input name="amount" type="number" min="0" required></div>
          <div><label>Date</label><input name="received_date" type="date" required value="${new Date().toISOString().slice(0,10)}"></div>
          <div><label>Status</label><select name="status">${opts(["pledged","confirmed","received","cancelled"],"received")}</select></div>
        </div>
        <button class="btn btn-primary" style="margin-top:10px;">Save funding</button>
      </form>
      <div class="data-table-wrap" style="margin-top:16px;">
        <table><thead><tr><th>Source</th><th>Type</th><th>Amount</th><th>Date</th><th>Status</th></tr></thead>
          <tbody>${funding.map(x => `<tr><td>${esc(x.source_name)}</td><td>${esc(x.source_type)}</td><td>${fmtR(x.amount)}</td><td>${esc(x.received_date)}</td><td>${esc(x.status)}</td></tr>`).join("") || `<tr><td colspan="5">No funding yet</td></tr>`}</tbody></table>
      </div>
    </div>

    <div class="dash-card">
      <h3>Resources</h3>
      <form onsubmit="addTrackerResource(event)">
        <div class="row2">
          <div><label>Item</label><input name="item" required></div>
          <div><label>Qty</label><input name="qty" type="number" min="0" required></div>
          <div><label>Unit</label><input name="unit" placeholder="kg / boxes"></div>
          <div><label>Source</label><input name="source_name"></div>
          <div><label>Date</label><input name="received_date" type="date" required value="${new Date().toISOString().slice(0,10)}"></div>
          <div><label>Status</label><select name="status">${opts(["planned","in_transit","received","distributed"],"received")}</select></div>
        </div>
        <button class="btn btn-primary" style="margin-top:10px;">Save resource</button>
      </form>
      <div class="data-table-wrap" style="margin-top:16px;">
        <table><thead><tr><th>Item</th><th>Qty</th><th>Unit</th><th>Source</th><th>Date</th><th>Status</th></tr></thead>
          <tbody>${resources.map(x => `<tr><td>${esc(x.item)}</td><td>${x.qty}</td><td>${esc(x.unit||"—")}</td><td>${esc(x.source_name||"—")}</td><td>${esc(x.received_date)}</td><td>${esc(x.status)}</td></tr>`).join("") || `<tr><td colspan="6">No resources yet</td></tr>`}</tbody></table>
      </div>
    </div>`;
}

async function addTrackerTask(e) {
  e.preventDefault();
  const f = values(e.target);
  ok(await db.from("tracker_tasks").insert({
    tracker_id: window._openTrackerId,
    title: f.title, description: f.description || null,
    assignee_id: f.assignee_id || null, priority: f.priority, status: f.status,
    due_date: f.due_date || null
  }));
  renderWorkspace();
}
window.addTrackerTask = addTrackerTask;

async function addTrackerDelivery(e) {
  e.preventDefault();
  const f = values(e.target);
  ok(await db.from("tracker_deliveries").insert({
    tracker_id: window._openTrackerId, site: f.site, delivery_date: f.delivery_date,
    parcels: Number(f.parcels || 0), families: Number(f.families || 0), status: f.status
  }));
  renderWorkspace();
}
window.addTrackerDelivery = addTrackerDelivery;

async function addTrackerFunding(e) {
  e.preventDefault();
  const f = values(e.target);
  ok(await db.from("tracker_funding").insert({
    tracker_id: window._openTrackerId, source_name: f.source_name, source_type: f.source_type,
    amount: Number(f.amount || 0), received_date: f.received_date, status: f.status
  }));
  renderWorkspace();
}
window.addTrackerFunding = addTrackerFunding;

async function addTrackerResource(e) {
  e.preventDefault();
  const f = values(e.target);
  ok(await db.from("tracker_resources").insert({
    tracker_id: window._openTrackerId, item: f.item, qty: Number(f.qty || 0),
    unit: f.unit || null, source_name: f.source_name || null,
    received_date: f.received_date, status: f.status
  }));
  renderWorkspace();
}
window.addTrackerResource = addTrackerResource;

async function markTaskDone(id) {
  ok(await db.from("tracker_tasks").update({ status: "done", completed_at: new Date().toISOString() }).eq("id", id));
  renderWorkspace();
}
window.markTaskDone = markTaskDone;

// ================= ROSTER & SCHEDULING (UNIFIED) =================
async function renderRosterPage(ws) {
  const isDrill = me.platform_admin || me.role === "admin";
  const canEdit = ["admin","scheduler","operations","logistics"].includes(me.role) || me.platform_admin;
  const tab = window._rosterTab || "calendar";

  // Filters state
  const fMuni = window._rosterMuni || "";
  const fPos = window._rosterPos || "";
  const fPlace = window._rosterPlace || "";
  const weekOffset = window._rosterWeek || 0;

  // Build volunteers query
  let volQ = db.from("volunteers").select("*, slots(*)").order("name");
  if (me.structure_id && !isDrill) volQ = volQ.eq("structure_id", me.structure_id);
  if (fMuni) volQ = volQ.eq("municipality", fMuni);
  if (fPos) volQ = volQ.eq("position", fPos);
  const volRes = await volQ;
  const volunteers = volRes.data || [];

  // Structures for admin drill-down
  let structures = [];
  if (isDrill) {
    const sRes = await db.from("structures").select("id,name,municipality").order("name");
    structures = sRes.data || [];
  }

  // All centres for place dropdown
  const cRes = await db.from("centres").select("name,municipality").order("name");
  const centres = cRes.data || [];
  const uniquePlaces = [...new Set([...centres.map(c => c.name), ...volunteers.flatMap(v => (v.slots || []).map(s => s.place))].filter(Boolean))];

  // Aggregate slot stats
  const allSlots = volunteers.flatMap(v => (v.slots || []).map(s => ({ ...s, volunteer_name: v.name, volunteer_position: v.position, volunteer_muni: v.municipality })));
  const filteredSlots = fPlace ? allSlots.filter(s => s.place === fPlace) : allSlots;
  const totalHours = filteredSlots.reduce((n, s) => n + Number(s.hours || 1), 0);
  const checkedIn = filteredSlots.filter(s => s.checked_in_at).length;

  ws.innerHTML = `
    <div class="tabs-bar">
      <button class="tab-btn ${tab==="volunteers"?"active":""}" onclick="_setRosterTab('volunteers')">Volunteers (${volunteers.length})</button>
      <button class="tab-btn ${tab==="calendar"?"active":""}" onclick="_setRosterTab('calendar')">Weekly Calendar</button>
      <button class="tab-btn ${tab==="operations"?"active":""}" onclick="_setRosterTab('operations')">Operations</button>
    </div>

    <div class="filter-bar">
      <div><label>Municipality</label><select onchange="_setRosterMuni(this.value)"><option value="">All</option>${muni(fMuni)}</select></div>
      <div><label>Position</label><select onchange="_setRosterPos(this.value)"><option value="">All</option>${opts(POS, fPos)}</select></div>
      <div><label>Place</label><select onchange="_setRosterPlace(this.value)"><option value="">All</option>${opts(uniquePlaces, fPlace)}</select></div>
      ${canEdit ? `<button class="btn btn-primary btn-sm" onclick="_openAddVolunteer()">+ Add Volunteer</button>` : ""}
    </div>

    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Active Volunteers</div><div class="kpi-value">${volunteers.filter(v => v.status !== "inactive").length}</div></div>
      <div class="kpi-card green"><div class="kpi-label">Total Shifts (filtered)</div><div class="kpi-value">${filteredSlots.length}</div></div>
      <div class="kpi-card"><div class="kpi-label">Scheduled Hours</div><div class="kpi-value">${totalHours}</div></div>
      <div class="kpi-card green"><div class="kpi-label">Checked In</div><div class="kpi-value">${checkedIn}</div></div>
    </div>

    <div id="rosterTabBody"></div>`;

  const body = $("rosterTabBody");

  if (tab === "volunteers") renderVolunteersTab(body, volunteers, canEdit, isDrill);
  else if (tab === "calendar") renderCalendarTab(body, volunteers, filteredSlots, canEdit, isDrill, weekOffset, uniquePlaces);
  else if (tab === "operations") renderOperationsTab(body, volunteers, filteredSlots, canEdit);
}

function renderVolunteersTab(body, volunteers, canEdit, isDrill) {
  body.innerHTML = `<div class="dash-card">
    <h3>Volunteer Directory ${!me.structure_id ? `<small>All structures (admin view)</small>` : ""}</h3>
    <div class="data-table-wrap">
      <table>
        <thead><tr><th>Name</th><th>Position</th><th>Municipality</th><th>Email</th><th>Phone</th><th>Status</th><th>Source</th><th>Shifts</th><th>Actions</th></tr></thead>
        <tbody>${volunteers.map(v => `<tr>
          <td><b>${esc(v.name)}</b></td>
          <td>${esc(v.position || "—")}</td>
          <td>${esc(v.municipality || "—")}</td>
          <td>${esc(v.email || "—")}</td>
          <td>${esc(v.phone || "—")}</td>
          <td><span class="pill ${v.status === "inactive" ? "pill-declined" : "pill-approved"}">${esc(v.status || "active")}</span></td>
          <td><small>${esc(v.source || "self_signup")}</small></td>
          <td>${(v.slots || []).length}</td>
          <td>
            ${canEdit ? `<button class="btn btn-outline btn-sm" onclick="_openEditVolunteer('${v.id}')">Edit</button>
            <button class="btn btn-forest btn-sm" onclick="_sendSchedule('${v.id}')">Email schedule</button>` : "—"}
          </td>
        </tr>`).join("") || `<tr><td colspan="9">No volunteers yet</td></tr>`}</tbody>
      </table>
    </div>
  </div>`;
}

function renderCalendarTab(body, volunteers, slots, canEdit, isDrill, weekOffset, uniquePlaces) {
  const base = new Date();
  base.setDate(base.getDate() - (base.getDay() + 6) % 7 + weekOffset * 7);
  const weekDays = DAYS.map((_, i) => { const d = new Date(base); d.setDate(base.getDate() + i); return d; });

  const cellHtml = (dayIdx, hour) => {
    const cellSlots = slots.filter(s => s.day === dayIdx && s.hour === hour);
    const cls = cellSlots.length ? (cellSlots.some(s => s.checked_in_at) ? "sched-cell checked-in" : "sched-cell assigned") : "sched-cell";
    return `<td class="${cls}" onclick="_openAssignSlot(${dayIdx}, ${hour})">
      ${cellSlots.map(s => `<span class="sched-chip" onclick="event.stopPropagation(); _openEditSlot(${s.id})">
        <b>${esc(s.volunteer_name)}</b>
        <small>${esc(s.task || "General")} · ${esc(s.place || "TBA")}</small>
      </span>`).join("")}
    </td>`;
  };

  body.innerHTML = `
    <div class="week-nav">
      <button class="btn btn-outline btn-sm" onclick="_shiftWeek(-1)">← Prev</button>
      <b>${weekDays[0].toLocaleDateString("en-ZA", { day:"numeric", month:"short" })} – ${weekDays[6].toLocaleDateString("en-ZA", { day:"numeric", month:"short", year:"numeric" })}</b>
      <button class="btn btn-outline btn-sm" onclick="_shiftWeek(1)">Next →</button>
      <button class="btn btn-outline btn-sm" onclick="_shiftWeek(0)">This week</button>
    </div>
    <div class="dash-card" style="overflow-x:auto">
      <table class="sched-grid">
        <tr>
          <th class="hour-col">Time</th>
          ${weekDays.map((d, i) => `<th>${DAYS[i]} ${d.getDate()}/${d.getMonth()+1}</th>`).join("")}
        </tr>
        ${HOURS.map(h => `<tr>
          <th class="hour-col">${hh(h)}</th>
          ${DAYS.map((_, di) => cellHtml(di, h)).join("")}
        </tr>`).join("")}
      </table>
    </div>`;
}

function renderOperationsTab(body, volunteers, slots, canEdit) {
  body.innerHTML = `
    <div class="dash-card" style="margin-bottom:16px;">
      <h3>Operations Run Sheet <small>Today · ${new Date().toLocaleDateString("en-ZA", { dateStyle:"medium" })}</small></h3>
      <div class="data-table-wrap">
        <table>
          <thead><tr><th>Day</th><th>Hour</th><th>Volunteer</th><th>Task</th><th>Place</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>${slots.map(s => `<tr>
            <td>${DAYS[s.day] || s.day}</td>
            <td>${hh(s.hour)}</td>
            <td><b>${esc(s.volunteer_name)}</b><br><small>${esc(s.volunteer_position || "")}</small></td>
            <td>${esc(s.task || "General")}</td>
            <td>${esc(s.place || "TBA")}</td>
            <td>${s.checked_in_at ? `<span class="pill pill-approved">Checked in</span>` : `<span class="pill pill-pending">Pending</span>`}</td>
            <td>
              ${canEdit ? `<button class="btn btn-outline btn-sm" onclick="_openEditSlot(${s.id})">Edit / Transfer</button>
              <button class="btn btn-danger btn-sm" onclick="_deleteSlot(${s.id})">Remove</button>` : "—"}
            </td>
          </tr>`).join("") || `<tr><td colspan="7">No shifts</td></tr>`}</tbody>
        </table>
      </div>
    </div>
    ${canEdit ? `<div class="dash-card">
      <h3>Bulk Actions</h3>
      <div class="action-row">
        <button class="btn btn-forest" onclick="_sendAllSchedules()">Email all volunteers this week's schedule</button>
      </div>
    </div>` : ""}`;
}

window._setRosterTab = function(t) { window._rosterTab = t; renderWorkspace(); };
window._setRosterMuni = function(m) { window._rosterMuni = m; renderWorkspace(); };
window._setRosterPos = function(p) { window._rosterPos = p; renderWorkspace(); };
window._setRosterPlace = function(p) { window._rosterPlace = p; renderWorkspace(); };
window._shiftWeek = function(delta) {
  if (delta === 0) window._rosterWeek = 0;
  else window._rosterWeek = (window._rosterWeek || 0) + delta;
  renderWorkspace();
};

// ================= MODALS =================
function closeModal() { $("modalRoot").innerHTML = ""; }
window.closeModal = closeModal;

function openModal(html) {
  $("modalRoot").innerHTML = `<div class="modal-overlay" onclick="if(event.target===this)closeModal()">
    <div class="modal">${html}</div>
  </div>`;
}

async function getVolunteersForAssign() {
  let q = db.from("volunteers").select("id,name,position,municipality").order("name");
  if (me.structure_id) q = q.eq("structure_id", me.structure_id);
  const r = await q;
  return r.data || [];
}

window._openAssignSlot = async function(day, hour) {
  if (!["admin","scheduler","operations","logistics"].includes(me.role) && !me.platform_admin) return;
  const vols = await getVolunteersForAssign();
  const cRes = await db.from("centres").select("name").order("name");
  const places = [...new Set(cRes.data?.map(c => c.name) || [])];

  openModal(`
    <span class="modal-close" onclick="closeModal()">×</span>
    <h3>Assign Shift · ${DAYS[day]} ${hh(hour)}</h3>
    <form onsubmit="_submitAssign(event, ${day}, ${hour})">
      <label>Volunteer</label>
      <select name="volunteer_id" required>
        <option value="">Select volunteer</option>
        ${vols.map(v => `<option value="${v.id}">${esc(v.name)} · ${esc(v.position||"")} · ${esc(v.municipality||"")}</option>`).join("")}
      </select>
      <label>Task</label>
      <input name="task" placeholder="General" value="General" required>
      <label>Place</label>
      <input name="place" list="placesModal" placeholder="To be assigned" value="">
      <datalist id="placesModal">${places.map(p => `<option value="${esc(p)}">`).join("")}</datalist>
      <div style="display:flex;gap:10px;margin-top:16px;">
        <button class="btn btn-primary">Assign</button>
        <button type="button" class="btn btn-outline" onclick="closeModal()">Cancel</button>
      </div>
    </form>`);
};

window._submitAssign = async function(e, day, hour) {
  e.preventDefault();
  const f = values(e.target);
  ok(await db.from("slots").insert({
    volunteer_id: f.volunteer_id,
    day, hour: Number(hour),
    task: f.task || "General",
    place: f.place || "To be assigned",
    structure_id: me.structure_id
  }));
  closeModal();
  renderWorkspace();
};

window._openEditSlot = async function(slotId) {
  const sRes = await db.from("slots").select("*").eq("id", slotId).single();
  const s = sRes.data;
  if (!s) return;
  const vols = await getVolunteersForAssign();

  openModal(`
    <span class="modal-close" onclick="closeModal()">×</span>
    <h3>Edit / Transfer Shift</h3>
    <form onsubmit="_submitEditSlot(event, ${slotId})">
      <label>Volunteer</label>
      <select name="volunteer_id">
        ${vols.map(v => `<option value="${v.id}" ${v.id === s.volunteer_id ? "selected" : ""}>${esc(v.name)}</option>`).join("")}
      </select>
      <div class="row2">
        <div><label>Day</label><select name="day">${DAYS.map((d,i) => `<option value="${i}" ${s.day === i ? "selected" : ""}>${d}</option>`).join("")}</select></div>
        <div><label>Hour</label><select name="hour">${HOURS.map(h => `<option value="${h}" ${s.hour === h ? "selected" : ""}>${hh(h)}</option>`).join("")}</select></div>
      </div>
      <label>Task</label>
      <input name="task" value="${esc(s.task || "General")}" required>
      <label>Place</label>
      <input name="place" value="${esc(s.place || "")}">
      <label>Notes</label>
      <input name="notes" value="${esc(s.notes || "")}">
      <div style="display:flex;gap:10px;margin-top:16px;">
        <button class="btn btn-primary">Save changes</button>
        <button type="button" class="btn btn-danger" onclick="_deleteSlot(${slotId})">Delete</button>
        <button type="button" class="btn btn-outline" onclick="closeModal()">Cancel</button>
      </div>
    </form>`);
};

window._submitEditSlot = async function(e, slotId) {
  e.preventDefault();
  const f = values(e.target);
  ok(await db.rpc("admin_update_slot", {
    p_slot_id: slotId,
    p_volunteer_id: f.volunteer_id || null,
    p_day: Number(f.day),
    p_hour: Number(f.hour),
    p_task: f.task || null,
    p_place: f.place || null,
    p_notes: f.notes || null
  }));
  closeModal();
  renderWorkspace();
};

window._deleteSlot = async function(slotId) {
  if (!confirm("Delete this shift?")) return;
  ok(await db.from("slots").delete().eq("id", slotId));
  closeModal();
  renderWorkspace();
};

window._openAddVolunteer = function() {
  openModal(`
    <span class="modal-close" onclick="closeModal()">×</span>
    <h3>Add Volunteer</h3>
    <form onsubmit="_submitAddVolunteer(event)">
      <div class="row2">
        <div><label>Full name</label><input name="name" required></div>
        <div><label>Email</label><input name="email" type="email" required></div>
        <div><label>Phone</label><input name="phone"></div>
        <div><label>SA ID / Passport</label><input name="id_number" pattern="[A-Za-z0-9]{6,13}"></div>
        <div><label>Position</label><select name="position">${opts(POS)}</select></div>
        <div><label>Municipality</label><select name="municipality">${muni(me.structure_id ? "" : "City of Tshwane")}</select></div>
      </div>
      <label>Address</label><input name="address">
      <label>Availability (select slots)</label>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">
        ${DAYS.map((d, i) => HOURS.map(h => `<label style="display:inline-flex;align-items:center;gap:3px;margin:0;background:var(--cream);padding:4px 7px;border-radius:6px;font-size:.75rem;font-weight:400;"><input type="checkbox" class="newslot" value="${i}-${h}" style="width:auto"> ${d} ${hh(h)}</label>`).join("")).join("")}
      </div>
      <div style="display:flex;gap:10px;margin-top:16px;">
        <button class="btn btn-primary">Create volunteer</button>
        <button type="button" class="btn btn-outline" onclick="closeModal()">Cancel</button>
      </div>
    </form>`);
};

window._submitAddVolunteer = async function(e) {
  e.preventDefault();
  const f = values(e.target);
  const picked = [...document.querySelectorAll(".newslot:checked")].map(x => {
    const [day, hour] = x.value.split("-");
    return { day: Number(day), hour: Number(hour), task: "General", place: "To be assigned" };
  });

  try {
    ok(await db.rpc("admin_create_volunteer", {
      p_name: f.name, p_email: f.email, p_phone: f.phone || null,
      p_id_number: f.id_number || null, p_position: f.position || "Packing",
      p_municipality: f.municipality || null, p_address: f.address || null,
      p_slots: picked
    }));
    closeModal();
    renderWorkspace();
  } catch (err) { alert("Create volunteer failed: " + err.message); }
};

window._openEditVolunteer = async function(id) {
  const r = await db.from("volunteers").select("*").eq("id", id).single();
  const v = r.data;
  if (!v) return;
  openModal(`
    <span class="modal-close" onclick="closeModal()">×</span>
    <h3>Edit Volunteer</h3>
    <form onsubmit="_submitEditVolunteer(event, '${id}')">
      <div class="row2">
        <div><label>Name</label><input name="name" value="${esc(v.name || "")}" required></div>
        <div><label>Phone</label><input name="phone" value="${esc(v.phone || "")}"></div>
        <div><label>Position</label><select name="position">${opts(POS, v.position)}</select></div>
        <div><label>Status</label><select name="status">${opts(["active","inactive"], v.status || "active")}</select></div>
        <div><label>Municipality</label><select name="municipality">${muni(v.municipality)}</select></div>
        <div><label>Email</label><input name="email" value="${esc(v.email || "")}"></div>
      </div>
      <label>Address</label><input name="address" value="${esc(v.address || "")}">
      <div style="display:flex;gap:10px;margin-top:16px;">
        <button class="btn btn-primary">Save</button>
        <button type="button" class="btn btn-outline" onclick="closeModal()">Cancel</button>
      </div>
    </form>`);
};

window._submitEditVolunteer = async function(e, id) {
  e.preventDefault();
  const f = values(e.target);
  ok(await db.from("volunteers").update({
    name: f.name, phone: f.phone || null, position: f.position,
    status: f.status, municipality: f.municipality, email: f.email || null, address: f.address || null
  }).eq("id", id));
  closeModal();
  renderWorkspace();
};

window._sendSchedule = async function(id) {
  try {
    const r = await fetch("/api/roster", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id })
    });
    const out = await r.json().catch(() => ({}));
    if (r.ok) alert("Schedule emailed.");
    else alert("Email failed: " + (out.error || r.status));
  } catch (err) { alert("Email error: " + err.message); }
};

window._sendAllSchedules = async function() {
  if (!me.structure_id) return alert("No structure assigned.");
  try {
    const r = await fetch("/api/roster", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ all: true, structure_id: me.structure_id })
    });
    const out = await r.json().catch(() => ({}));
    if (r.ok) alert("Schedules emailed to " + (out.sent || 0) + " volunteers.");
    else alert("Email failed: " + (out.error || r.status));
  } catch (err) { alert("Email error: " + err.message); }
};

// ================= APPROVALS =================
async function renderApprovals(ws) {
  const list = ok(await db.from("structures").select().order("created_at", { ascending: false }));
  const rows = list.map(x => {
    const pillClass = x.status === "approved" ? "pill-approved" : x.status === "pending" ? "pill-pending" : x.status === "declined" ? "pill-declined" : "pill-diverted";
    return `
      <tr>
        <td><b>${esc(x.name)}</b><br><small>${esc(x.type)} · Reg: ${esc(x.reg_no)}</small></td>
        <td>${esc(x.address)}<br><small>${esc(x.phone)}</small></td>
        <td><b>${esc(x.municipality || "—")}</b><br><small>Wards: ${esc(x.wards || "—")}</small></td>
        <td>${fmtDT(x.created_at)}</td>
        <td><span class="pill ${pillClass}">${esc(x.status)}</span></td>
        <td>
          <div class="action-row">
            <button class="btn btn-primary btn-sm" onclick="approveStructure('${x.id}')">Approve</button>
            <button class="btn btn-danger btn-sm" onclick="rejectStructure('${x.id}')">Reject</button>
          </div>
          <details class="divert-box">
            <summary>Divert to new municipality / ward</summary>
            <div class="divert-fields">
              <select id="div-m-${x.id}">${muni(x.municipality || "")}</select>
              <input id="div-w-${x.id}" placeholder="New wards (e.g. Ward 5, Ward 9)" value="${esc(x.wards || "")}">
              <button class="btn btn-forest btn-sm" onclick="divertStructure('${x.id}')">Send diversion proposal</button>
            </div>
          </details>
        </td>
      </tr>`;
  }).join("");

  ws.innerHTML = `<div class="dash-card">
    <h3>New Registrations & Municipal Placement</h3>
    <p style="font-size:.88rem;color:var(--muted);margin-bottom:14px;">
      Approve directly, reject with reason, or divert the applicant to a different municipality/ward. Diverted applicants receive an email and must accept or decline inside their portal.
    </p>
    <div class="data-table-wrap">
      <table>
        <thead><tr><th>Organisation</th><th>Address</th><th>Municipality / Wards</th><th>Registered</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>${rows || `<tr><td colspan="6">No registrations yet</td></tr>`}</tbody>
      </table>
    </div>
  </div>`;
}

async function approveStructure(id) {
  ok(await db.rpc("decide_structure", { s: id, decision: "approved" }));
  await fetch("/api/structure-decision", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ structure_id: id, decision: "approved" })
  });
  renderWorkspace();
}
async function rejectStructure(id) {
  const reason = prompt("Reason for rejection:", "Area already served or incomplete registration details");
  if (reason === null) return;
  ok(await db.rpc("admin_reject_structure", { s: id, reason }));
  await fetch("/api/structure-decision", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ structure_id: id, decision: "rejected", reason })
  });
  renderWorkspace();
}
async function divertStructure(id) {
  const newMuni = $("div-m-" + id)?.value;
  const newWards = $("div-w-" + id)?.value?.trim();
  if (!newMuni) return alert("Select a municipality.");
  ok(await db.rpc("admin_divert_structure", { s: id, new_muni: newMuni, new_wards: newWards }));
  await fetch("/api/structure-decision", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ structure_id: id, decision: "diverted", new_municipality: newMuni, new_wards: newWards })
  });
  renderWorkspace();
}
window.approveStructure = approveStructure; window.rejectStructure = rejectStructure; window.divertStructure = divertStructure;

// ================= STAKEHOLDERS, NETWORK, ORG DASH =================
async function renderStakeholders(ws) {
  const [Sp, D, S] = await Promise.all([
    db.from("sponsors").select().order("date", { ascending: false }),
    db.from("donations").select().order("date", { ascending: false }),
    db.from("structures").select()
  ]);
  const sponsors = Sp.data || [], donations = D.data || [], structures = S.data || [];
  const sName = id => structures.find(x => x.id === id)?.name || "—";

  ws.innerHTML = `
    <div class="dash-grid">
      <div class="dash-card span-12">
        <h3>Sponsors <small>All organisations & sponsorships</small></h3>
        <div class="data-table-wrap">
          <table>
            <thead><tr><th>Sponsor</th><th>Type</th><th>Organisation</th><th>Amount</th><th>Date</th><th>Notes</th></tr></thead>
            <tbody>${sponsors.map(x => `<tr>
              <td><b>${esc(x.name)}</b></td><td>${esc(x.type || "—")}</td><td>${esc(sName(x.structure_id))}</td>
              <td><b>${fmtR(x.amount)}</b></td><td>${esc(x.date || "—")}</td><td>${esc(x.notes || "—")}</td>
            </tr>`).join("") || `<tr><td colspan="6">No sponsors recorded yet</td></tr>`}</tbody>
          </table>
        </div>
      </div>
      <div class="dash-card span-12">
        <h3>Donors & Pledges</h3>
        <div class="data-table-wrap">
          <table>
            <thead><tr><th>Donor</th><th>Organisation</th><th>Amount</th><th>Date</th><th>Reference</th><th>Status</th></tr></thead>
            <tbody>${donations.map(x => `<tr>
              <td><b>${esc(x.donor)}</b></td><td>${esc(sName(x.structure_id))}</td><td><b>${fmtR(x.amount)}</b></td>
              <td>${esc(x.date || "—")}</td><td>${esc(x.reference || "—")}</td><td>${esc(x.status || "Pending")}</td>
            </tr>`).join("") || `<tr><td colspan="6">No donors recorded yet</td></tr>`}</tbody>
          </table>
        </div>
      </div>
    </div>`;
}

async function renderNetwork(ws) {
  const [S, V, D, Pay, Sp, Res] = await Promise.all([
    db.from("structures").select().order("name"),
    db.from("volunteers").select(),
    db.from("donations").select(),
    db.from("payments").select(),
    db.from("sponsors").select(),
    db.from("resources").select()
  ]);
  const structures = S.data || [], volunteers = V.data || [], donations = D.data || [], payments = Pay.data || [], sponsors = Sp.data || [], resources = Res.data || [];

  ws.innerHTML = `<div class="dash-card">
    <h3>All Organisations, Volunteers & Financial Status <small>Read-only network view</small></h3>
    <div class="data-table-wrap">
      <table>
        <thead><tr><th>Organisation</th><th>Municipality / Wards</th><th>Status</th><th>Volunteers</th><th>Donors</th><th>Sponsors</th><th>Resources</th><th>Funding</th><th>Spent</th><th>Balance</th></tr></thead>
        <tbody>
          ${structures.map(s => {
            const vols = volunteers.filter(v => v.structure_id === s.id);
            const dons = [...new Set(donations.filter(d => d.structure_id === s.id).map(d => d.donor))];
            const sps = sponsors.filter(sp => sp.structure_id === s.id);
            const res = resources.filter(r => r.structure_id === s.id);
            const fund = donations.filter(d => d.structure_id === s.id).reduce((n,r) => n + Number(r.amount||0), 0) + sps.reduce((n,r) => n + Number(r.amount||0), 0);
            const spent = payments.filter(p => p.structure_id === s.id).reduce((n,r) => n + Number(r.amount||0), 0);
            return `<tr>
              <td><b>${esc(s.name)}</b><br><small>${esc(s.type)}</small></td>
              <td>${esc(s.municipality || "—")}<br><small>${esc(s.wards || "—")}</small></td>
              <td><span class="pill pill-${s.status === "approved" ? "approved" : s.status === "declined" ? "declined" : "pending"}">${esc(s.status)}</span></td>
              <td>${vols.length ? vols.map(v => esc(v.name)).join(", ") : "—"}</td>
              <td>${dons.length ? esc(dons.join(", ")) : "—"}</td>
              <td>${sps.length ? esc(sps.map(x => x.name).join(", ")) : "—"}</td>
              <td>${res.length ? res.map(r => `${esc(r.item)} (${r.qty})`).join(", ") : "—"}</td>
              <td>${fmtR(fund)}</td><td>${fmtR(spent)}</td><td><b>${fmtR(fund - spent)}</b></td>
            </tr>`;
          }).join("") || `<tr><td colspan="10">No organisations yet</td></tr>`}
        </tbody>
      </table>
    </div>
  </div>`;
}

async function renderOrgDashboard(ws) {
  const [D, Pay, Sp, Res, V, Sl] = await Promise.all([
    db.from("donations").select(), db.from("payments").select(), db.from("sponsors").select(),
    db.from("resources").select(), db.from("volunteers").select(), db.from("slots").select()
  ]);
  const donations = D.data || [], payments = Pay.data || [], sponsors = Sp.data || [], resources = Res.data || [], volunteers = V.data || [], slots = Sl.data || [];
  const fund = donations.reduce((n,r) => n + Number(r.amount||0), 0) + sponsors.reduce((n,r) => n + Number(r.amount||0), 0);
  const spent = payments.reduce((n,r) => n + Number(r.amount||0), 0);

  ws.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Funding Received</div><div class="kpi-value">${fmtR(fund)}</div></div>
      <div class="kpi-card red"><div class="kpi-label">Spent</div><div class="kpi-value">${fmtR(spent)}</div></div>
      <div class="kpi-card green"><div class="kpi-label">Balance</div><div class="kpi-value">${fmtR(fund - spent)}</div></div>
      <div class="kpi-card"><div class="kpi-label">Volunteers</div><div class="kpi-value">${volunteers.length}</div><div class="kpi-sub">${slots.length} slots</div></div>
      <div class="kpi-card green"><div class="kpi-label">Resources Logged</div><div class="kpi-value">${resources.length}</div></div>
    </div>
    <div class="dash-card">
      <h3>Quick Actions</h3>
      <div class="action-row">
        <button class="btn btn-primary" onclick="navigate('funds')">+ Record Donation</button>
        <button class="btn btn-forest" onclick="navigate('sponsors')">+ Record Sponsor</button>
        <button class="btn btn-outline" onclick="navigate('payments')">+ Log Expense</button>
        <button class="btn btn-outline" onclick="navigate('resources')">+ Add Resource</button>
      </div>
    </div>`;
}

// ================= RECORD TABS =================
async function renderRecordTab(ws, tableName, cols, label) {
  const rows = ok(await db.from(tableName).select().order("id", { ascending: false }));
  const typeMap = { amount: "number", qty: "number", parcels: "number", families: "number", homeless_households: "number", homeless_people: "number", petrol: "number", hire: "number", date: "date", received: "date" };
  const fieldsHtml = cols.map(c => {
    if (c === "type") return `<label>Type</label><select name="type">${opts(["Corporate","Individual","Foundation","Church","Government","Private","Hired","NPO"])}</select>`;
    if (c === "municipality") return `<label>Municipality</label><select name="municipality">${muni(vol?.municipality || "City of Tshwane")}</select>`;
    return `<label>${c.replace(/_/g," ")}</label><input name="${c}" type="${typeMap[c] || "text"}" required>`;
  }).join("");

  ws.innerHTML = `
    <div class="dash-card" style="margin-bottom:18px;">
      <h3>Add ${label}</h3>
      <form onsubmit="addRecord(event,'${tableName}')">
        <div class="row2">${fieldsHtml}</div>
        <button class="btn btn-primary" style="margin-top:14px;">Save ${label}</button>
      </form>
    </div>
    <div class="dash-card">
      <h3>${label} Records</h3>
      <div class="data-table-wrap">
        <table>
          <thead><tr>${cols.map(c => `<th>${c.replace(/_/g," ")}</th>`).join("")}</tr></thead>
          <tbody>${rows.map(r => `<tr>${cols.map(c => `<td>${esc(r[c] ?? "—")}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="${cols.length}">No records yet</td></tr>`}</tbody>
        </table>
      </div>
    </div>`;
}

async function addRecord(e, tableName) { e.preventDefault(); ok(await db.from(tableName).insert(values(e.target))); renderWorkspace(); }
window.addRecord = addRecord;

async function renderPayments(ws) {
  const rows = ok(await db.from("payments").select().order("id", { ascending: false }));
  ws.innerHTML = `
    <div class="dash-card" style="margin-bottom:18px;">
      <h3>Prepare Payment</h3>
      <form onsubmit="addRecord(event,'payments')">
        <div class="row2">
          <div><label>Payee</label><input name="payee" required></div>
          <div><label>Amount (R)</label><input name="amount" type="number" min="1" required></div>
          <div><label>Reason</label><input name="reason" required></div>
          <div><label>Date</label><input name="date" type="date" required></div>
        </div>
        <button class="btn btn-primary" style="margin-top:14px;">Submit Payment</button>
      </form>
    </div>
    <div class="dash-card">
      <h3>Payments & Approvals</h3>
      <div class="data-table-wrap">
        <table>
          <thead><tr><th>Payee</th><th>Amount</th><th>Reason</th><th>Date</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>${rows.map(r => `<tr>
            <td>${esc(r.payee)}</td><td><b>${fmtR(r.amount)}</b></td><td>${esc(r.reason || "—")}</td>
            <td>${esc(r.date || "—")}</td><td>${esc(r.status || "Pending")}</td>
            <td>${r.status === "Pending" && (me.role === "accountant" || me.role === "admin" || me.platform_admin)
              ? `<button class="btn btn-forest btn-sm" onclick="decidePayment(${r.id},'Approved')">Approve</button>
                 <button class="btn btn-danger btn-sm" onclick="decidePayment(${r.id},'Rejected')">Reject</button>` : "—"}</td>
          </tr>`).join("") || `<tr><td colspan="6">No payments yet</td></tr>`}</tbody>
        </table>
      </div>
    </div>`;
}
async function decidePayment(id, status) { ok(await db.from("payments").update({ status, approved_by: user.id }).eq("id", id)); renderWorkspace(); }
window.decidePayment = decidePayment;

// ================= USERS & INVITATIONS =================
async function renderUsers(ws) {
  const isPlatform = !!me.platform_admin;
  const [pRes, iRes] = await Promise.all([
    db.rpc("list_visible_profiles"),
    db.rpc("list_invitations")
  ]);
  const profiles = pRes.data || [];
  const invitations = iRes.data || [];

  const inviteRoleOptions = isPlatform ? ROLES_ALL : ROLES_FOR_ADMIN;

  ws.innerHTML = `
    <div class="dash-card" style="margin-bottom:18px;">
      <h3>Invite a User</h3>
      <p style="font-size:.86rem;color:var(--muted);margin-bottom:10px;">
        ${isPlatform ? "Platform Admin can invite any role including Admin and Platform Admin." : "Organisation Admin can invite operational roles only (not Admin or Platform Admin)."}
      </p>
      <form onsubmit="sendInvite(event)">
        <div class="row2">
          <div><label>Email</label><input name="email" type="email" required></div>
          <div><label>Full name</label><input name="full_name" required></div>
          <div><label>Role</label><select name="role">${opts(inviteRoleOptions, "volunteer")}</select></div>
        </div>
        <button class="btn btn-primary" style="margin-top:14px;">Send Invitation</button>
      </form>
    </div>

    <div class="dash-card" style="margin-bottom:18px;">
      <h3>Pending & Sent Invitations</h3>
      <div class="data-table-wrap">
        <table>
          <thead><tr><th>Email</th><th>Name</th><th>Role</th><th>Status</th><th>Sent</th><th></th></tr></thead>
          <tbody>${invitations.map(x => `<tr>
            <td>${esc(x.email)}</td><td>${esc(x.full_name || "—")}</td><td>${esc(x.role.replace("_"," "))}</td>
            <td>${esc(x.status)}</td><td>${fmtDT(x.created_at)}</td>
            <td>${["pending","sent"].includes(x.status)
              ? `<button class="btn btn-danger btn-sm" onclick="deleteInvitation(${x.id})">Delete</button>`
              : "—"}</td>
          </tr>`).join("") || `<tr><td colspan="6">No invitations yet</td></tr>`}</tbody>
        </table>
      </div>
    </div>

    <div class="dash-card">
      <h3>Users & Roles <small>${isPlatform ? "all profiles" : "your organisation only — platform admins hidden"}</small></h3>
      <div class="data-table-wrap">
        <table>
          <thead><tr><th>Email</th><th>Role</th><th>Approved</th><th>Structure</th></tr></thead>
          <tbody>${profiles.map(x => `<tr>
            <td>${esc(x.email)}</td>
            <td>${isPlatform
              ? `<select onchange="updateUserRole('${x.id}', this.value, ${x.approved})">${opts(ROLES_ALL, x.role)}</select>`
              : `<select onchange="updateUserRole('${x.id}', this.value, ${x.approved})">${opts(ROLES_FOR_ADMIN, x.role)}</select>`}</td>
            <td><input type="checkbox" ${x.approved ? "checked" : ""} onchange="updateUserRole('${x.id}', '${x.role}', this.checked)" style="width:auto"></td>
            <td>${x.structure_id ? "Assigned" : "—"}</td>
          </tr>`).join("") || `<tr><td colspan="4">No users visible</td></tr>`}</tbody>
        </table>
      </div>
    </div>`;
}

async function sendInvite(e) {
  e.preventDefault();
  const f = values(e.target);
  const isPlatform = !!me.platform_admin;
  const role = f.role;

  if (!isPlatform && ["admin","platform_admin"].includes(role)) {
    return alert("Only Platform Admin can invite Admin or Platform Admin.");
  }

  try {
    if (isPlatform) {
      ok(await db.rpc("invite_user_platform", {
        p_email: f.email, p_name: f.full_name, p_role: role,
        p_structure: me.structure_id || null
      }));
    } else {
      ok(await db.rpc("invite_user_structure", {
        p_email: f.email, p_name: f.full_name, p_role: role
      }));
    }

    const r = await fetch("/api/send-invite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: f.email, full_name: f.full_name, role, structure_name: "" })
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) alert("Invite saved to DB, but email failed: " + (out.error || r.status));
    else alert("Invitation saved and email sent to " + f.email);
    renderWorkspace();
  } catch (err) {
    alert("Invite error: " + err.message);
  }
}
window.sendInvite = sendInvite;

async function deleteInvitation(id) {
  if (!confirm("Delete this pending invitation?")) return;
  try {
    ok(await db.rpc("delete_invitation", { inv_id: id }));
    renderWorkspace();
  } catch (err) { alert("Delete failed: " + err.message); }
}
window.deleteInvitation = deleteInvitation;

async function updateUserRole(id, role, approved) {
  try {
    ok(await db.rpc("update_user_role", { uid: id, new_role: role, new_approved: !!approved }));
    renderWorkspace();
  } catch (err) {
    alert(err.message);
  }
}
window.updateUserRole = updateUserRole;

// ================= OTHER VIEWS =================
const NEEDS = ["Households","Families","Individuals","Child-headed households","Elderly-headed households","Age 0 to 5","Primary school","Secondary school","School leavers","Adults","60 and over","Homeless","Living with disability","Unemployed adults","No income or grant","Family parcels","Street packs","Baby food packs","Special diets","Children's clothing","Adult clothing","Shoes","Blankets","School uniforms","School shoes","Stationery packs","School meals","No water","No cooking facilities","No electricity","Need shelter","Hygiene packs","Health or social work referrals"];

async function renderNeeds(ws) {
  const past = ok(await db.from("needs").select().order("updated_at", { ascending: false }));
  const last = past[0] || { data: {} };
  ws.innerHTML = `<div class="dash-card" style="margin-bottom:18px;">
    <h3>Save Needs Analysis</h3>
    <form onsubmit="saveNeeds(event)">
      <div class="row2">
        <div><label>Municipality</label><select name="municipality">${muni(last.municipality || vol?.municipality || "City of Tshwane")}</select></div>
        <div><label>Ward / Area</label><input name="ward" required value="${esc(last.ward || "")}"></div>
      </div>
      <div class="row2" style="margin-top:10px;">
        ${NEEDS.map(n => `<div><label>${n}</label><input name="${n}" type="number" min="0" value="${esc(last.data[n] ?? "")}"></div>`).join("")}
      </div>
      <button class="btn btn-primary" style="margin-top:14px;">Save Needs</button>
    </form>
  </div>
  <div class="dash-card">
    <h3>History</h3>
    <div class="data-table-wrap">
      <table>
        <thead><tr><th>Updated</th><th>Municipality</th><th>Ward</th><th>Households</th></tr></thead>
        <tbody>${past.map(x => `<tr><td>${fmtDT(x.updated_at)}</td><td>${esc(x.municipality)}</td><td>${esc(x.ward)}</td><td>${esc(x.data.Households || "—")}</td></tr>`).join("") || `<tr><td colspan="4">No entries yet</td></tr>`}</tbody>
      </table>
    </div>
  </div>`;
}
async function saveNeeds(e) { e.preventDefault(); const { municipality, ward, ...data } = values(e.target); ok(await db.from("needs").insert({ municipality, ward, data })); renderWorkspace(); }
window.saveNeeds = saveNeeds;

async function renderHouseholds(ws) {
  const list = ok(await db.from("households").select().order("id", { ascending: false }));
  ws.innerHTML = `<div class="dash-card" style="margin-bottom:18px;">
    <h3>Record Household</h3>
    <form onsubmit="addRecord(event,'households')">
      <div class="row2">
        <div><label>Municipality</label><select name="municipality">${muni(vol?.municipality || "City of Tshwane")}</select></div>
        <div><label>Street address</label><input name="address" required></div>
        <div><label>Adult contact (18+)</label><input name="adult_name"></div>
        <div><label>Phone</label><input name="phone"></div>
      </div>
      <button class="btn btn-primary" style="margin-top:14px;">Save Household</button>
    </form>
  </div>
  <div class="dash-card">
    <h3>Households</h3>
    <div class="data-table-wrap">
      <table>
        <thead><tr><th>Address</th><th>Contact</th><th>Child-headed</th><th>Consent</th><th>Follow-up</th></tr></thead>
        <tbody>${list.map(x => `<tr><td>${esc(x.address)}</td><td>${esc(x.adult_name || "—")}<br><small>${esc(x.phone || "")}</small></td><td>${x.child_headed ? "Yes" : "No"}</td><td>${esc(x.consent || "Pending")}</td><td>${esc(x.case_status || "—")}</td></tr>`).join("") || `<tr><td colspan="5">No households yet</td></tr>`}</tbody>
      </table>
    </div>
  </div>`;
}

async function renderCoverage(ws) {
  const c = ok(await db.rpc("coverage"));
  ws.innerHTML = `<div class="dash-card">
    <h3>Municipal Coverage</h3>
    <div class="data-table-wrap">
      <table>
        <thead><tr><th>Municipality</th><th>Structures</th><th>Need</th><th>Capacity</th><th>Flag</th></tr></thead>
        <tbody>${c.map(x => `<tr><td>${esc(x.municipality)}</td><td>${x.structures}</td><td>${x.need ?? "—"}</td><td>${x.capacity ?? "—"}</td><td>${esc(x.flag)}</td></tr>`).join("") || `<tr><td colspan="5">No coverage data</td></tr>`}</tbody>
      </table>
    </div>
  </div>`;
}

async function renderHistory(ws) {
  const log = ok(await db.from("audit_log").select().order("id", { ascending: false }).limit(150));
  ws.innerHTML = `<div class="dash-card">
    <h3>Audit Log</h3>
    <div class="data-table-wrap">
      <table>
        <thead><tr><th>Timestamp</th><th>Table</th><th>Action</th></tr></thead>
        <tbody>${log.map(x => `<tr><td>${fmtDT(x.at)}</td><td>${esc(x.table_name)}</td><td>${esc(x.action)}</td></tr>`).join("") || `<tr><td colspan="3">No audit entries yet</td></tr>`}</tbody>
      </table>
    </div>
  </div>`;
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