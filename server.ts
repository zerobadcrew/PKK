import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const execFileAsync = promisify(execFile);

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

interface GeneratedLevel {
  score: 3 | 2 | 1 | 0;
  roman: 'i' | 'ii' | 'iii' | 'iv';
  description: string;
}

interface GeneratedSubModule {
  id: string;
  code: string;
  title: string;
  relativeWeight: number;
  selectedScore: null;
  levels: [GeneratedLevel, GeneratedLevel, GeneratedLevel, GeneratedLevel];
}

interface GeneratedSection {
  key: 'proses_kerja' | 'hasil_kerja' | 'sikap' | 'lisan';
  bhgnNumber: number;
  title: string;
  originalWeight: number;
  subModules: GeneratedSubModule[];
}

interface RawAiSubModule {
  code?: string;
  title?: string;
  relativeWeight?: number;
  levels?: Array<{
    score?: number;
    description?: string;
  }>;
}

interface RawAiSection {
  key?: string;
  title?: string;
  originalWeight?: number;
  subModules?: RawAiSubModule[];
}

interface RawAiModuleResponse {
  moduleCode?: string;
  moduleName?: string;
  moduleDescription?: string;
  sections?: RawAiSection[];
}

const DEFAULT_SECTION_META: Array<{
  key: 'proses_kerja' | 'hasil_kerja' | 'sikap' | 'lisan';
  bhgnNumber: number;
  defaultTitle: string;
  defaultWeight: number;
  defaultCodePrefix: string;
}> = [
  {
    key: 'proses_kerja',
    bhgnNumber: 1,
    defaultTitle: 'Proses kerja',
    defaultWeight: 51,
    defaultCodePrefix: '2',
  },
  {
    key: 'hasil_kerja',
    bhgnNumber: 2,
    defaultTitle: 'Hasil kerja',
    defaultWeight: 34,
    defaultCodePrefix: '3',
  },
  {
    key: 'sikap',
    bhgnNumber: 3,
    defaultTitle: 'Sikap/Keselamatan dan Persekitaran',
    defaultWeight: 10,
    defaultCodePrefix: '4',
  },
  {
    key: 'lisan',
    bhgnNumber: 4,
    defaultTitle: 'Lisan',
    defaultWeight: 5,
    defaultCodePrefix: '5',
  },
];

function buildNormalizedLevels(
  rawLevels: Array<{ score?: number; description?: string }> | undefined,
  subTitle: string
): [GeneratedLevel, GeneratedLevel, GeneratedLevel, GeneratedLevel] {
  const byScore = new Map<number, string>();
  if (Array.isArray(rawLevels)) {
    for (const item of rawLevels) {
      const s = Number(item?.score);
      const desc = String(item?.description || '').trim();
      if ([3, 2, 1, 0].includes(s) && desc) {
        byScore.set(s, desc);
      }
    }
  }

  const fallbackDesc: Record<3 | 2 | 1 | 0, string> = {
    3: `${subTitle} dilaksanakan dengan sangat tepat, lengkap dan sempurna.`,
    2: `${subTitle} dilaksanakan dengan betul tetapi kurang sempurna.`,
    1: `${subTitle} dilaksanakan dengan kurang tepat atau tidak lengkap.`,
    0: `Tidak melaksanakan ${subTitle.toLowerCase()}.`,
  };

  return [
    { score: 3, roman: 'i', description: byScore.get(3) || fallbackDesc[3] },
    { score: 2, roman: 'ii', description: byScore.get(2) || fallbackDesc[2] },
    { score: 1, roman: 'iii', description: byScore.get(1) || fallbackDesc[1] },
    { score: 0, roman: 'iv', description: byScore.get(0) || fallbackDesc[0] },
  ];
}

