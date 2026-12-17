const nodemailer = require("nodemailer");
const { createClient } = require("@supabase/supabase-js");
const { PDFDocument, StandardFonts } = require("pdf-lib");
const DAYS = ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).end();
  try {
    const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    const { data: { user } } = await db.auth.getUser((req.headers.authorization || "").slice(7));
    if (!user) return res.status(401).end();
    const id = req.body.id;
    const { data: me } = await db.from("profiles").select().eq("id", user.id).single();
    if (id !== user.id && !(me.approved && ["admin","scheduler"].includes(me.role))) return res.status(403).end();
    const { data: v } = await db.from("volunteers").select("*, slots(*)").eq("id", id).single();
    if (id !== user.id && v.structure_id !== me.structure_id) return res.status(403).end();
    const lines = ["LIVING SOULS NPO: VOLUNTEER ATTESTATION", "", `Name: ${v.name}`, `Address: ${v.address}`, `Email: ${v.email}`, `ID/passport: ${v.id_number}`,
      `Position: ${v.position}`, `Municipality: ${v.municipality}`, "", "I offer my time freely. I will receive no pay, salary or wage,",
      "this is not employment, and I may withdraw at any time.", `Agreed electronically: ${new Date(v.agreed_at).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" })}`, "", "SCHEDULE",
      ...v.slots.sort((a, b) => a.day - b.day || a.hour - b.hour).map(s => `${DAYS[s.day]} ${s.hour}H00-${s.hour + 1}H00: ${s.task}, ${s.place}`)];
    const pdf = await PDFDocument.create(), font = await pdf.embedFont(StandardFonts.Helvetica);
    let page, y = 0;
    for (const line of lines) {
      if (y < 50) { page = pdf.addPage([595, 842]); y = 790; }
      page.drawText(line.replace(/[^\x20-\x7E\xA0-\xFF]/g, "?").slice(0, 95), { x: 50, y, size: 11, font }); y -= 18;
    }
    const file = Buffer.from(await pdf.save());
    const saved = await db.storage.from("agreements").upload(`${id}.pdf`, file, { contentType: "application/pdf", upsert: true });
    if (saved.error) throw saved.error;
    await nodemailer.createTransport({ service: "gmail", auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD } })
      .sendMail({ from: process.env.GMAIL_USER, to: v.email, cc: "livingsouls@gmail.com", subject: "Your Living Souls volunteer schedule",
        text: `Dear ${v.name},\n\nYour agreement and schedule are attached.`, attachments: [{ filename: "living-souls-volunteer.pdf", content: file }] });
    res.json({ ok: true });
  } catch (e) { console.error(e); res.status(500).end(); }
};
