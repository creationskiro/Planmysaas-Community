// DOCX export — converts a document (sections + markdown content) into a
// polished .docx file that matches the on-screen A4 layout. Client-side only.
import {
  Document, Packer, Paragraph, HeadingLevel, TextRun, Table, TableRow, TableCell,
  WidthType, BorderStyle, AlignmentType, PageOrientation, LevelFormat, ShadingType,
  Footer, PageNumber,
} from "docx"

const ORANGE = "FF7A00"
const BORDER = "E4E4E7"
const FG = "111827"
const SUB = "6B7280"
const MUTED_BG = "F9FAFB"

function run(text: string, opts: { bold?: boolean; italic?: boolean; color?: string; font?: string; size?: number } = {}) {
  return new TextRun({
    text, bold: opts.bold, italics: opts.italic, color: opts.color ?? FG,
    font: opts.font ?? "Inter", size: opts.size ?? 22, // half-points (22 = 11pt)
  })
}

// Parse inline **bold** and `code` into TextRuns
function inlineRuns(text: string): TextRun[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return parts.filter(p => p !== "").map((p) => {
    if (p.startsWith("**") && p.endsWith("**")) return run(p.slice(2, -2), { bold: true, color: "0F172A" })
    if (p.startsWith("`") && p.endsWith("`")) return run(p.slice(1, -1), { font: "Consolas", size: 20, color: "C2410C" })
    return run(p)
  })
}

function para(text: string): Paragraph {
  return new Paragraph({
    children: inlineRuns(text),
    spacing: { after: 140, line: 320 }, // 1.33x line height
  })
}

function heading(text: string, level: 1 | 2 | 3): Paragraph {
  const sizes = { 1: 36, 2: 28, 3: 24 } // 18pt / 14pt / 12pt
  return new Paragraph({
    children: [new TextRun({ text, bold: true, color: FG, size: sizes[level], font: "Inter" })],
    heading: level === 1 ? HeadingLevel.HEADING_1 : level === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3,
    spacing: { before: level === 1 ? 360 : level === 2 ? 280 : 200, after: 120 },
    keepNext: true,
  })
}

function bulletItem(text: string): Paragraph {
  return new Paragraph({ children: inlineRuns(text), bullet: { level: 0 }, spacing: { after: 80, line: 300 } })
}

function numberedItem(text: string): Paragraph {
  return new Paragraph({ children: inlineRuns(text), numbering: { reference: "numList", level: 0 }, spacing: { after: 80, line: 300 } })
}

function blockquote(text: string): Paragraph {
  return new Paragraph({
    children: inlineRuns(text),
    shading: { type: ShadingType.CLEAR, color: "auto", fill: "FFF7ED" },
    border: { left: { style: BorderStyle.SINGLE, size: 24, color: ORANGE, space: 8 } },
    indent: { left: 240 },
    spacing: { before: 140, after: 140, line: 300 },
  })
}

function codeBlock(text: string): Paragraph {
  return new Paragraph({
    children: [new TextRun({ text, font: "Consolas", size: 20, color: "1E293B" })],
    shading: { type: ShadingType.CLEAR, color: "auto", fill: "F8FAFC" },
    border: {
      top:    { style: BorderStyle.SINGLE, size: 4, color: BORDER },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: BORDER },
      left:   { style: BorderStyle.SINGLE, size: 4, color: BORDER },
      right:  { style: BorderStyle.SINGLE, size: 4, color: BORDER },
    },
    spacing: { before: 140, after: 140, line: 280 },
  })
}

function markdownTable(lines: string[]): Table {
  const parseRow = (s: string) => s.trim().slice(1, -1).split("|").map(c => c.trim())
  const header = parseRow(lines[0])
  const rows = lines.slice(2).map(parseRow)
  const cellBorder = { style: BorderStyle.SINGLE, size: 4, color: BORDER }
  const borders = { top: cellBorder, bottom: cellBorder, left: cellBorder, right: cellBorder }
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: header.map((h) => new TableCell({
          children: [new Paragraph({ children: [new TextRun({ text: h, bold: true, size: 18, color: FG, font: "Inter", allCaps: true })] })],
          shading: { type: ShadingType.CLEAR, color: "auto", fill: MUTED_BG },
          borders,
          margins: { top: 120, bottom: 120, left: 140, right: 140 },
        })),
      }),
      ...rows.map(r => new TableRow({
        children: r.map((c) => new TableCell({
          children: [new Paragraph({ children: inlineRuns(c), spacing: { line: 280 } })],
          borders,
          margins: { top: 100, bottom: 100, left: 140, right: 140 },
        })),
      })),
    ],
  })
}

