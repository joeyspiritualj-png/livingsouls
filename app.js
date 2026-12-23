// ============================================================
// LIVING SOULS — app.js (Admin = Executive visibility, except user scope)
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

  vol = ok(await db.from("volunteers").select().eq("id", user.id).maybeSingle());

  if (!me.platform_admin && me.role !== "admin") {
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

// ================= SIDEBAR (Admin & Platform Admin share menu) =================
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
      ]
    });
  } else {
    groups.push({
      title: "My Workspace",
      items: [
        { id: "org-dashboard", label: "My Dashboard" },
        { id: "roster", label: "My Roster" },
        { id: "needs", label: "Needs Analysis" }
      ]
    });
    if (["finance_admin","operations","logistics","accountant","scheduler"].includes(me.role)) {
      groups.push({
        title: "Organisation Operations",
        items: [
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
    approvals: "Registrations & Approvals",
    stakeholders: "Stakeholders & Sponsors",
    network: "NPO & NGO Network",
    "org-dashboard": "My NPO Dashboard",
    roster: "My Roster",
    needs: "Needs Analysis",
    funds: "Funds & Donations",
    sponsors: "Sponsors",
    resources: "Resources & Stock",
    payments: "Expenses & Payments",
    distributions: "Distributions",
    vehicles: "Vehicles & Trips",
    households: "Households",
    scheduler: "Scheduler",
    team: "Our Volunteers",
    users: "Users & Invitations",
    coverage: "Municipal Coverage",
    history: "Audit Log"
  };
  $("pageTitle").textContent = titleMap[activeNav] || activeNav;
  $("topbarMeta").textContent = me.platform_admin ? "Platform-wide" : (isAdmin ? "Admin visibility" : "Structure portal");

  ws.innerHTML = `<div class="dash-card">Loading...</div>`;

  try {
    if (activeNav === "dashboard") await renderExecutiveDashboard(ws);
    else if (activeNav === "approvals") await renderApprovals(ws);
    else if (activeNav === "stakeholders") await renderStakeholders(ws);
    else if (activeNav === "network") await renderNetwork(ws);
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

// ================= EXECUTIVE DASHBOARD (used by both Platform Admin & Admin) =================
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

// ================= APPROVALS (Approve / Reject / Divert) =================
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
window.approveStructure = approveStructure;
window.rejectStructure = rejectStructure;
window.divertStructure = divertStructure;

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
            <tbody>
              ${sponsors.map(x => `<tr>
                <td><b>${esc(x.name)}</b></td>
                <td>${esc(x.type || "—")}</td>
                <td>${esc(sName(x.structure_id))}</td>
                <td><b>${fmtR(x.amount)}</b></td>
                <td>${esc(x.date || "—")}</td>
                <td>${esc(x.notes || "—")}</td>
              </tr>`).join("") || `<tr><td colspan="6">No sponsors recorded yet</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
      <div class="dash-card span-12">
        <h3>Donors & Pledges</h3>
        <div class="data-table-wrap">
          <table>
            <thead><tr><th>Donor</th><th>Organisation</th><th>Amount</th><th>Date</th><th>Reference</th><th>Status</th></tr></thead>
            <tbody>
              ${donations.map(x => `<tr>
                <td><b>${esc(x.donor)}</b></td>
                <td>${esc(sName(x.structure_id))}</td>
                <td><b>${fmtR(x.amount)}</b></td>
                <td>${esc(x.date || "—")}</td>
                <td>${esc(x.reference || "—")}</td>
                <td>${esc(x.status || "Pending")}</td>
              </tr>`).join("") || `<tr><td colspan="6">No donors recorded yet</td></tr>`}
            </tbody>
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
        <thead>
          <tr><th>Organisation</th><th>Municipality / Wards</th><th>Status</th><th>Volunteers</th><th>Donors</th><th>Sponsors</th><th>Resources</th><th>Funding</th><th>Spent</th><th>Balance</th></tr>
        </thead>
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
              <td>${fmtR(fund)}</td>
              <td>${fmtR(spent)}</td>
              <td><b>${fmtR(fund - spent)}</b></td>
            </tr>`;
          }).join("") || `<tr><td colspan="10">No organisations yet</td></tr>`}
        </tbody>
      </table>
    </div>
  </div>`;
}

async function renderOrgDashboard(ws) {
  const [D, Pay, Sp, Res, V, Sl] = await Promise.all([
    db.from("donations").select(),
    db.from("payments").select(),
    db.from("sponsors").select(),
    db.from("resources").select(),
    db.from("volunteers").select(),
    db.from("slots").select()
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
          <tbody>
            ${rows.map(r => `<tr>${cols.map(c => `<td>${esc(r[c] ?? "—")}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="${cols.length}">No records yet</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>`;
}

async function addRecord(e, tableName) {
  e.preventDefault();
  ok(await db.from(tableName).insert(values(e.target)));
  renderWorkspace();
}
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
          <tbody>
            ${rows.map(r => `<tr>
              <td>${esc(r.payee)}</td>
              <td><b>${fmtR(r.amount)}</b></td>
              <td>${esc(r.reason || "—")}</td>
              <td>${esc(r.date || "—")}</td>
              <td>${esc(r.status || "Pending")}</td>
              <td>${r.status === "Pending" && (me.role === "accountant" || me.role === "admin" || me.platform_admin)
                ? `<button class="btn btn-forest btn-sm" onclick="decidePayment(${r.id},'Approved')">Approve</button>
                   <button class="btn btn-danger btn-sm" onclick="decidePayment(${r.id},'Rejected')">Reject</button>` : "—"}</td>
            </tr>`).join("") || `<tr><td colspan="6">No payments yet</td></tr>`}
          </tbody>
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
          <thead><tr><th>Email</th><th>Name</th><th>Role</th><th>Status</th><th>Sent</th></tr></thead>
          <tbody>
            ${invitations.map(x => `<tr>
              <td>${esc(x.email)}</td>
              <td>${esc(x.full_name || "—")}</td>
              <td>${esc(x.role.replace("_"," "))}</td>
              <td>${esc(x.status)}</td>
              <td>${fmtDT(x.created_at)}</td>
            </tr>`).join("") || `<tr><td colspan="5">No invitations yet</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>

    <div class="dash-card">
      <h3>Users & Roles <small>${isPlatform ? "all profiles" : "your organisation only — platform admins hidden"}</small></h3>
      <div class="data-table-wrap">
        <table>
          <thead><tr><th>Email</th><th>Role</th><th>Approved</th><th>Structure</th></tr></thead>
          <tbody>
            ${profiles.map(x => `<tr>
              <td>${esc(x.email)}</td>
              <td>
                ${isPlatform
                  ? `<select onchange="updateUserRole('${x.id}', this.value, ${x.approved})">${opts(ROLES_ALL, x.role)}</select>`
                  : `<select onchange="updateUserRole('${x.id}', this.value, ${x.approved})">${opts(ROLES_FOR_ADMIN, x.role)}</select>`}
              </td>
              <td><input type="checkbox" ${x.approved ? "checked" : ""} onchange="updateUserRole('${x.id}', '${x.role}', this.checked)" style="width:auto"></td>
              <td>${x.structure_id ? "Assigned" : "—"}</td>
            </tr>`).join("") || `<tr><td colspan="4">No users visible</td></tr>`}
          </tbody>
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
      ok(await db.rpc("invite_user_platform", { p_email: f.email, p_name: f.full_name, p_role: role, p_structure: me.structure_id || null }));
    } else {
      ok(await db.rpc("invite_user_structure", { p_email: f.email, p_name: f.full_name, p_role: role }));
    }

    await fetch("/api/send-invite", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: f.email, full_name: f.full_name, role, structure_name: "" })
    });

    alert("Invitation sent.");
    renderWorkspace();
  } catch (err) {
    alert("Invite error: " + err.message);
  }
}
window.sendInvite = sendInvite;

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
async function renderTeam(ws) {
  const v = ok(await db.from("volunteers").select("*, slots(*)").eq("structure_id", me.structure_id));
  ws.innerHTML = `<div class="dash-card">
    <h3>Our Volunteers</h3>
    <div class="data-table-wrap">
      <table>
        <thead><tr><th>Name</th><th>Position</th><th>Municipality</th><th>Email</th><th>Slots</th></tr></thead>
        <tbody>
          ${v.map(x => `<tr>
            <td><b>${esc(x.name)}</b></td>
            <td>${esc(x.position || "—")}</td>
            <td>${esc(x.municipality || "—")}</td>
            <td>${esc(x.email || "—")}</td>
            <td>${(x.slots || []).length}</td>
          </tr>`).join("") || `<tr><td colspan="5">No volunteers yet</td></tr>`}
        </tbody>
      </table>
    </div>
  </div>`;
}

async function renderRoster(ws) {
  const s = ok(await db.from("slots").select().eq("volunteer_id", user.id));
  ws.innerHTML = `<div class="dash-card">
    <h3>My Weekly Roster</h3>
    <div class="data-table-wrap">
      <table>
        <thead><tr><th>Day</th><th>Hour</th><th>Task</th><th>Place</th></tr></thead>
        <tbody>
          ${s.map(x => `<tr><td>${DAYS[x.day] || x.day}</td><td>${hh(x.hour)}</td><td>${esc(x.task || "General")}</td><td>${esc(x.place || "To be assigned")}</td></tr>`).join("") || `<tr><td colspan="4">No shifts assigned yet</td></tr>`}
        </tbody>
      </table>
    </div>
  </div>`;
}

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

async function renderScheduler(ws) {
  const v = ok(await db.from("volunteers").select("*, slots(*)").eq("structure_id", me.structure_id));
  ws.innerHTML = `<div class="dash-card">
    <h3>Scheduler — Volunteers & Shifts</h3>
    <div class="data-table-wrap">
      <table>
        <thead><tr><th>Volunteer</th><th>Position</th><th>Shifts</th></tr></thead>
        <tbody>
          ${v.map(p => `<tr>
            <td><b>${esc(p.name)}</b></td>
            <td>${esc(p.position || "—")}</td>
            <td>${(p.slots || []).map(s => `${DAYS[s.day] || s.day} ${hh(s.hour)} (${esc(s.task || "General")})`).join("<br>") || "—"}</td>
          </tr>`).join("") || `<tr><td colspan="3">No volunteers</td></tr>`}
        </tbody>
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