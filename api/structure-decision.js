import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });

  const { structure_id, decision, new_municipality, new_wards, reason } = req.body || {};
  if (!structure_id || !decision) return res.status(400).json({ error: "Missing fields" });

  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const resend = new Resend(process.env.RESEND_API_KEY);

  const { data: structure } = await supabase.from("structures").select().eq("id", structure_id).single();
  if (!structure) return res.status(404).json({ error: "Structure not found" });

  // Find applicant email (admin of this structure)
  const { data: admin } = await supabase
    .from("profiles")
    .select("email")
    .eq("structure_id", structure_id)
    .eq("role", "admin")
    .maybeSingle();

  const to = admin?.email;
  if (!to) return res.status(404).json({ error: "No applicant email found" });

  const from = process.env.RESEND_FROM_EMAIL || "livingsouls@techfuseconsult.online";
  const site = process.env.SITE_URL || "https://livingsouls.vercel.app";

  let subject = "";
  let html = "";

  if (decision === "approved") {
    subject = "Your Living Souls organisation has been approved";
    html = `<p>Hi,</p><p>Good news — <b>${structure.name}</b> has been approved in <b>${structure.municipality}</b>.</p>
            <p><a href="${site}">Sign in to the portal</a></p>`;
  } else if (decision === "rejected") {
    subject = "Your Living Souls organisation registration was not approved";
    html = `<p>Hi,</p><p>We could not approve <b>${structure.name}</b> at this time.</p>
            <p>Reason: ${reason || "Not specified"}</p>
            <p>You may reply to this email or re-register with updated details.</p>`;
  } else if (decision === "diverted") {
    subject = "Action needed: Municipality / Ward diversion for your organisation";
    html = `<p>Hi,</p><p>Your registration for <b>${structure.name}</b> has been diverted to a different area:</p>
            <ul><li><b>Municipality:</b> ${new_municipality}</li><li><b>Wards:</b> ${new_wards || "—"}</li></ul>
            <p>Please sign in to the portal and choose <b>Accept</b> or <b>Decline</b> this diversion.</p>
            <p><a href="${site}">Open portal</a></p>`;
  } else {
    return res.status(400).json({ error: "Unknown decision" });
  }

  try {
    await resend.emails.send({
      from: `Living Souls <${from}>`,
      to,
      subject,
      html
    });
  } catch (e) {
    return res.status(200).json({ ok: true, note: "Saved but email failed: " + e.message });
  }

  return res.status(200).json({ ok: true });
}