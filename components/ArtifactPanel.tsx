"use client";

import { memo } from "react";
import { AlertCircle, ClipboardList } from "lucide-react";
import type { Artifact, TaskType } from "@/types/agent";
import { taskLabel } from "@/lib/agent";
import { ResumeArtifactView } from "./artifact/ResumeArtifactView";
import { InterviewArtifactView } from "./artifact/InterviewArtifactView";
import { ReviewArtifactView } from "./artifact/ReviewArtifactView";
import { FeedbackBar } from "./FeedbackBar";
import styles from "./ArtifactPanel.module.css";

// 三个真实结果视图共用一个渲染入口，避免把 wrapper 重复写三遍
function renderArtifactView(artifact: Artifact, onRename?: (next: string) => void) {
  if (artifact.type === "resume") return <ResumeArtifactView artifact={artifact} onRename={onRename} />;
  if (artifact.type === "interview") return <InterviewArtifactView artifact={artifact} onRename={onRename} />;
  if (artifact.type === "review") return <ReviewArtifactView artifact={artifact} onRename={onRename} />;
  return null;
}

export const ArtifactPanel = memo(function ArtifactPanel({
  artifact,
  artifactId,
  onSelectTask,
  onRenameArtifact
}: {
  artifact: Artifact | null;
  artifactId?: string | null;
  onSelectTask?: (task: TaskType) => void;
  onRenameArtifact?: (next: string) => void;
}) {
  if (!artifact) {
    return (
      <section className={styles.emptyState}>
        <ClipboardList className={styles.emptyIcon} />
        <h2 className={styles.emptyTitle}>Artifact 结果面板</h2>
        <p className={styles.emptyText}>
          在左侧直接描述需求或粘贴 JD、简历、面试记录。Agent 会自动识别任务并在这里切换结构化结果。
        </p>
      </section>
    );
  }

  const feedback = artifactId ? <FeedbackBar artifactId={artifactId} /> : null;

  if (artifact.type === "resume" || artifact.type === "interview" || artifact.type === "review") {
    return (
      <div className={styles.artifactStack}>
        {renderArtifactView(artifact, onRenameArtifact)}
        {feedback}
      </div>
    );
  }

  if (artifact.type === "clarify") {
    const isError = artifact.title === "请求失败";
    return (
      <section className={styles.panel}>
        <div className={styles.panelHeader}>
          <AlertCircle className={isError ? styles.panelIconError : styles.panelIconWarn} />
          <h2 className={styles.panelTitle}>{artifact.title}</h2>
        </div>
        <p className={styles.panelMessage}>{artifact.nextQuestion}</p>
        {artifact.options?.length ? (
          <div className={styles.choiceRow}>
            {artifact.options.map((task) => (
              <button
                key={task}
                type="button"
                className={styles.choiceButton}
                onClick={() => onSelectTask?.(task)}
              >
                {taskLabel(task)}
              </button>
            ))}
          </div>
        ) : null}
        {!isError && !artifact.options?.length && (
          <div className={styles.tagRow}>
            {(artifact.missing ?? []).map((item) => (
              <span key={item} className={styles.tag}>
                {item}
              </span>
            ))}
            {(!artifact.missing || artifact.missing.length === 0) && (
              <span className={styles.tag}>
                请描述你的需求，例如：帮我优化简历、开始面试准备、复盘面试
              </span>
            )}
          </div>
        )}
      </section>
    );
  }

  // fallback
  const fallback = artifact as unknown as { title?: string };
  return (
    <section className={styles.panel}>
      <div className={styles.panelHeader}>
        <AlertCircle className={styles.panelIconError} />
        <h2 className={styles.panelTitle}>{fallback.title ?? "未知 Artifact"}</h2>
      </div>
      <p className={styles.panelMessage}>未知的 Artifact 类型，请刷新页面重试。</p>
    </section>
  );
});
