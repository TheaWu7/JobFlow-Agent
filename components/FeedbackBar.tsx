"use client";

import { useEffect, useState } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { loadFeedback, recordFeedback } from "@/lib/feedback";
import styles from "./ArtifactPanel.module.css";

// 结果面板底部的 👍/👎 反馈条。
// 点 👍/👎 只本地选中；点「提交」才把 rating + 可选原因一次性落库，然后整条隐藏。
export function FeedbackBar({ artifactId }: { artifactId: string }) {
  const [rating, setRating] = useState<"good" | "bad" | null>(null);
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [done, setDone] = useState(false);

  // 挂载 / 换 artifact 时读回：先 loading 隐藏（避免闪烁），读完再决定显示或隐藏
  useEffect(() => {
    setRating(null);
    setReason("");
    setLoading(true);
    setDone(false);

    let cancelled = false;
    void loadFeedback(artifactId).then((existing) => {
      if (cancelled) return;
      setDone(!!existing); // 有记录 → 隐藏；没记录 → 显示
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [artifactId]);

  function vote(next: "good" | "bad") {
    setRating(next); // 只本地选中，不落库
  }

  function submit() {
    if (!rating) return;
    const trimmed = reason.trim();
    // 提交时才一次性落库（rating + 可选原因），没填原因就不带 reason 字段
    void recordFeedback(artifactId, rating, trimmed || undefined);
    setDone(true); // 提交后整条隐藏
  }

  if (loading || done) return null;

  return (
    <div className={styles.feedbackBar}>
      <div className={styles.feedbackBarRow}>
        <span className={styles.feedbackLabel}>这个结果对你有帮助吗？</span>
        <button
          type="button"
          className={`${styles.feedbackButton} ${rating === "good" ? styles.feedbackButtonGood : ""}`}
          aria-label="满意"
          onClick={() => vote("good")}
        >
          <ThumbsUp size={16} />
          满意
        </button>
        <button
          type="button"
          className={`${styles.feedbackButton} ${rating === "bad" ? styles.feedbackButtonBad : ""}`}
          aria-label="不满意"
          onClick={() => vote("bad")}
        >
          <ThumbsDown size={16} />
          不满意
        </button>
      </div>

      {rating !== null && (
        <div className={styles.feedbackReasonRow}>
          <input
            className={styles.feedbackReasonInput}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="可以说说为什么（可选）"
          />
          <button type="button" className={styles.feedbackReasonSubmit} onClick={submit}>
            提交
          </button>
        </div>
      )}
    </div>
  );
}
