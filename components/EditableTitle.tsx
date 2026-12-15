"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Pencil, X } from "lucide-react";
import styles from "./EditableTitle.module.css";

// 就地编辑标题：hover 时旁边出现铅笔 icon，点击后原地改文字（不换输入框、样式不变）。
// 编辑时旁边出现「确认 / 取消」按钮，点确认才落库（内容变化且非空），点取消/Esc/失焦 恢复原值不提交。
export function EditableTitle({
  value,
  onSave,
  className,
}: {
  value: string;
  onSave: (next: string) => void;
  className?: string;
}) {
  const [editing, setEditing] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);

  // 非编辑态时，保证 DOM 里的文本与外部 value 一致（外部更新时同步）
  useEffect(() => {
    if (!editing && ref.current && ref.current.textContent !== value) {
      ref.current.textContent = value;
    }
  }, [value, editing]);

  function startEditing() {
    setEditing(true);
    // 聚焦并把光标移到末尾
    requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    });
  }

  function commit() {
    const text = (ref.current?.textContent ?? "").trim();
    setEditing(false);
    // 空值或没变化就不写回
    if (text && text !== value) onSave(text);
    else if (ref.current) ref.current.textContent = value;
  }

  function cancel() {
    if (ref.current) ref.current.textContent = value;
    setEditing(false);
  }

  return (
    <span className={styles.wrap} onClick={editing ? undefined : startEditing}>
      <span
        ref={ref}
        className={[styles.title, editing && styles.editing, className].filter(Boolean).join(" ")}
        contentEditable={editing}
        suppressContentEditableWarning
        spellCheck={false}
        role="textbox"
        aria-label="标题，点击编辑"
        title="点击编辑标题"
        onBlur={editing ? cancel : undefined}
        onKeyDown={
          editing
            ? (e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commit();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  cancel();
                }
              }
            : undefined
        }
      >
        {value}
      </span>
      {editing ? (
        <>
          <button
            type="button"
            className={styles.confirm}
            aria-label="确认"
            title="确认"
            // 用 onMouseDown 抢在 title 的 blur 之前触发，避免点击被吞掉
            onMouseDown={(e) => {
              e.preventDefault();
              commit();
            }}
          >
            <Check size={15} />
          </button>
          <button
            type="button"
            className={styles.cancel}
            aria-label="取消"
            title="取消"
            onMouseDown={(e) => {
              e.preventDefault();
              cancel();
            }}
          >
            <X size={15} />
          </button>
        </>
      ) : (
        <span className={styles.pencil} aria-hidden>
          <Pencil size={15} />
        </span>
      )}
    </span>
  );
}
