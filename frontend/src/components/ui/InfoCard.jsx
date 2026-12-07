export default function InfoCard({ title, children, className = "", actions }) {
  return (
    <div className={`info-card ${className}`.trim()}>

      <div className="info-card-header">
        <h3>{title}</h3>
        {actions && <div className="info-card-actions">{actions}</div>}
      </div>

      <div className="info-card-body">
        {children}
      </div>

    </div>
  );
}