// Core section renderer — converts markdown content into docx Paragraphs/Tables
function renderSection(content: string): (Paragraph | Table)[] {
  const out: (Paragraph | Table)[] = []
  const lines = content.split("\n")
  let i = 0
  while (i < lines.length) {
    const t = lines[i].trim()
    if (!t) { out.push(new Paragraph({ spacing: { after: 80 } })); i++; continue }

    // Fenced code / mermaid / chart — render as code block (no rendering in DOCX)
    if (t.startsWith("```")) {
      const codeLines: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith("```")) { codeLines.push(lines[i]); i++ }
      if (i < lines.length) i++
      out.push(codeBlock(codeLines.join("\n")))
      continue
    }

    // Markdown table
    if (t.startsWith("|") && t.endsWith("|") && i + 1 < lines.length && /^\|[\s\-:|]+\|$/.test(lines[i + 1].trim())) {
      const tableLines: string[] = []
      while (i < lines.length && lines[i].trim().startsWith("|") && lines[i].trim().endsWith("|")) {
        tableLines.push(lines[i]); i++
      }
      out.push(markdownTable(tableLines))
      out.push(new Paragraph({ spacing: { after: 60 } }))
      continue
    }

    // Blockquote
    if (t.startsWith("> ")) {
      const qs: string[] = []
      while (i < lines.length && lines[i].trim().startsWith("> ")) { qs.push(lines[i].trim().slice(2)); i++ }
      out.push(blockquote(qs.join(" ")))
      continue
    }

    // Headers
    if (t.startsWith("### ")) { out.push(heading(t.slice(4), 3)); i++; continue }
    if (t.startsWith("## "))  { out.push(heading(t.slice(3), 2)); i++; continue }
    if (t.startsWith("# "))   { out.push(heading(t.slice(2), 1)); i++; continue }

    // Bullets
    if (t.startsWith("- ") || t.startsWith("• ")) {
      while (i < lines.length && (lines[i].trim().startsWith("- ") || lines[i].trim().startsWith("• "))) {
        out.push(bulletItem(lines[i].trim().replace(/^[-•] /, "")))
        i++
      }
      continue
    }

    // Numbered list
    if (/^\d+\.\s/.test(t)) {
      while (i < lines.length && /^\d+\.\s/.test(lines[i].trim())) {
        out.push(numberedItem(lines[i].trim().replace(/^\d+\.\s/, "")))
        i++
      }
      continue
    }

    // Horizontal rule
    if (t === "---" || t === "***") {
      out.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: BORDER, space: 1 } }, spacing: { before: 160, after: 160 } }))
      i++; continue
    }

    // Plain paragraph
    out.push(para(t))
    i++
  }
  return out
}

export async function exportDocToDocx(doc: any): Promise<Blob> {
  const dateStr = new Date(doc.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })

  // Cover block
  const cover: Paragraph[] = [
    new Paragraph({
      children: [new TextRun({ text: "▌ ", color: ORANGE, size: 40, bold: true })],
      spacing: { after: 120 },
    }),
    new Paragraph({
      children: [new TextRun({ text: (doc.typeLabel ?? doc.type ?? "DOCUMENT").toString().toUpperCase(), size: 18, bold: true, color: SUB, font: "Inter" })],
      spacing: { after: 100 },
    }),
    new Paragraph({
      children: [new TextRun({ text: doc.title ?? "Document", size: 44, bold: true, color: FG, font: "Inter" })],
      spacing: { after: 100 },
    }),
    new Paragraph({
      children: [new TextRun({ text: `Generated ${dateStr}  ·  ${doc.versionTag ?? "v1"}  ·  ${doc.sections?.length ?? 0} sections`, size: 20, color: SUB, font: "Inter" })],
      border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: FG, space: 4 } },
      spacing: { after: 420 },
    }),
  ]

  // Section body
  const body: (Paragraph | Table)[] = []
  ;(doc.sections ?? []).forEach((s: any, si: number) => {
    const num = String(si + 1).padStart(2, "0")
    body.push(new Paragraph({
      children: [
        new TextRun({ text: num + "   ", bold: true, color: ORANGE, size: 24, font: "Inter" }),
        new TextRun({ text: s.title ?? `Section ${si + 1}`, bold: true, color: FG, size: 28, font: "Inter" }),
      ],
      heading: HeadingLevel.HEADING_2,
      spacing: { before: si === 0 ? 0 : 400, after: 200 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: BORDER, space: 6 } },
      keepNext: true,
    }))
    body.push(...renderSection(s.content ?? ""))
  })

  const document = new Document({
    creator: "Plan My SaaS",
    title: doc.title,
    description: doc.type,
    styles: {
      default: {
        document: { run: { font: "Inter", size: 22, color: FG } },
      },
    },
    numbering: {
      config: [{
        reference: "numList",
        levels: [{
          level: 0, format: LevelFormat.DECIMAL, text: "%1.",
          alignment: AlignmentType.START,
          style: { paragraph: { indent: { left: 360, hanging: 260 } } },
        }],
      }],
    },
    sections: [{
      properties: {
        page: {
          size: { orientation: PageOrientation.PORTRAIT },
          margin: { top: 1000, right: 1000, bottom: 1200, left: 1000 },
        },
      },
      footers: {
        default: new Footer({
          children: [new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({ text: (doc.title ?? "Document") + "  ·  Page ", size: 16, color: SUB, font: "Inter" }),
              new TextRun({ children: [PageNumber.CURRENT], size: 16, color: SUB, font: "Inter" }),
              new TextRun({ text: " / ", size: 16, color: SUB, font: "Inter" }),
              new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, color: SUB, font: "Inter" }),
            ],
          })],
        }),
      },
      children: [...cover, ...body],
    }],
  })

  return await Packer.toBlob(document)
}

export function downloadDocx(doc: any) {
  return exportDocToDocx(doc).then((blob) => {
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `${(doc.title ?? "document").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.docx`
    a.click()
    URL.revokeObjectURL(url)
  })
}
