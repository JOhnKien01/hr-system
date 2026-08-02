import "../styles/pages/BackupRecovery.css";
import { RotateCw, Trash2 } from "lucide-react";
import { Helmet } from "react-helmet-async";

export default function BackupRecoveryPage() {

  const backups = [
    {
      id:"001",
      creator:"Admin",
      size:"1.3mb",
      status:"Completed"
    }
  ];

  return (
    <>
      <Helmet>
        <title>Backup and Recovery | DOTr Human Resource Information System</title>
      </Helmet>
    <div className="page-shell">

      <h2 className="page-title">Backup & Recovery</h2>

      <p className="page-description">
        Create, restore and manage system backups.
      </p>

      <div className="backup-grid">

        <div className="backup-card">

          <div className="backup-header">

            <h3>Backups</h3>

            <button>
              <RotateCw size={18}/>
            </button>

          </div>

          <table>

            <thead>
              <tr>
                <th>ID</th>
                <th>Created By</th>
                <th>Size</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>

            <tbody>

              {backups.map((backup)=>(

                <tr key={backup.id}>
                  <td>{backup.id}</td>
                  <td>{backup.creator}</td>
                  <td>{backup.size}</td>
                  <td>{backup.status}</td>
                  <td>

                    <button>
                      <Trash2 size={16}/>
                    </button>

                  </td>
                </tr>

              ))}

            </tbody>

          </table>

        </div>

        <div className="backup-card">

          <div className="backup-header">
            <h3>Restore Logs</h3>
          </div>

          <table>

            <thead>
              <tr>
                <th>ID</th>
                <th>Backup</th>
                <th>Date</th>
                <th>Type</th>
                <th>Success</th>
              </tr>
            </thead>

            <tbody>

              <tr>
                <td colSpan="5" className="empty">
                  No restore logs available.
                </td>
              </tr>

            </tbody>

          </table>

        </div>

      </div>

    </div>
    </>
  );
}