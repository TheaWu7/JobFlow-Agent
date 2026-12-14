"use client";

import { useEffect, useState } from "react";
import { Clock, FileClock, ThumbsDown, ThumbsUp, Trash2 } from "lucide-react";
import { clearHistory, deleteHistoryRecord, loadHistory, loadLocalHistory, sameHistory } from "@/lib/history";
import { loadFeedbacks, recordFeedback } from "@/lib/feedback";
import type { HistoryRecord } from "@/types/agent";
import styles from "./history.module.css";
import { JsonBlock } from "@/components/JsonBlock";

export default function HistoryPage() {
  const [records, setRecords] = useState<HistoryRecord[]>([]);
  // artifactId → rating 的反馈映射
  const [feedbacks, setFeedbacks] = useState<Record<string, "good" | "bad">>({});

  useEffect(() => {
    // 先用 localStorage 秒开（只在浏览器端，同步、无网络等待）
    setRecords(loadLocalHistory());

    const refresh = () => {
      loadHistory().then((fresh) => {
        setRecords((current) => (sameHistory(current, fresh) ? current : fresh));
      });
    };
    refresh();
    window.addEventListener("interviewflow-history-updated", refresh);
    return () => window.removeEventListener("interviewflow-history-updated", refresh);
  }, []);

  // 记录变化后，批量拉取这些记录的反馈（有反馈的才返回）
  useEffect(() => {
    const ids = records.map((r) => r.id);
    if (ids.length === 0) {
      setFeedbacks({});
      return;
    }
    let cancelled = false;
    void loadFeedbacks(ids).then((map) => {
      if (!cancelled) setFeedbacks(map);
    });
    return () => {
      cancelled = true;
    };
  }, [records]);

  function handleDelete(record: HistoryRecord) {
    // 从列表移除（乐观更新），再落库删除
    setRecords((current) => current.filter((r) => r.id !== record.id));
    void deleteHistoryRecord(record.id);
  }

  // 点赞/踩：二次确认后落库；已反馈的记录只显示图标，不再可点
  function handleFeedback(record: HistoryRecord, rating: "good" | "bad") {
    const label = rating === "good" ? "满意" : "不满意";
    if (!window.confirm(`确认对这条记录反馈「${label}」吗？`)) return;
    setFeedbacks((current) => ({ ...current, [record.id]: rating }));
    void recordFeedback(record.id, rating);
  }

  return (
    <main className={styles.page}>
      <div className={styles.pageInner}>
        <div className={styles.header}>
        <div>
          <h1 className={styles.title}>History</h1>
          <p className={styles.subtitle}>最近的 JD 解析、简历优化和面试复盘记录。</p>
        </div>
        <button
          className={styles.clearButton}
          type="button"
          onClick={() => {
            clearHistory();
            setRecords([]);
          }}
        >
          <Trash2 size={16} />
          清空
        </button>
      </div>

      {records.length === 0 ? (
        <section className={styles.emptyState}>
          <FileClock className={styles.emptyIcon} />
          <h2 className={styles.emptyTitle}>暂无历史记录</h2>
          <p className={styles.emptyText}>在 Workspace 完成一次 Agent 任务后，结构化结果会自动保存到这里。</p>
        </section>
      ) : (
        <div className={styles.list}>
          {records.map((record) => {
            const rating = feedbacks[record.id];
            return (
              <article key={record.id} className={styles.card}>
                <div className={styles.cardHeader}>
                  <div className={styles.cardMain}>
                    <h2 className={styles.cardTitle}>{record.title}</h2>
                    <p className={styles.cardSummary}>{record.summary}</p>
                  </div>
                  <div className={styles.cardMeta}>
                    <span className={styles.cardTime}>
                      <Clock size={14} />
                      {new Date(record.createdAt).toLocaleString("zh-CN")}
                    </span>
                    <div className={styles.cardActions}>
                      {rating ? (
                        <span
                          className={`${styles.feedbackIcon} ${rating === "good" ? styles.feedbackActiveGood : styles.feedbackActiveBad}`}
                          title={rating === "good" ? "满意" : "不满意"}
                        >
                          {rating === "good" ? <ThumbsUp size={15} /> : <ThumbsDown size={15} />}
                        </span>
                      ) : (
                        <>
                          <button
                            type="button"
                            className={styles.feedbackButton}
                            aria-label="满意"
                            title="满意"
                            onClick={() => handleFeedback(record, "good")}
                          >
                            <ThumbsUp size={15} />
                          </button>
                          <button
                            type="button"
                            className={styles.feedbackButton}
                            aria-label="不满意"
                            title="不满意"
                            onClick={() => handleFeedback(record, "bad")}
                          >
                            <ThumbsDown size={15} />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className={styles.deleteButton}
                        aria-label="删除记录"
                        title="删除记录"
                        onClick={() => {
                          if (window.confirm(`确定删除这条记录「${record.title}」吗？`)) {
                            handleDelete(record);
                          }
                        }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                </div>
                <JsonBlock data={record.artifact} />
              </article>
            );
          })}
        </div>
      )}
      </div>
    </main>
  );
}
