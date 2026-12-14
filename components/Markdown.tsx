"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkBreaks from "remark-breaks";
import styles from "./Markdown.module.css";

function unescapeNewlines(text: string): string {
  return text?.replace(/\\n/g, "\n");
}

const isItem = (line: string) => /^[ \t]*(?:[-*+]|\d+[.)])\s+\S/.test(line);

// 把模型输出里的换行规范化，让 Markdown 能正确识别段落和列表：
// - 列表项前后补空行，防止被 gfm 并进上一段（lazy continuation）；
// - 多余空行折叠成单个空行（避免空白太多）；
// - 剩下单个换行由 remark-breaks 渲染成 <br>，保留正常分行。
function normalizeNewlines(text: string): string {
  const lines = text?.split("\n") ?? [];
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // 列表块的边界（上一行是文字/这一行是列表项，或反之）补一个空行。
    if (out.length && isItem(line) !== isItem(lines[i - 1]) && line.trim() && lines[i - 1].trim()) {
      out.push("");
    }
    out.push(line);
  }
  return out.join("\n").replace(/\n{2,}/g, "\n\n");
}

export function Markdown({ children }: { children: string }) {
  return (
    <div className={styles.root}>
      <ReactMarkdown remarkPlugins={[remarkGfm, remarkBreaks]}>
        {normalizeNewlines(unescapeNewlines(children))}
      </ReactMarkdown>
    </div>
  );
}