function normalizeAiModule(raw: RawAiModuleResponse, fileName: string) {
  const rawSections = Array.isArray(raw.sections) ? raw.sections : [];
  const usedIndices = new Set<number>();

  const mappedSections: GeneratedSection[] = DEFAULT_SECTION_META.map((meta, idx) => {
    let foundIdx = rawSections.findIndex(
      (s, i) => !usedIndices.has(i) && String(s.key || '').toLowerCase() === meta.key
    );
    if (foundIdx === -1 && idx < rawSections.length && !usedIndices.has(idx)) {
      foundIdx = idx;
    }
    const source = foundIdx >= 0 ? rawSections[foundIdx] : undefined;
    if (foundIdx >= 0) usedIndices.add(foundIdx);

    const parsedWeight = Number(source?.originalWeight);
    const originalWeight =
      Number.isFinite(parsedWeight) && parsedWeight >= 0
        ? Math.round(parsedWeight * 100) / 100
        : meta.defaultWeight;

    const rawSubs = Array.isArray(source?.subModules) ? source.subModules : [];
    const subModules: GeneratedSubModule[] =
      rawSubs.length > 0
        ? rawSubs.map((sub, subIdx) => {
            const code = String(sub.code || `${meta.defaultCodePrefix}.${subIdx + 1}`).trim();
            const title = String(
              sub.title || `Kriteria ${meta.defaultTitle} ${meta.defaultCodePrefix}.${subIdx + 1}`
            ).trim();
            const relNum = Number(sub.relativeWeight);
            const relativeWeight =
              Number.isFinite(relNum) && relNum > 0
                ? Math.round(relNum * 100) / 100
                : Math.max(1, Math.round((Math.max(originalWeight, 1) / rawSubs.length) * 100) / 100);

            return {
              id: `sub-${meta.key}-${Date.now().toString(36)}-${subIdx + 1}`,
              code,
              title,
              relativeWeight,
              selectedScore: null,
              levels: buildNormalizedLevels(sub.levels, title),
            };
          })
        : [
            {
              id: `sub-${meta.key}-${Date.now().toString(36)}-1`,
              code: `${meta.defaultCodePrefix}.1`,
              title: `Penilaian ${meta.defaultTitle}`,
              relativeWeight: Math.max(1, originalWeight),
              selectedScore: null,
              levels: buildNormalizedLevels(undefined, `Penilaian ${meta.defaultTitle}`),
            },
          ];

    return {
      key: meta.key,
      bhgnNumber: meta.bhgnNumber,
      title: String(source?.title || meta.defaultTitle).trim() || meta.defaultTitle,
      originalWeight,
      subModules,
    };
  });

  // Normalize total section weights to 100 if all zero or noticeably off
  const totalWeight = mappedSections.reduce((sum, s) => sum + s.originalWeight, 0);
  if (totalWeight <= 0) {
    mappedSections[0].originalWeight = 51;
    mappedSections[1].originalWeight = 34;
    mappedSections[2].originalWeight = 10;
    mappedSections[3].originalWeight = 5;
  } else if (Math.abs(totalWeight - 100) > 0.5) {
    let running = 0;
    for (let i = 0; i < mappedSections.length; i++) {
      if (i === mappedSections.length - 1) {
        mappedSections[i].originalWeight = Math.max(0, Math.round((100 - running) * 100) / 100);
      } else {
        const scaled = Math.round((mappedSections[i].originalWeight / totalWeight) * 10000) / 100;
        mappedSections[i].originalWeight = scaled;
        running += scaled;
      }
    }
  }

  const baseName = fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();

  return {
    id: `mod-ai-${Date.now().toString(36)}`,
    code: String(raw.moduleCode || 'MODUL BAHARU').trim().toUpperCase().slice(0, 32),
    name: String(raw.moduleName || baseName || 'Modul Penilaian Dijana Automatik').trim(),
    description: String(
      raw.moduleDescription ||
        `Dijana secara automatik daripada fail "${fileName}".`
    ).trim(),
    sections: mappedSections,
    updatedAt: new Date().toISOString(),
  };
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY belum ditetapkan pada pelayan. Sila tetapkan kunci API dalam Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractReadableErrorMessage(err: any, fallback: string): string {
  const raw = String(err?.message || '').trim();
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    const nestedMsg = parsed?.error?.message || parsed?.message;
    const nestedStatus = parsed?.error?.status || parsed?.status;
    const nestedCode = parsed?.error?.code || parsed?.code;
    if (nestedCode === 503 || nestedStatus === 'UNAVAILABLE') {
      return 'Pelayan model AI sedang mengalami trafik tinggi buat sementara waktu (503). Sila cuba lagi sebentar nanti.';
    }
    if (nestedCode === 429 || nestedStatus === 'RESOURCE_EXHAUSTED') {
      return 'Had permintaan model AI telah dicapai sementara (429). Sila tunggu sebentar dan cuba lagi.';
    }
    if (nestedMsg) return String(nestedMsg);
  } catch {
    // Not a JSON string; continue with plain checks
  }
  if (/503|UNAVAILABLE|high demand/i.test(raw)) {
    return 'Pelayan model AI sedang mengalami trafik tinggi buat sementara waktu (503). Sila cuba lagi sebentar nanti.';
  }
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(raw)) {
    return 'Had permintaan model AI telah dicapai sementara (429). Sila tunggu sebentar dan cuba lagi.';
  }
  return raw;
}

