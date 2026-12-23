import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";

export default async function handler(req, res) {
  console.log("send-invite invoked:", req.method, req.body);

  if (req.method !== "POST") {
    return res.status(405).json({ error: "POST only" });
  }

  const { email, full_name, role, structure_name } = req.body || {};
  if (!email || !role) {
    return res.status(400).json({ error: "Missing email or role" });
  }

  try {
    const supabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    );
    const resend = new Resend(process.env.RESEND_API_KEY);

    const from = process.env.RESEND_FROM_EMAIL || "livingsouls@techfuseconsult.online";
    const site = process.env.SITE_URL || "https://livingsouls.vercel.app";

    // Generate invite link (creates auth user if new; does NOT send email itself)
    let inviteUrl = null;
    try {
      const { data: linkData, error: linkErr } = await supabase.auth.admin.generateLink({
        type: "invite",
        email,
        options: {
          data: { full_name: full_name || email.split("@")[0], has_password: false },
          redirectTo: site + "/"
        }
      });
      console.log("generateLink error:", linkErr);
      console.log("generateLink link:", linkData?.properties?.action_link);
      inviteUrl = linkData?.properties?.action_link || null;
    } catch (genErr) {
      console.error("generateLink threw:", genErr);
    }

    // Send email via Resend — MUST be awaited
    const emailPayload = {
      from: `Living Souls <${from}>`,
      to: email,
      subject: `You've been invited to Living Souls${structure_name ? " · " + structure_name : ""}`,
      html: `<p>Hi ${full_name || "there"},</p>
             <p>You have been invited to the <b>Living Souls Community Assistance Platform</b>${structure_name ? ` under <b>${structure_name}</b>` : ""} as <b>${role.replace("_", " ")}</b>.</p>
             ${inviteUrl
               ? `<p><a href="${inviteUrl}">Accept invitation & create password</a></p>`
               : `<p>Visit <a href="${site}">${site}</a> and sign up with this email address to claim your role.</p>`}
             <p>Once signed in, your role will be applied automatically.</p>`
    };

    const sendResult = await resend.emails.send(emailPayload);
    console.log("resend sendResult:", JSON.stringify(sendResult));

    return res.status(200).json({ ok: true, id: sendResult?.data?.id || null, inviteUrl });
  } catch (err) {
    console.error("send-invite fatal error:", err);
    return res.status(500).json({ error: err.message || "Unknown error" });
  }
}