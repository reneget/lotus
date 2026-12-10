import { X } from "lucide-react";
import { useAppDispatch, useAppSelector } from "../store";
import { setShortcutsOpen } from "../store/ui";
import { SHORTCUT_GROUPS } from "../const";

export function ShortcutsModal() {
  const open = useAppSelector((s) => s.ui.shortcutsOpen);
  const dispatch = useAppDispatch();
  if (!open) return null;

  const close = () => dispatch(setShortcutsOpen(false));

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm"
      onMouseDown={close}
      role="presentation"
    >
      <div
        className="w-full max-w-3xl animate-slide-up overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard shortcuts"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div>
            <div className="micro">Lotus / reference</div>
            <h2 className="mt-1 font-display text-xl tracking-[0.14em]">
              KEYBOARD SHORTCUTS
            </h2>
          </div>
          <button className="icon-btn" onClick={close} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="grid gap-6 p-5 sm:grid-cols-2 lg:grid-cols-3">
          {SHORTCUT_GROUPS.map((group) => (
            <section key={group.title}>
              <h3 className="micro-fg mb-3">{group.title}</h3>
              <ul className="space-y-2">
                {group.items.map((item) => (
                  <li
                    key={item.action}
                    className="flex items-start justify-between gap-3 border-b border-line/60 pb-2"
                  >
                    <span className="text-[12px] leading-snug text-muted">
                      {item.action}
                    </span>
                    <span className="flex shrink-0 gap-1">
                      {item.keys.map((k) => (
                        <span key={k} className="kbd">
                          {k}
                        </span>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <div className="border-t border-line px-5 py-3 text-[10px] text-dim">
          Tip: press <span className="kbd">⌘K</span> / <span className="kbd">Ctrl K</span>{" "}
          anywhere to open the command palette.
        </div>
      </div>
    </div>
  );
}
