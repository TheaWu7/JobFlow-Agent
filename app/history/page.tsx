"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Clock, FileClock, ThumbsDown, ThumbsUp, Trash2 } from "lucide-react";
import { deleteHistoryRecord, loadHistory, loadLocalHistory, sameHistory } from "@/lib/history";
import { loadFeedbacks, recordFeedback } from "@/lib/feedback";
import { applyArtifactToWorkspace } from "@/lib/workspaceState";
import type { HistoryRecord } from "@/types/agent";
import styles from "./history.module.css";
import { JsonBlock } from "@/components/JsonBlock";
import { ConfirmDialog } from "@/components/ConfirmDialog";

// 待确认的操作：删除某条记录，或对某条记录点赞/踩
type PendingConfirm =
  | { kind: "delete"; record: HistoryRecord }
  | { kind: "feedback"; record: HistoryRecord; rating: "good" | "bad" };

export default function HistoryPage() {
  const router = useRouter();
  const [records, setRecords] = useState<HistoryRecord[]>([]);
  // artifactId → rating 的反馈映射
  const [feedbacks, setFeedbacks] = useState<Record<string, "good" | "bad">>({});
  // 待确认的操作；为 null 时弹窗关闭
  const [pending, setPending] = useState<PendingConfirm | null>(null);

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

  function submitFeedback(record: HistoryRecord, rating: "good" | "bad") {
    setFeedbacks((current) => ({ ...current, [record.id]: rating }));
    void recordFeedback(record.id, rating);
  }

  function handleApply(record: HistoryRecord) {
    // 把选中的结构化结果写回 Workspace 草稿，再跳转到 workspace 页做结构化展示
    applyArtifactToWorkspace(record.artifact, record.id);
    router.push("/workspace");
  }

  // 弹窗确认后的统一处理
  function handleConfirm() {
    if (!pending) return;
    if (pending.kind === "delete") {
      handleDelete(pending.record);
    } else {
      submitFeedback(pending.record, pending.rating);
    }
    setPending(null);
  }

  // 弹窗文案
  const confirmText =
    pending?.kind === "delete"
      ? {
          title: "删除记录",
          description: `「${pending.record.title}」删除后无法恢复，确定删除吗？`,
          confirmText: "删除",
          danger: true
        }
      : {
          title: "确认反馈",
          description: `确定对「${pending?.record.title}」标记为${
            pending?.rating === "good" ? "满意" : "不满意"
          }吗？`,
          confirmText: "确定",
          danger: false
        };

  return (
    <main className={styles.page}>
      <div className={styles.pageInner}>
        <div className={styles.header}>
          <div>
            <h1 className={styles.title}>History</h1>
            <p className={styles.subtitle}>最近的简历优化、面试准备和面试复盘记录</p>
          </div>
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
                            className={`${styles.feedbackButton} ${styles.feedbackGood}`}
                            aria-label="满意"
                            title="满意"
                            onClick={() => setPending({ kind: "feedback", record, rating: "good" })}
                          >
                            <ThumbsUp size={15} />
                          </button>
                          <button
                            type="button"
                            className={`${styles.feedbackButton} ${styles.feedbackBad}`}
                            aria-label="不满意"
                            title="不满意"
                            onClick={() => setPending({ kind: "feedback", record, rating: "bad" })}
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
                        onClick={() => setPending({ kind: "delete", record })}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                </div>
                <JsonBlock data={record.artifact} onApply={() => handleApply(record)} />
              </article>
            );
          })}
        </div>
      )}
      </div>

      <ConfirmDialog
        open={pending !== null}
        title={pending ? confirmText.title : ""}
        description={pending ? confirmText.description : undefined}
        confirmText={pending ? confirmText.confirmText : "确认"}
        danger={pending ? confirmText.danger : false}
        onConfirm={handleConfirm}
        onCancel={() => setPending(null)}
      />
    </main>
  );
}
