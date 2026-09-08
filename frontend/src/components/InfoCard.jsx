export default function InfoCard({ title, children, className = "" }) {
  return (
    <div className={`info-card ${className}`.trim()}>

      <div className="info-card-header">
        <h3>{title}</h3>
      </div>

      <div className="info-card-body">
        {children}
      </div>

    </div>
  );
}