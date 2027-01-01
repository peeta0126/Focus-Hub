import type { ReactNode } from "react";

/** Top of every page except the dashboard: the theme's colored band with its character looking over the edge. */
export function PageHeading({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return <div className="page-heading">
    <div className="page-heading-copy">{typeof title === "string" ? <h1>{title}</h1> : title}{children && <p>{children}</p>}</div>
    <span className="mascot page-mascot" aria-hidden="true" /><span className="mascot page-mascot paws" aria-hidden="true" />
  </div>;
}
