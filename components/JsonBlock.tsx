import { useState } from "react";
import { Check, Copy, Sparkles } from "lucide-react";
import styles from "./JsonBlock.module.css";

export function JsonBlock({ data, onApply }: { data: unknown; onApply?: () => void }) {
  const [copied, setCopied] = useState(false);
  const json = JSON.stringify(data, null, 2);

  function handleCopy() {
    navigator.clipboard.writeText(json).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <div className={styles.jsonBlockWrapper}>
      <div className={styles.jsonBlockActions}>
        <button type="button" className={styles.jsonBlockCopy} onClick={handleCopy} title="复制">
          {copied ? <Check size={14} /> : <Copy size={14} />}
        </button>
        {onApply ? (
          <button
            type="button"
            className={styles.jsonBlockApply}
            onClick={onApply}
            title="一键应用：在 Workspace 中结构化展示该结果"
          >
            <Sparkles size={14} />
            <span>应用</span>
          </button>
        ) : null}
      </div>
      <pre className={styles.jsonBlock}>{json}</pre>
    </div>
  );
}
