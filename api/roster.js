import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";

const DAYS = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
const hh = h => String(h).padStart(2, "0") + "H00";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });

  const { id, all, structure_id } = req.body || {};

  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const resend = new Resend(process.env.RESEND_API_KEY);
  const from = process.env.RESEND_FROM_EMAIL || "livingsouls@techfuseconsult.online";
  const site = process.env.SITE_URL || "https://livingsouls.vercel.app";

  let volunteers = [];

  if (all && structure_id) {
    const { data } = await supabase
      .from("volunteers")
      .select("id, name, email, position, municipality, slots(*)")
      .eq("structure_id", structure_id)
      .eq("status", "active");
    volunteers = data || [];
  } else if (id) {
    const { data, error } = await supabase
      .from("volunteers")
      .select("id, name, email, position, municipality, slots(*)")
      .eq("id", id)
      .single();
    if (error) return res.status(404).json({ error: error.message });
    volunteers = [data];
  } else {
    return res.status(400).json({ error: "Provide id or all+structure_id" });
  }

  let sent = 0;

  for (const v of volunteers) {
    if (!v.email) continue;

    const rows = (v.slots || []).map(s => `
      <tr>
        <td style="padding:6px 10px;border-bottom:1px solid #eee">${DAYS[s.day] || s.day}</td>
        <td style="padding:6px 10px;border-bottom:1px solid #eee">${hh(s.hour)}</td>
        <td style="padding:6px 10px;border-bottom:1px solid #eee">${s.task || "General"}</td>
        <td style="padding:6px 10px;border-bottom:1px solid #eee">${s.place || "To be assigned"}</td>
      </tr>`).join("");

    const html = `
      <div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;background:#FAF6F0;padding:24px;border-radius:12px;">
        <h2 style="font-family:Nunito,Arial;color:#2B5B44;margin:0 0 8px">Living Souls · Your Schedule</h2>
        <p style="color:#4a4f4c;margin:0 0 16px;">Hi ${v.name || "there"},</p>
        <p style="color:#4a4f4c;margin:0 0 16px;">Position: <b>${v.position || "Volunteer"}</b> · Municipality: <b>${v.municipality || "—"}</b></p>
        ${rows ? `<table style="width:100%;border-collapse:collapse;background:#fff;border-radius:8px;overflow:hidden">
          <thead><tr style="background:#2B5B44;color:#fff">
            <th style="padding:8px 10px;text-align:left">Day</th>
            <th style="padding:8px 10px;text-align:left">Hour</th>
            <th style="padding:8px 10px;text-align:left">Task</th>
            <th style="padding:8px 10px;text-align:left">Place</th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>` : `<p>No shifts assigned yet.</p>`}
        <p style="margin-top:16px"><a href="${site}/#account-section" style="display:inline-block;background:#D95D39;color:#fff;padding:10px 18px;border-radius:30px;text-decoration:none;font-weight:600">Open portal</a></p>
        <p style="color:#6b7270;font-size:12px;margin-top:16px">Living Souls NPO · livingsouls@gmail.com</p>
      </div>`;

    const r = await resend.emails.send({
      from: `Living Souls <${from}>`,
      to: v.email,
      subject: `Your Living Souls schedule${v.slots?.length ? " · " + v.slots.length + " shifts" : ""}`,
      html
    });
    if (!r.error) sent++;
  }

  return res.status(200).json({ ok: true, sent });
}