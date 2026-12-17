import { useLayoutEffect } from "react";

export function TableLoader({ label, error }: { label: string; error?: string }) {
  // Keep the first-paint cards mounted through session and route transitions.
  useLayoutEffect(() => {
    const loader = document.getElementById("table-loader")!;
    document.getElementById("loading-label")!.textContent = label + "…";
    loader.classList.toggle("is-finished", Boolean(error));
    return () => { loader.classList.add("is-finished"); };
  }, [label, error]);

  return error ? <div className="table-loader" role="alert">
    <span>{error}</span><a href="/">Back home</a>
  </div> : null;
}