function isTransientGeminiError(err: any): boolean {
  const status = Number(err?.status || err?.code || 0);
  const msg = String(err?.message || '');
  if ([429, 500, 502, 503, 504].includes(status)) return true;
  return /503|502|504|429|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded|ECONNRESET|ETIMEDOUT/i.test(
    msg
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateContentWithRetryAndFallback(
  ai: GoogleGenAI,
  request: {
    contents: Parameters<GoogleGenAI['models']['generateContent']>[0]['contents'];
    config: Parameters<GoogleGenAI['models']['generateContent']>[0]['config'];
  }
) {
  const attempts: Array<{ model: string; delayMs: number }> = [
    { model: 'gemini-4-hydrogen', delayMs: 0 },
    { model: 'gemini-3.1-flash-lite', delayMs: 400 },
    { model: 'gemini-4-hydrogen', delayMs: 1200 },
    { model: 'gemini-3.1-flash-lite', delayMs: 1600 },
  ];

  let lastError: any = null;
  for (const attempt of attempts) {
    if (attempt.delayMs > 0) {
      await sleep(attempt.delayMs);
    }
    try {
      return await ai.models.generateContent({
        model: attempt.model,
        contents: request.contents,
        config: request.config,
      });
    } catch (err: any) {
      lastError = err;
      if (!isTransientGeminiError(err)) {
        throw err;
      }
      console.warn(
        `Gemini model "${attempt.model}" transient error, trying next attempt:`,
        err?.status || err?.message
      );
    }
  }
  throw lastError;
}

function parseModelJson<T>(rawText: string): T {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new Error('Format JSON yang dikembalikan oleh model tidak sah.');
  }
}

function extractPdfJpegImages(pdfBuffer: Buffer): Array<{ mimeType: string; data: string; dataUrl: string }> {
  const images: Array<{ mimeType: string; data: string; dataUrl: string }> = [];
  const latin = pdfBuffer.toString('latin1');
  const streamRegex = /stream\r?\n/g;
  let match: RegExpExecArray | null;

  while ((match = streamRegex.exec(latin)) !== null) {
    const dataStart = match.index + match[0].length;
    if (dataStart + 4 >= pdfBuffer.length) continue;
    // Verify JPEG SOI marker (0xFF 0xD8 0xFF)
    if (pdfBuffer[dataStart] !== 0xff || pdfBuffer[dataStart + 1] !== 0xd8 || pdfBuffer[dataStart + 2] !== 0xff) {
      continue;
    }

    const lookback = latin.slice(Math.max(0, match.index - 600), match.index);
    const objStart = lookback.lastIndexOf('obj');
    const dict = objStart >= 0 ? lookback.slice(objStart) : lookback;
    if (!dict.includes('/Image') && !dict.includes('/DCTDecode')) continue;

    const lenMatch = dict.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/);
    let len = lenMatch ? Number(lenMatch[1]) : 0;
    if (!len || dataStart + len > pdfBuffer.length) {
      const endIdx = latin.indexOf('endstream', dataStart);
      if (endIdx <= dataStart) continue;
      len = endIdx - dataStart;
      while (len > 2 && (pdfBuffer[dataStart + len - 1] === 10 || pdfBuffer[dataStart + len - 1] === 13)) {
        len -= 1;
      }
    }

    if (len <= 100 || len > 5 * 1024 * 1024 || dataStart + len > pdfBuffer.length) continue;
    const imgBuf = pdfBuffer.subarray(dataStart, dataStart + len);
    const b64 = imgBuf.toString('base64');
    images.push({
      mimeType: 'image/jpeg',
      data: b64,
      dataUrl: `data:image/jpeg;base64,${b64}`,
    });
    if (images.length >= 10) break;
  }

  return images;
}

