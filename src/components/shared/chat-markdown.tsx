"use client"

import React from "react"

export function ChatMarkdown({ text, className }: { text: string; className?: string }) {
  if (!text) return null
  return (
    <div className={`chat-markdown ${className || ""}`} style={{ color: "inherit", wordBreak: "break-word" }}>
      {parseMarkdown(text)}
    </div>
  )
}

function parseMarkdown(raw: string): React.ReactNode[] {
  const segments: Array<{ type: "code" | "prose"; value: string; lang?: string }> = []
  const fenceRe = /```(\w+)?\n([\s\S]*?)```/g
  let last = 0
  let m: RegExpExecArray | null

  while ((m = fenceRe.exec(raw)) !== null) {
    if (m.index > last) segments.push({ type: "prose", value: raw.slice(last, m.index) })
    segments.push({ type: "code", value: m[2], lang: m[1] })
    last = m.index + m[0].length
  }
  if (last < raw.length) segments.push({ type: "prose", value: raw.slice(last) })

  const output: React.ReactNode[] = []

  segments.forEach((seg, sIdx) => {
    if (seg.type === "code") {
      output.push(<CodeBlock key={`c-${sIdx}`} code={seg.value} lang={seg.lang} />)
      return
    }

    const lines = seg.value.split(/\r?\n/)
    let i = 0

    while (i < lines.length) {
      const line = lines[i]
      const trimmed = line.trim()

      if (!trimmed) { i++; continue }

      // Divider: --- or ***
      if (/^(?:---|\*\*\*|___)\s*$/.test(trimmed)) {
        output.push(<hr key={`hr-${sIdx}-${i}`} style={{ border: 0, borderTop: "1px solid rgba(125,125,125,0.25)", margin: "14px 0" }} />)
        i++; continue
      }

      // Headings: #, ##, ###, ####, #####
      const head = line.match(/^(#{1,6})\s+(.+)$/)
      if (head) {
        const lv = head[1].length
        const sz: Record<number, number> = { 1: 17, 2: 15.5, 3: 14, 4: 13, 5: 12.5, 6: 12 }
        output.push(
          <div key={`h-${sIdx}-${i}`} style={{ fontSize: sz[lv] ?? 13, fontWeight: 700, color: "inherit", margin: lv <= 2 ? "14px 0 6px" : "10px 0 4px", lineHeight: 1.35 }}>
            <Inline text={head[2]} />
          </div>
        )
        i++; continue
      }

      // Blockquotes: > quote
      if (/^\s*>\s?/.test(line)) {
        const qLines: string[] = []
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          qLines.push(lines[i].replace(/^\s*>\s?/, ""))
          i++
        }
        output.push(
          <blockquote key={`q-${sIdx}-${i}`} style={{ margin: "8px 0", padding: "6px 12px", borderLeft: "3px solid #FF7A00", backgroundColor: "rgba(255,122,0,0.08)", borderRadius: "0 6px 6px 0", fontSize: 13, lineHeight: 1.5 }}>
            {qLines.map((ql, qi) => <div key={qi}><Inline text={ql} /></div>)}
          </blockquote>
        )
        continue
      }

      // Bullet lists (- , * , • )
      if (/^\s*(?:[-*•])\s+/.test(line)) {
        const items: Array<{ indent: boolean; text: string }> = []
        while (i < lines.length && /^\s*(?:[-*•])\s+/.test(lines[i])) {
          items.push({ indent: (lines[i].match(/^\s*/)?.[0].length || 0) >= 2, text: lines[i].replace(/^\s*[-*•]\s+/, "") })
          i++
        }
        output.push(
          <ul key={`ul-${sIdx}-${i}`} style={{ margin: "6px 0", paddingLeft: 20, fontSize: 13 }}>
            {items.map((it, li) => (
              <li key={li} style={{ marginBottom: 4, lineHeight: 1.55, paddingLeft: it.indent ? 12 : 0, listStyleType: it.indent ? "circle" : "disc" }}>
                <Inline text={it.text} />
              </li>
            ))}
          </ul>
        )
        continue
      }

      // Numbered / Lettered lists (1. , 1) , A. , a. )
      if (/^\s*(?:\d+|[a-zA-Z])[\.\)]\s+/.test(line)) {
        const items: string[] = []
        while (i < lines.length && /^\s*(?:\d+|[a-zA-Z])[\.\)]\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*(?:\d+|[a-zA-Z])[\.\)]\s+/, ""))
          i++
        }
        output.push(
          <ol key={`ol-${sIdx}-${i}`} style={{ margin: "6px 0", paddingLeft: 22, fontSize: 13 }}>
            {items.map((it, li) => (
              <li key={li} style={{ marginBottom: 4, lineHeight: 1.55 }}>
                <Inline text={it} />
              </li>
            ))}
          </ol>
        )
        continue
      }

      // Standard Paragraph
      const pLines: string[] = []
      while (
        i < lines.length && lines[i].trim().length > 0 &&
        !/^(#{1,6})\s+/.test(lines[i]) && !/^(?:---|\*\*\*|___)\s*$/.test(lines[i].trim()) &&
        !/^\s*>\s?/.test(lines[i]) && !/^\s*(?:[-*•])\s+/.test(lines[i]) &&
        !/^\s*(?:\d+|[a-zA-Z])[\.\)]\s+/.test(lines[i])
      ) {
        pLines.push(lines[i]); i++
      }

      output.push(
        <p key={`p-${sIdx}-${i}`} style={{ margin: "6px 0", lineHeight: 1.6, fontSize: 13 }}>
          {pLines.map((pl, pi) => (
            <React.Fragment key={pi}>
              {pi > 0 && <br />}
              <Inline text={pl} />
            </React.Fragment>
          ))}
        </p>
      )
    }
  })

  return output
}

