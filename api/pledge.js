import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });

  const { donor_name, email, amount, reference, structure_id } = req.body || {};
  if (!donor_name || !email || !amount || !structure_id) {
    return res.status(400).json({ error: "Missing required fields" });
  }

  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const resend = new Resend(process.env.RESEND_API_KEY);

  // 1. Save pledge to donations table (status pending)
  const { error: dbErr } = await supabase.from("donations").insert({
    donor: donor_name,
    amount: Number(amount),
    date: new Date().toISOString().slice(0, 10),
    reference: reference || null,
    structure_id,
    status: "Pending"
  });
  if (dbErr) return res.status(500).json({ error: dbErr.message });

  // 2. Get structure bank details + finance admin email
  const { data: structure } = await supabase
    .from("structures")
    .select("name, bank_name, bank_account, bank_branch, bank_ref")
    .eq("id", structure_id)
    .single();

  const from = process.env.RESEND_FROM_EMAIL || "onboarding@resend.dev";
  const bank = structure
    ? `Bank: ${structure.bank_name || "—"}\nAccount: ${structure.bank_account || "—"}\nBranch: ${structure.bank_branch || "—"}\nReference: ${structure.bank_ref || "Your name"}`
    : "Bank details will follow from the structure.";

  // 3. Email donor
  try {
    await resend.emails.send({
      from: `Living Souls <${from}>`,
      to: email,
      subject: "Thank you for your pledge — bank details",
      text: `Hi ${donor_name},\n\nThank you for pledging R${amount} to ${structure?.name || "Living Souls"}.\n\n${bank}\n\nPlease use "${reference || donor_name}" as your reference.\n\nWarm regards,\nLiving Souls NPO`
    });

    // 4. Notify structure (finance admin)
    const { data: admins } = await supabase
      .from("profiles")
      .select("email")
      .eq("structure_id", structure_id)
      .eq("role", "finance_admin");

    if (admins?.length) {
      await resend.emails.send({
        from: `Living Souls <${from}>`,
        to: admins.map(a => a.email),
        subject: `New pledge: R${amount} from ${donor_name}`,
        text: `A new pledge has been recorded for ${structure?.name}.\n\nDonor: ${donor_name} (${email})\nAmount: R${amount}\nReference: ${reference || "—"}\n\nLog into the portal to verify.`
      });
    }
  } catch (e) {
    return res.status(200).json({ ok: true, note: "Saved, email failed: " + e.message });
  }

  return res.status(200).json({ ok: true });
}