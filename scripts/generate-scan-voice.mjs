#!/usr/bin/env node
/**
 * Skaner «Ovozli xabar» iboralarini mp3 qilib yozadi (`public/sound/voice/<to'plam>/<ibora>.mp3`).
 *
 * Iboralar statik fayl: skan paytida tarmoqdan ovoz so'ralmaydi (kechikish va xarajat yo'q). Ibora qo'shilsa yoki
 * o'zgarsa — shu yerda va `src/shared/lib/scanner/feedback.ts` dagi `SCAN_VOICE_PHRASES` da, keyin shu skript.
 *
 *   node scripts/generate-scan-voice.mjs akmal              # faqat yo'q fayllar
 *   node scripts/generate-scan-voice.mjs madina --only wait  # bitta ibora
 *   node scripts/generate-scan-voice.mjs dilzoda --force    # hammasini qayta yozish
 *
 * To'plamlar:
 *  - madina  — Microsoft `uz-UZ-MadinaNeural` (sukut). `edge-tts` CLI kerak (`pipx install edge-tts`; yo'li boshqa
 *              bo'lsa — `EDGE_TTS=/yo'l/edge-tts`). Kalit kerak emas.
 *  - akmal, dilzoda — ElevenLabs (`eleven_v4`, o'zbekcha). Kalit faqat muhitdan: `ELEVENLABS_API_KEY` (Text to Speech
 *              ruxsati yetarli). Kalit hech qayerga yozilmaydi va chiqarilmaydi.
 *
 * Matnda oddiy apostrof («'»): ElevenLabs «ʻ» belgisini ba'zan noto'g'ri o'qiydi.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Ibora → aytiladigan matn (`feedback.ts` → `SCAN_VOICE_PHRASES` bilan bir xil kalitlar). */
const PHRASES = {
  received: "Qabul qilindi",
  selected: "Tanlandi",
  assigned: "Biriktirildi",
  added: "Qo'shildi",
  handed: "Topshirildi",
  done: "Bajarildi",
  duplicate: "Allaqachon skanerlangan",
  missing: "Bu ro'yxatda yo'q",
  notFound: "Topilmadi",
  invalid: "Kod noto'g'ri",
  wait: "Biroz kuting",
  error: "Xatolik bo'ldi",
};

const PACKS = {
  madina: { dir: "public/sound/voice/uz", provider: "edge", voice: "uz-UZ-MadinaNeural" },
  akmal: {
    dir: "public/sound/voice/uz-akmal",
    provider: "elevenlabs",
    voice: "agoC45V78njTIxYzwmSb",
    model: "eleven_v4",
  },
  dilzoda: {
    dir: "public/sound/voice/uz-dilzoda",
    provider: "elevenlabs",
    voice: "dQR1p9Ft6NUixxE7xn1l",
    model: "eleven_v4",
  },
};

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const args = process.argv.slice(2);
const packName = args.find((arg) => !arg.startsWith("--"));
const pack = PACKS[packName];
if (!pack) fail(`To'plam: ${Object.keys(PACKS).join(" | ")}`);
const force = args.includes("--force");
const onlyIndex = args.indexOf("--only");
const only = onlyIndex >= 0 ? (args[onlyIndex + 1] ?? "").split(",").filter(Boolean) : null;
const unknown = (only ?? []).filter((key) => !(key in PHRASES));
if (unknown.length) fail(`Noma'lum ibora: ${unknown.join(", ")}`);

const synthesizeElevenLabs = async (text) => {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) fail("ELEVENLABS_API_KEY muhitda yo'q");
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${pack.voice}?output_format=mp3_44100_64`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "xi-api-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({ text, model_id: pack.model, language_code: "uz" }),
  });
  if (!response.ok) fail(`ElevenLabs ${response.status}: ${(await response.text()).slice(0, 200)}`);
  return Buffer.from(await response.arrayBuffer());
};

const synthesizeEdge = (text, file) => {
  const result = spawnSync(
    process.env.EDGE_TTS || "edge-tts",
    ["--voice", pack.voice, "--text", text, "--write-media", file],
    { stdio: ["ignore", "ignore", "inherit"] },
  );
  if (result.error || result.status !== 0) fail(`edge-tts ishlamadi (${result.error?.message ?? result.status})`);
};

mkdirSync(join(root, pack.dir), { recursive: true });
for (const [key, text] of Object.entries(PHRASES)) {
  if (only && !only.includes(key)) continue;
  const file = join(root, pack.dir, `${key}.mp3`);
  if (existsSync(file) && !force && !only) continue;
  if (pack.provider === "elevenlabs") writeFileSync(file, await synthesizeElevenLabs(text));
  else synthesizeEdge(text, file);
  console.log(`${pack.dir}/${key}.mp3 — «${text}» (${statSync(file).size} B)`);
}
