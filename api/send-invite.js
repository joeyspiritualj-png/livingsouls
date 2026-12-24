import { createClient } from "@supabase/supabase-js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "POST only" });
  }

  const { email, full_name, role } = req.body || {};
  if (!email) {
    return res.status(400).json({ error: "Missing email" });
  }

  try {
    const supabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    );

    const site = process.env.SITE_URL || "https://livingsouls.vercel.app";

    const { error } = await supabase.auth.admin.inviteUserByEmail(email, {
      data: {
        full_name: full_name || email.split("@")[0],
        has_password: false,
        invited_role: role
      },
      redirectTo: site + "/"
    });

    if (error) {
      console.error("inviteUserByEmail error:", error);
      return res.status(500).json({ error: error.message });
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error("send-invite fatal:", err);
    return res.status(500).json({ error: err.message });
  }
}