async function cropBoxesFromPageImage(
  imageBuffer: Buffer,
  boxes: Array<{ key: 'logo' | 'pp' | 'ppd'; box?: number[] }>
): Promise<Partial<Record<'logo' | 'pp' | 'ppd', string>>> {
  const validBoxes = boxes.filter(
    (b) => Array.isArray(b.box) && b.box.length === 4 && b.box.every((n) => Number.isFinite(n))
  );
  if (validBoxes.length === 0) return {};

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pkk-cover-crop-'));
  const result: Partial<Record<'logo' | 'pp' | 'ppd', string>> = {};
  try {
    const srcPath = path.join(tmpDir, 'page.png');
    fs.writeFileSync(srcPath, imageBuffer);

    const { stdout: dimOut } = await execFileAsync('identify', ['-format', '%w %h', srcPath]);
    const [wStr, hStr] = dimOut.trim().split(/\s+/);
    const width = Number(wStr);
    const height = Number(hStr);
    if (!width || !height) return {};

    for (const item of validBoxes) {
      const [ymin, xmin, ymax, xmax] = item.box!;
      const x = Math.max(0, Math.floor((Math.min(xmin, xmax) / 1000) * width));
      const y = Math.max(0, Math.floor((Math.min(ymin, ymax) / 1000) * height));
      const cw = Math.max(10, Math.min(width - x, Math.ceil((Math.abs(xmax - xmin) / 1000) * width)));
      const ch = Math.max(10, Math.min(height - y, Math.ceil((Math.abs(ymax - ymin) / 1000) * height)));

      const outPath = path.join(tmpDir, `${item.key}.png`);
      await execFileAsync('convert', [
        srcPath,
        '-crop',
        `${cw}x${ch}+${x}+${y}`,
        '+repage',
        outPath,
      ]);
      const outBuf = fs.readFileSync(outPath);
      result[item.key] = `data:image/png;base64,${outBuf.toString('base64')}`;
    }
  } catch {
    // Ignore crop errors cleanly
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  return result;
}

async function renderPdfFirstPagePng(pdfBuffer: Buffer): Promise<Buffer | null> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pkk-pdf-render-'));
  try {
    const pdfPath = path.join(tmpDir, 'input.pdf');
    const outPath = path.join(tmpDir, 'page1.png');
    fs.writeFileSync(pdfPath, pdfBuffer);
    await execFileAsync('gs', [
      '-dNOPAUSE',
      '-dBATCH',
      '-sDEVICE=png16m',
      '-r200',
      '-dFirstPage=1',
      '-dLastPage=1',
      `-sOutputFile=${outPath}`,
      pdfPath,
    ]);
    if (fs.existsSync(outPath)) {
      return fs.readFileSync(outPath);
    }
    return null;
  } catch {
    return null;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '50mb' }));
  app.use((err: any, _req: Request, res: Response, next: (e?: any) => void) => {
    if (err?.type === 'entity.too.large' || err?.status === 413) {
      res.status(413).json({
        error: 'Saiz fail yang dihantar terlalu besar. Sila guna fail di bawah 25MB atau bahagikan kepada bahagian lebih kecil.',
      });
      return;
    }
    next(err);
  });

  app.post('/api/generate-form-from-file', async (req: Request, res: Response) => {
    try {
      const {
        fileName = 'dokumen',
        mimeType = '',
        base64Data = '',
        textContent = '',
        instructionHint = '',
      } = req.body as {
        fileName?: string;
        mimeType?: string;
        base64Data?: string;
        textContent?: string;
        instructionHint?: string;
      };

      if (!base64Data && !textContent) {
        res.status(400).json({ error: 'Tiada kandungan fail diterima untuk dianalisis.' });
        return;
      }

      const lowerName = fileName.toLowerCase();
      const lowerMime = mimeType.toLowerCase();

      const parts: Array<
        | { text: string }
        | { inlineData: { mimeType: string; data: string } }
      > = [];

      const systemPrompt = `Anda ialah pakar pembangunan Skema Pemarkahan Penilaian Prestasi - Penilaian Kerja Kursus (PKK) Program Sijil (Lampiran 1).
Tugas anda: Analisis fail dokumen yang dimuat naik (kertas soalan amali, rubrik pemarkahan, skema penilaian, silibus, atau borang pemarkahan) dan jana struktur Borang Penilaian Digital PKK yang lengkap dalam format JSON.

Peraturan penting:
1. Hasilkan TEPAT 4 bahagian kriteria dengan key berikut:
   - "proses_kerja" (Bahagian 1: Proses kerja)
   - "hasil_kerja" (Bahagian 2: Hasil kerja)
   - "sikap" (Bahagian 3: Sikap/Keselamatan dan Persekitaran)
   - "lisan" (Bahagian 4: Lisan)
2. Jumlah originalWeight bagi keempat-empat bahagian MESTI berjumlah tepat 100.
   - Jika dokumen menyatakan pemberat spesifik untuk setiap bahagian, gunakan pemberat daripada dokumen tersebut.
   - Jika dokumen tidak menyatakan pemberat bahagian secara eksplisit, gunakan agihan standard PKK (51, 34, 10, 5) atau agihkan secara munasabah mengikut wajaran item dalam dokumen agar jumlah = 100.
3. Untuk setiap bahagian, ekstrak atau jana sub-modul (subModules) yang tepat dan terperinci mengikut kandungan dokumen.
   - Setiap sub-modul mempunyai code (cth: "2.1", "2.2", "3.1"), title (deskripsi tugas/kriteria), relativeWeight (nombor nisbah atau % sub-modul), dan 4 tahap rubrik (levels) untuk skor 3, 2, 1, dan 0.
   - Jika dokumen sudah mempunyai skala rubrik 3/2/1/0, salin dengan tepat. Jika dokumen hanya menyenaraikan senarai semak atau kriteria tanpa huraian 4 tahap, jana huraian rubrik skor 3, 2, 1, 0 yang profesional dalam bahasa yang sama dengan dokumen (lazimnya Bahasa Melayu).
4. Ekstrak moduleCode, moduleName, dan moduleDescription daripada tajuk dokumen.`;

      const userInstructionText = `Nama fail: ${fileName}
${instructionHint ? `Arahan tambahan pengajar: ${instructionHint}\n` : ''}
Sila analisis fail ini dan jana borang penilaian digital PKK yang lengkap.`;

      // Route by file type
      if (lowerMime === 'application/pdf' || lowerName.endsWith('.pdf')) {
        if (!base64Data) {
          res.status(400).json({ error: 'Kandungan fail PDF tidak lengkap atau kosong.' });
          return;
        }
        parts.push({
          inlineData: {
            mimeType: 'application/pdf',
            data: base64Data,
          },
        });
        parts.push({ text: userInstructionText });
      } else if (
        lowerMime.startsWith('image/') ||
        /\.(png|jpe?g|webp|gif)$/i.test(lowerName)
      ) {
        if (!base64Data) {
          res.status(400).json({ error: 'Kandungan fail imej tidak lengkap atau kosong.' });
          return;
        }
        const resolvedMime = lowerMime.startsWith('image/')
          ? lowerMime
          : lowerName.endsWith('.png')
            ? 'image/png'
            : lowerName.endsWith('.webp')
              ? 'image/webp'
              : 'image/jpeg';
        parts.push({
          inlineData: {
            mimeType: resolvedMime,
            data: base64Data,
          },
        });
        parts.push({ text: userInstructionText });
      } else if (
        lowerMime ===
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
        lowerName.endsWith('.docx')
      ) {
        if (!base64Data) {
          res.status(400).json({ error: 'Kandungan fail Word (.docx) tidak lengkap atau kosong.' });
          return;
        }
        const buffer = Buffer.from(base64Data, 'base64');
        const extracted = await mammoth.extractRawText({ buffer });
        const docText = (extracted.value || '').trim();
        if (!docText) {
          res.status(400).json({
            error: 'Dokumen Word (.docx) ini kelihatan kosong atau hanya mengandungi imej tanpa teks. Sila eksport ke PDF dan muat naik semula.',
          });
          return;
        }
        parts.push({
          text: `${userInstructionText}\n\n--- KANDUNGAN DOKUMEN WORD (.DOCX) ---\n${docText.slice(0, 60000)}`,
        });
      } else if (
        lowerMime.includes('spreadsheetml') ||
        lowerMime.includes('ms-excel') ||
        /\.(xlsx|xls)$/i.test(lowerName)
      ) {
        if (!base64Data) {
          res.status(400).json({ error: 'Kandungan fail Excel tidak lengkap atau kosong.' });
          return;
        }
        const buffer = Buffer.from(base64Data, 'base64');
        const workbook = XLSX.read(buffer, { type: 'buffer' });
        const sheetTexts = workbook.SheetNames.map((sheetName) => {
          const sheet = workbook.Sheets[sheetName];
          const csv = XLSX.utils.sheet_to_csv(sheet);
          return `[Helaian: ${sheetName}]\n${csv}`;
        }).join('\n\n');
        if (!sheetTexts.trim()) {
          res.status(400).json({ error: 'Fail Excel yang dimuat naik tidak mengandungi data.' });
          return;
        }
        parts.push({
          text: `${userInstructionText}\n\n--- KANDUNGAN FAIL EXCEL ---\n${sheetTexts.slice(0, 60000)}`,
        });
      } else {
        const plainText =
          textContent || (base64Data ? Buffer.from(base64Data, 'base64').toString('utf8') : '');
        if (!plainText.trim()) {
          res.status(400).json({ error: 'Fail teks yang dimuat naik kosong.' });
          return;
        }
        parts.push({
          text: `${userInstructionText}\n\n--- KANDUNGAN FAIL ---\n${plainText.slice(0, 60000)}`,
        });
      }

      const ai = getGeminiClient();

      const response = await generateContentWithRetryAndFallback(ai, {
        contents: { parts },
        config: {
          systemInstruction: systemPrompt,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              moduleCode: {
                type: Type.STRING,
                description: 'Kod modul atau kursus ringkas, cth: MODUL 03 atau DEB 101',
              },
              moduleName: {
                type: Type.STRING,
                description: 'Nama penuh modul atau tugasan penilaian',
              },
              moduleDescription: {
                type: Type.STRING,
                description: 'Penerangan ringkas tentang modul penilaian ini',
              },
              sections: {
                type: Type.ARRAY,
                description: '4 bahagian utama penilaian PKK',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    key: {
                      type: Type.STRING,
                      description: 'Salah satu daripada: proses_kerja, hasil_kerja, sikap, lisan',
                    },
                    title: {
                      type: Type.STRING,
                      description: 'Tajuk bahagian kriteria penilaian',
                    },
                    originalWeight: {
                      type: Type.NUMBER,
                      description: 'Peratus pemberat bahagian ini (jumlah kesemua 4 bahagian = 100)',
                    },
                    subModules: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          code: {
                            type: Type.STRING,
                            description: 'Kod kriteria seperti 2.1, 2.2, 3.1',
                          },
                          title: {
                            type: Type.STRING,
                            description: 'Pernyataan kriteria / sub-modul yang dinilai',
                          },
                          relativeWeight: {
                            type: Type.NUMBER,
                            description: 'Nisbah atau peratus pemberat sub-modul',
                          },
                          levels: {
                            type: Type.ARRAY,
                            description: '4 tahap rubrik pemarkahan bagi skor 3, 2, 1, dan 0',
                            items: {
                              type: Type.OBJECT,
                              properties: {
                                score: {
                                  type: Type.INTEGER,
                                  description: 'Skor rubrik: 3, 2, 1, atau 0',
                                },
                                description: {
                                  type: Type.STRING,
                                  description: 'Huraian prestasi bagi skor tersebut',
                                },
                              },
                              required: ['score', 'description'],
                            },
                          },
                        },
                        required: ['code', 'title', 'relativeWeight', 'levels'],
                      },
                    },
                  },
                  required: ['key', 'title', 'originalWeight', 'subModules'],
                },
              },
            },
            required: ['moduleCode', 'moduleName', 'moduleDescription', 'sections'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error('Model tidak mengembalikan struktur borang. Sila cuba fail yang lebih jelas.');
      }

      const parsed = parseModelJson<RawAiModuleResponse>(rawText);
      const normalizedModule = normalizeAiModule(parsed, fileName);

      res.json({ module: normalizedModule });
    } catch (err: any) {
      console.error('Error generating form from file:', err);
      const status = typeof err?.status === 'number' ? err.status : 500;
      const message = extractReadableErrorMessage(
        err,
        'Gagal menjana borang digital daripada fail yang dimuat naik.'
      );
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
    }
  });

  app.post('/api/parse-cover-page', async (req: Request, res: Response) => {
    try {
      const {
        fileName = 'muka_depan',
        mimeType = '',
        base64Data = '',
      } = req.body as {
        fileName?: string;
        mimeType?: string;
        base64Data?: string;
      };

      if (!base64Data) {
        res.status(400).json({ error: 'Tiada fail muka depan diterima.' });
        return;
      }

      const lowerName = fileName.toLowerCase();
      const lowerMime = mimeType.toLowerCase();
      const fileBuffer = Buffer.from(base64Data, 'base64');

      let extractedImages: Array<{ mimeType: string; data: string; dataUrl: string }> = [];
      let renderedPageBuffer: Buffer | null = null;

      const parts: Array<
        | { text: string }
        | { inlineData: { mimeType: string; data: string } }
      > = [];

      const systemPrompt = `Anda ialah pakar pengekstrakan borang rasmi Muka Depan Penilaian Prestasi (Lampiran 6E / Jabatan Tenaga Manusia).
Tugas anda: Ekstrak semua maklumat daripada fail muka depan yang dimuat naik ke dalam JSON yang tepat 100% mengikut dokumen asal.
Jika imej-imej terbenam turut dilampirkan (berlabel Imej #0, Imej #1, dll.), kenal pasti indeks imej mana yang merupakan:
- logoImageIndex: logo / Jata Negara di bahagian atas kiri
- ppSignatureImageIndex: gambar tandatangan / cop "DISEDIAKAN OLEH PP"
- ppdSignatureImageIndex: gambar tandatangan / cop "DISAHKAN OLEH PPD / KB / KJ"
Jika tiada indeks sepadan atau dokumen ialah imej/PDF imbasan, berikan juga koordinat bounding box [ymin, xmin, ymax, xmax] dalam skala 0..1000 bagi logoBox, ppSignatureBox, dan ppdSignatureBox supaya imej dapat dipotong tepat tanpa memotong bingkai jadual luar.`;

      if (lowerMime === 'application/pdf' || lowerName.endsWith('.pdf')) {
        extractedImages = extractPdfJpegImages(fileBuffer);
        if (extractedImages.length < 3) {
          renderedPageBuffer = await renderPdfFirstPagePng(fileBuffer);
        }
        parts.push({
          inlineData: {
            mimeType: 'application/pdf',
            data: base64Data,
          },
        });
        extractedImages.forEach((img, idx) => {
          parts.push({ text: `Imej terbenam #${idx}:` });
          parts.push({ inlineData: { mimeType: img.mimeType, data: img.data } });
        });
        parts.push({
          text: `Nama fail: ${fileName}. Sila ekstrak semua medan muka depan dan padankan indeks imej atau koordinat kotak gambar.`,
        });
      } else if (
        lowerMime ===
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
        lowerName.endsWith('.docx')
      ) {
        const rawTextRes = await mammoth.extractRawText({ buffer: fileBuffer });
        const docText = (rawTextRes.value || '').trim();
        await mammoth.convertToHtml(
          { buffer: fileBuffer },
          {
            convertImage: mammoth.images.imgElement((image) =>
              image.read('base64').then((imgB64) => {
                if (extractedImages.length < 10) {
                  const mType = image.contentType || 'image/png';
                  extractedImages.push({
                    mimeType: mType,
                    data: imgB64,
                    dataUrl: `data:${mType};base64,${imgB64}`,
                  });
                }
                return { src: '' };
              })
            ),
          }
        );

        extractedImages.forEach((img, idx) => {
          parts.push({ text: `Imej terbenam #${idx}:` });
          parts.push({ inlineData: { mimeType: img.mimeType, data: img.data } });
        });
        parts.push({
          text: `Nama fail: ${fileName}\n\n--- TEKS DOKUMEN WORD ---\n${docText.slice(0, 40000)}`,
        });
      } else if (
        lowerMime.startsWith('image/') ||
        /\.(png|jpe?g|webp|gif)$/i.test(lowerName)
      ) {
        renderedPageBuffer = fileBuffer;
        const resolvedMime = lowerMime.startsWith('image/')
          ? lowerMime
          : lowerName.endsWith('.png')
            ? 'image/png'
            : lowerName.endsWith('.webp')
              ? 'image/webp'
              : 'image/jpeg';
        parts.push({
          inlineData: {
            mimeType: resolvedMime,
            data: base64Data,
          },
        });
        parts.push({
          text: `Nama fail: ${fileName}. Sila ekstrak semua medan muka depan dan koordinat kotak [ymin, xmin, ymax, xmax] (0..1000) untuk logo, tandatangan PP, dan tandatangan PPD.`,
        });
      } else {
        res.status(400).json({
          error: 'Format fail muka depan tidak disokong. Gunakan fail PDF, Word (.docx), atau Imej (PNG/JPG).',
        });
        return;
      }

      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          systemInstruction: systemPrompt,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              templateName: { type: Type.STRING },
              lampiranCode: { type: Type.STRING },
              institutionLines: { type: Type.ARRAY, items: { type: Type.STRING } },
              mainTitle: { type: Type.STRING },
              activeAssessmentType: { type: Type.STRING },
              bilangan: { type: Type.STRING },
              programCodeName: { type: Type.STRING },
              courseCodeName: { type: Type.STRING },
              moduleCodeName: { type: Type.STRING },
              semester: { type: Type.STRING },
              tahap: { type: Type.STRING },
              workActivities: { type: Type.ARRAY, items: { type: Type.STRING } },
              tempohMasa: { type: Type.STRING },
              ppHeading: { type: Type.STRING },
              ppDate: { type: Type.STRING },
              ppdHeading: { type: Type.STRING },
              ppdDate: { type: Type.STRING },
              instructionsTitle: { type: Type.STRING },
              candidateInstructions: { type: Type.ARRAY, items: { type: Type.STRING } },
              logoImageIndex: { type: Type.INTEGER },
              ppSignatureImageIndex: { type: Type.INTEGER },
              ppdSignatureImageIndex: { type: Type.INTEGER },
              logoBox: { type: Type.ARRAY, items: { type: Type.NUMBER } },
              ppSignatureBox: { type: Type.ARRAY, items: { type: Type.NUMBER } },
              ppdSignatureBox: { type: Type.ARRAY, items: { type: Type.NUMBER } },
            },
            required: [
              'lampiranCode',
              'institutionLines',
              'programCodeName',
              'courseCodeName',
              'moduleCodeName',
            ],
          },
        },
      });

      const rawJson = JSON.parse((response.text ?? '{}').trim()) as {
        templateName?: string;
        lampiranCode?: string;
        institutionLines?: string[];
        mainTitle?: string;
        activeAssessmentType?: string;
        bilangan?: string;
        programCodeName?: string;
        courseCodeName?: string;
        moduleCodeName?: string;
        semester?: string;
        tahap?: string;
        workActivities?: string[];
        tempohMasa?: string;
        ppHeading?: string;
        ppDate?: string;
        ppdHeading?: string;
        ppdDate?: string;
        instructionsTitle?: string;
        candidateInstructions?: string[];
        logoImageIndex?: number;
        ppSignatureImageIndex?: number;
        ppdSignatureImageIndex?: number;
        logoBox?: number[];
        ppSignatureBox?: number[];
        ppdSignatureBox?: number[];
      };

      const pickExtracted = (idx: unknown): string => {
        const n = typeof idx === 'number' ? idx : -1;
        return n >= 0 && n < extractedImages.length ? extractedImages[n].dataUrl : '';
      };

      let logoUrl = pickExtracted(rawJson.logoImageIndex);
      let ppSignatureUrl = pickExtracted(rawJson.ppSignatureImageIndex);
      let ppdSignatureUrl = pickExtracted(rawJson.ppdSignatureImageIndex);

      if ((!logoUrl || !ppSignatureUrl || !ppdSignatureUrl) && renderedPageBuffer) {
        const crops = await cropBoxesFromPageImage(renderedPageBuffer, [
          { key: 'logo', box: !logoUrl ? rawJson.logoBox : undefined },
          { key: 'pp', box: !ppSignatureUrl ? rawJson.ppSignatureBox : undefined },
          { key: 'ppd', box: !ppdSignatureUrl ? rawJson.ppdSignatureBox : undefined },
        ]);
        if (!logoUrl && crops.logo) logoUrl = crops.logo;
        if (!ppSignatureUrl && crops.pp) ppSignatureUrl = crops.pp;
        if (!ppdSignatureUrl && crops.ppd) ppdSignatureUrl = crops.ppd;
      }

      const validTypes = ['UJIAN AMALI', 'LAPORAN', 'PERSEMBAHAN', 'MINI PROJEK'] as const;
      const rawType = String(rawJson.activeAssessmentType || 'UJIAN AMALI').trim().toUpperCase();
      const activeAssessmentType =
        validTypes.find((t) => rawType.includes(t)) || 'UJIAN AMALI';

      const baseFileName = fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      const moduleLabel = String(rawJson.moduleCodeName || '').trim();
      const lampiranLabel = String(rawJson.lampiranCode || 'LAMPIRAN 6E').trim();

      const coverPage = {
        id: `cover-${Date.now().toString(36)}`,
        name:
          String(rawJson.templateName || '').trim() ||
          [lampiranLabel, moduleLabel || baseFileName].filter(Boolean).join(' · '),
        sourceFileName: fileName,
        isBuiltIn: false,
        lampiranCode: lampiranLabel || 'LAMPIRAN 6E',
        institutionLines:
          Array.isArray(rawJson.institutionLines) && rawJson.institutionLines.length > 0
            ? rawJson.institutionLines.map((l) => String(l).trim()).filter(Boolean)
            : ['KOLEJ TEKNOLOGI TERMAJU', 'JABATAN TENAGA MANUSIA', 'KAMPUS SANDAKAN'],
        mainTitle: String(rawJson.mainTitle || 'UJIAN AMALI').trim(),
        assessmentTypes: ['UJIAN AMALI', 'LAPORAN', 'PERSEMBAHAN', 'MINI PROJEK'],
        activeAssessmentType,
        bilangan: String(rawJson.bilangan || '1 / 2').trim(),
        programCodeName: String(rawJson.programCodeName || '').trim(),
        courseCodeName: String(rawJson.courseCodeName || '').trim(),
        moduleCodeName: moduleLabel,
        semester: String(rawJson.semester || '').trim(),
        tahap: String(rawJson.tahap || '3').trim(),
        workActivities:
          Array.isArray(rawJson.workActivities) && rawJson.workActivities.length > 0
            ? rawJson.workActivities
                .map((a) => String(a).replace(/^\d+\.\s*/, '').trim())
                .filter(Boolean)
            : [],
        tempohMasa: String(rawJson.tempohMasa || '1 Jam / 30 Minit *').trim(),
        ppHeading: String(rawJson.ppHeading || 'DISEDIAKAN OLEH PP:').trim(),
        ppDate: String(rawJson.ppDate || '').trim(),
        ppdHeading: String(rawJson.ppdHeading || 'DISAHKAN OLEH PPD / KB / KJ:').trim(),
        ppdDate: String(rawJson.ppdDate || '').trim(),
        instructionsTitle: String(rawJson.instructionsTitle || 'Arahan kepada calon:').trim(),
        candidateInstructions:
          Array.isArray(rawJson.candidateInstructions) &&
          rawJson.candidateInstructions.length > 0
            ? rawJson.candidateInstructions
                .map((c) => String(c).replace(/^\d+\.\s*/, '').trim())
                .filter(Boolean)
            : [
                'Tuliskan nama dan nombor kad pengenalan calon pada ruangan yang disediakan.',
                'Calon tidak dibenarkan membuka kertas soalan sehingga dibenarkan.',
                'Calon hendaklah menjawab semua soalan.',
                'Dilarang membawa nota dan sebarang bahan rujukan kecuali yang dibenarkan.',
                'Dilarang meniru semasa penilaian dan',
                'Dilarang membawa keluar kertas soalan dari bilik peperiksaan.',
              ],
        logoUrl: logoUrl || '/assets/cover-default/jata_negara.jpg',
        ppSignatureUrl: ppSignatureUrl || '',
        ppdSignatureUrl: ppdSignatureUrl || '',
        createdAt: new Date().toISOString(),
      };

      res.json({ coverPage });
    } catch (err: any) {
      console.error('Error parsing cover page:', err);
      const status = typeof err?.status === 'number' ? err.status : 500;
      const message =
        err?.message || 'Gagal membaca dan memproses fail muka depan yang dimuat naik.';
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
    }
  });

  const httpServer = http.createServer(app);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server PKK running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
