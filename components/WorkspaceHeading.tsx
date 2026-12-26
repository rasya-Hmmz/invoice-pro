import type { ReactNode } from 'react';

type Props = { title: string; section: string; description?: string; children?: ReactNode; actions?: ReactNode; actionsClassName?: string };

export default function WorkspaceHeading({ title, section, description, children, actions, actionsClassName }: Props) {
  return <header className="workspace-heading" aria-labelledby="workspace-page-title">
    <div className="workspace-heading-copy">
      <p className="workspace-kicker">{section}</p>
      <h1 id="workspace-page-title">{title}</h1>
      {description && <p className="workspace-description">{description}</p>}
      {children}
    </div>
    {actions && <div className={`document-actions workspace-heading-actions${actionsClassName ? ` ${actionsClassName}` : ''}`}>{actions}</div>}
  </header>;
}
