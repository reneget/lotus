import { Link, useSearchParams } from "react-router-dom";

import { LotusMark } from "../components/Logo";
import { SHORTCUT_GROUPS } from "../const";

export function Home() {
  const [searchParams] = useSearchParams();

  return (
    <div className="mx-auto flex min-h-full max-w-4xl flex-col justify-center px-6 py-12">
      <div className="flex items-center gap-4">
        <LotusMark className="h-11 w-11 shrink-0 text-gold" />
        <div>
          <h1 className="font-display text-4xl font-black leading-none tracking-[0.18em] text-fg">
            LOTUS
          </h1>
          <p className="mt-2 text-[12px] uppercase tracking-[0.18em] text-muted">
            Attack / Defence flow analyzer
          </p>
        </div>
      </div>

      <p className="mt-6 max-w-xl text-[13px] leading-relaxed text-muted">
        Pick a flow in the list, or press{" "}
        <span className="kbd">⌘K</span> to jump anywhere.{" "}
        <Link to={`/corrie?${searchParams}`} className="link">
          Open the graph
        </Link>{" "}
        to see how sessions connect.
      </p>

      <div className="mt-8 grid gap-x-10 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
        {SHORTCUT_GROUPS.map((group) => (
          <div key={group.title}>
            <div className="micro border-b border-line pb-2">{group.title}</div>
            <dl className="mt-2 space-y-1.5">
              {group.items.map((item) => (
                <div
                  key={item.action}
                  className="flex items-baseline justify-between gap-3"
                >
                  <dt className="text-[12px] leading-snug text-muted">
                    {item.action}
                  </dt>
                  <dd className="flex shrink-0 gap-1">
                    {item.keys.map((key) => (
                      <span key={key} className="kbd">
                        {key}
                      </span>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
    </div>
  );
}
