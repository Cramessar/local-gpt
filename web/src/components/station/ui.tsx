import { useEffect, useRef, type ReactNode } from "react";
import { Archive, FileText, Sparkles, X } from "lucide-react";
import { recipes } from "../../lib/station/logic.mjs";
import type { Recipe } from "../../lib/station/types";
const recipeIcon = { archive: Archive, orders: FileText, briefing: Sparkles };
export function readable(value: string) {
  return value.replaceAll("_", " ");
}
export function stamp(value: string) {
  return new Date(value).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
export function Mark({ size = "" }: { size?: string }) {
  return (
    <span className={`station-mark ${size}`} aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}
export function RecipeIcon({
  recipe,
  small = false,
}: {
  recipe: Recipe;
  small?: boolean;
}) {
  const Icon = recipeIcon[recipe];
  return (
    <span
      className={`st-recipe-icon ${recipes[recipe].color} ${small ? "small" : ""}`}
    >
      <Icon size={small ? 18 : 24} strokeWidth={1.7} />
    </span>
  );
}
export function Status({ value }: { value: string }) {
  return (
    <span className={`st-status ${value}`}>
      <i />
      {value === "needs_review" ? "Needs review" : readable(value)}
    </span>
  );
}
export function Modal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      className={`station st-modal ${wide ? "wide" : ""}`}
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="st-modal-head">
        <h2>{title}</h2>
        <button className="st-icon" aria-label="Close dialog" onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Empty({
  title,
  detail,
  action,
}: {
  title: string;
  detail: string;
  action?: ReactNode;
}) {
  return (
    <div className="st-empty">
      <Mark />
      <h3>{title}</h3>
      <p>{detail}</p>
      {action}
    </div>
  );
}