function CodeBlock({ code, lang }: { code: string; lang?: string }) {
  return (
    <pre style={{ margin: "8px 0", padding: "10px 14px", backgroundColor: "rgba(0,0,0,0.3)", border: "1px solid rgba(125,125,125,0.25)", borderRadius: 8, fontSize: 12, fontFamily: "ui-monospace, SFMono-Regular, monospace", overflowX: "auto", lineHeight: 1.5 }}>
      {lang && <span style={{ display: "block", fontSize: 10, fontWeight: 700, opacity: 0.6, letterSpacing: "0.05em", textTransform: "uppercase", marginBottom: 4 }}>{lang}</span>}
      <code style={{ background: "transparent", border: "none", padding: 0, color: "inherit" }}>{code}</code>
    </pre>
  )
}

type InlineToken = {
  kind: "text" | "bold" | "italic" | "bold-italic" | "strike" | "code" | "link"
  value: string
  href?: string
}

function Inline({ text }: { text: string }) {
  const tokens: InlineToken[] = []
  let rest = text

  while (rest.length > 0) {
    // 1. Code: `...`
    const code = rest.match(/^`([^`]+)`/)
    if (code) {
      tokens.push({ kind: "code", value: code[1] })
      rest = rest.slice(code[0].length)
      continue
    }

    // 2. Bold + Italic: ***text*** or ___text___
    const boldItalic = rest.match(/^(?:\*\*\*([\s\S]+?)\*\*\*|___([\s\S]+?)___)/)
    if (boldItalic) {
      const val = boldItalic[1] || boldItalic[2]
      tokens.push({ kind: "bold-italic", value: val })
      rest = rest.slice(boldItalic[0].length)
      continue
    }

    // 3. Bold: **text** or __text__
    const bold = rest.match(/^(?:\*\*([\s\S]+?)\*\*|__([\s\S]+?)__)/)
    if (bold) {
      const val = bold[1] || bold[2]
      tokens.push({ kind: "bold", value: val })
      rest = rest.slice(bold[0].length)
      continue
    }

    // 4. Strikethrough: ~~text~~
    const strike = rest.match(/^~~([\s\S]+?)~~/)
    if (strike) {
      tokens.push({ kind: "strike", value: strike[1] })
      rest = rest.slice(strike[0].length)
      continue
    }

    // 5. Italic: *text* or _text_
    const italic = rest.match(/^(?:\*([^\*\n]+?)\*|_([^\_\n]+?)_)/)
    if (italic) {
      const val = italic[1] || italic[2]
      tokens.push({ kind: "italic", value: val })
      rest = rest.slice(italic[0].length)
      continue
    }

    // 6. Link: [label](url)
    const link = rest.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\)/)
    if (link) {
      tokens.push({ kind: "link", href: link[2], value: link[1] })
      rest = rest.slice(link[0].length)
      continue
    }

    // 7. Bare URL
    const bare = rest.match(/^https?:\/\/\S+/)
    if (bare) {
      tokens.push({ kind: "link", href: bare[0], value: bare[0] })
      rest = rest.slice(bare[0].length)
      continue
    }

    // 8. HTML bold: <b> or <strong>
    const htmlBold = rest.match(/^<(?:b|strong)>([\s\S]+?)<\/(?:b|strong)>/i)
    if (htmlBold) {
      tokens.push({ kind: "bold", value: htmlBold[1] })
      rest = rest.slice(htmlBold[0].length)
      continue
    }

    // 9. HTML italic: <i> or <em>
    const htmlItalic = rest.match(/^<(?:i|em)>([\s\S]+?)<\/(?:i|em)>/i)
    if (htmlItalic) {
      tokens.push({ kind: "italic", value: htmlItalic[1] })
      rest = rest.slice(htmlItalic[0].length)
      continue
    }

    // 10. Delimiter search
    const nextIdx = rest.search(/`|\*{1,3}|_{1,3}|~~|\[[^\]]+\]\(|https?:\/\/|<(?:b|strong|i|em)>/i)
    if (nextIdx === -1) {
      tokens.push({ kind: "text", value: rest })
      break
    } else if (nextIdx === 0) {
      tokens.push({ kind: "text", value: rest[0] })
      rest = rest.slice(1)
    } else {
      tokens.push({ kind: "text", value: rest.slice(0, nextIdx) })
      rest = rest.slice(nextIdx)
    }
  }

  return (
    <>
      {tokens.map((t, i) => {
        if (t.kind === "text") return <React.Fragment key={i}>{t.value}</React.Fragment>
        if (t.kind === "bold-italic") {
          return (
            <strong key={i} style={{ fontWeight: 700, fontStyle: "italic", color: "inherit" }}>
              {t.value}
            </strong>
          )
        }
        if (t.kind === "bold") {
          return (
            <strong key={i} style={{ fontWeight: 700, color: "inherit" }}>
              {t.value}
            </strong>
          )
        }
        if (t.kind === "italic") {
          return (
            <em key={i} style={{ fontStyle: "italic", color: "inherit" }}>
              {t.value}
            </em>
          )
        }
        if (t.kind === "strike") {
          return (
            <del key={i} style={{ textDecoration: "line-through", opacity: 0.8, color: "inherit" }}>
              {t.value}
            </del>
          )
        }
        if (t.kind === "code") {
          return (
            <code
              key={i}
              style={{
                padding: "2px 6px",
                borderRadius: 4,
                backgroundColor: "rgba(125,125,125,0.18)",
                fontFamily: "ui-monospace, monospace",
                fontSize: "0.9em",
                color: "inherit",
              }}
            >
              {t.value}
            </code>
          )
        }
        const internal = t.href?.startsWith("/")
        return (
          <a
            key={i}
            href={t.href}
            target={internal ? undefined : "_blank"}
            rel={internal ? undefined : "noopener noreferrer"}
            style={{ color: "inherit", textDecoration: "underline", textUnderlineOffset: 3, fontWeight: 600 }}
          >
            {t.value}
          </a>
        )
      })}
    </>
  )
}

