'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import styles from './import-export.module.css';
import TagFilter from '@/components/members/tags/TagFilter';
import { Download, FolderOpen, Search, Upload } from 'lucide-react';
import { API_BASE } from '@/lib/apiBase';
import { useAuth } from '@/contexts/AuthContext';

type TabType = 'template' | 'export' | 'import';

export default function MemberImportExportPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabType>('template');
  // The full member export needs export_data (the server refuses it otherwise)
  const canExport = useAuth().hasPermission('export_data');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [filters, setFilters] = useState({
    search: '',
    gender: '',
    isRegistered: '',
    maritalStatus: '',
    memberMethod: '',
    memberStatus: 'active',
    minAge: '',
    maxAge: '',
    tagIds: [] as number[],
  });

  // Template Download
  const handleDownloadTemplate = async (format: 'csv' | 'excel') => {
    try {
      setLoading(true);
      setMessage(null);

      const token = localStorage.getItem('accessToken');
      const response = await fetch(
        `${API_BASE}/reports/members/import-template?format=${format}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      if (!response.ok) throw new Error('Eroare la descărcarea template-ului');

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `template-import-membri.${format === 'excel' ? 'xlsx' : 'csv'}`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      setMessage({ type: 'success', text: 'Template descărcat cu succes!' });
    } catch (error: any) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setLoading(false);
    }
  };

  // Enhanced Export
  const handleExport = async (format: 'csv' | 'excel') => {
    try {
      setLoading(true);
      setMessage(null);

      const params = new URLSearchParams();
      params.append('format', format);
      if (filters.search) params.append('search', filters.search);
      if (filters.gender) params.append('gender', filters.gender);
      if (filters.isRegistered) params.append('isRegistered', filters.isRegistered);
      if (filters.maritalStatus) params.append('maritalStatus', filters.maritalStatus);
      if (filters.memberMethod) params.append('memberMethod', filters.memberMethod);
      if (filters.memberStatus) params.append('memberStatus', filters.memberStatus);
      if (filters.minAge) params.append('minAge', filters.minAge);
      if (filters.maxAge) params.append('maxAge', filters.maxAge);
      if (filters.tagIds.length > 0) params.append('tags', filters.tagIds.join(','));

      const token = localStorage.getItem('accessToken');
      const response = await fetch(
        `${API_BASE}/reports/members/enhanced-export?${params.toString()}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      if (!response.ok) throw new Error('Eroare la exportul membrilor');

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `membri-export-complet-${new Date().toISOString().split('T')[0]}.${format === 'excel' ? 'xlsx' : 'csv'}`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      setMessage({ type: 'success', text: 'Export realizat cu succes!' });
    } catch (error: any) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setLoading(false);
    }
  };

  // Import
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewData, setPreviewData] = useState<any>(null);
  const [importing, setImporting] = useState(false);
  const [showErrorModal, setShowErrorModal] = useState(false);
  const [selectedRowErrors, setSelectedRowErrors] = useState<any[]>([]);
  const [showWarningsModal, setShowWarningsModal] = useState(false);
  const [selectedRowWarnings, setSelectedRowWarnings] = useState<string[]>([]);
  const [selectedRows, setSelectedRows] = useState<Set<number>>(new Set());
  const [currentPage, setCurrentPage] = useState(1);
  const rowsPerPage = 100;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      setPreviewData(null);
      setMessage(null);
      setSelectedRows(new Set());
      setCurrentPage(1);
    }
  };

  const handleSelectAll = (checked: boolean) => {
    if (!previewData?.preview) return;

    if (checked) {
      // Select all rows without errors
      const validRows = previewData.preview
        .filter((row: any) => !row.errors || row.errors.length === 0)
        .map((row: any) => row.rowNumber);
      setSelectedRows(new Set(validRows));
    } else {
      setSelectedRows(new Set());
    }
  };

  const handleSelectRow = (rowNumber: number, checked: boolean) => {
    const newSelected = new Set(selectedRows);
    if (checked) {
      newSelected.add(rowNumber);
    } else {
      newSelected.delete(rowNumber);
    }
    setSelectedRows(newSelected);
  };

  const handlePreview = async () => {
    if (!selectedFile) {
      setMessage({ type: 'error', text: 'Selectați un fișier CSV' });
      return;
    }

    try {
      setLoading(true);
      setMessage(null);

      const formData = new FormData();
      formData.append('file', selectedFile);

      const token = localStorage.getItem('accessToken');
      const response = await fetch(
        `${API_BASE}/import/members/preview`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        }
      );

      const result = await response.json();

      // Check if it's a header validation error (no preview data)
      if (!result.success && result.data.errors && result.data.errors.length > 0 && result.data.errors[0].row === 0) {
        // Header error - show specific message, no grid
        const errorMsg = result.data.errors[0].message;
        setMessage({ type: 'error', text: errorMsg });
        setPreviewData(null);
        return;
      }

      // Set preview data (even if there are row-level errors)
      setPreviewData(result.data);

      // Reset to first page
      setCurrentPage(1);

      // Auto-select all valid rows (without errors)
      if (result.data.preview) {
        const validRows = result.data.preview
          .filter((row: any) => !row.errors || row.errors.length === 0)
          .map((row: any) => row.rowNumber);
        setSelectedRows(new Set(validRows));
      }

      // Show appropriate message
      if (result.data.errors && result.data.errors.length > 0) {
        setMessage({
          type: 'error',
          text: `Găsite ${result.data.errors.length} erori de validare în ${result.data.skipped} rânduri. Verificați detaliile în tabel.`,
        });
      } else {
        setMessage({
          type: 'success',
          text: `Preview reușit: ${result.data.created} vor fi creați, ${result.data.updated} vor fi actualizați`,
        });
      }
    } catch (error: any) {
      setMessage({ type: 'error', text: error.message || 'Eroare la procesarea fișierului' });
      setPreviewData(null);
    } finally {
      setLoading(false);
    }
  };

  const handleExecuteImport = async () => {
    if (!selectedFile) {
      setMessage({ type: 'error', text: 'Selectați un fișier CSV' });
      return;
    }

    if (selectedRows.size === 0) {
      setMessage({ type: 'error', text: 'Selectați cel puțin un rând pentru import' });
      return;
    }

    try {
      setImporting(true);
      setMessage(null);

      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('selectedRows', JSON.stringify(Array.from(selectedRows)));

      const token = localStorage.getItem('accessToken');
      const response = await fetch(
        `${API_BASE}/import/members/execute`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        }
      );

      const result = await response.json();

      if (!result.success) {
        throw new Error(result.message || 'Eroare la import');
      }

      setMessage({
        type: 'success',
        text: `Import finalizat: ${result.data.created} creați, ${result.data.updated} actualizați, ${result.data.skipped} săriți`,
      });

      // Incremental import: Remove imported rows from preview grid
      if (previewData && previewData.preview) {
        const importedRows = selectedRows;
        const remainingPreview = previewData.preview.filter((row: any) => !importedRows.has(row.rowNumber));

        if (remainingPreview.length === 0) {
          // All rows imported, reset form
          setSelectedFile(null);
          setPreviewData(null);
          setSelectedRows(new Set());
          setCurrentPage(1);
        } else {
          // Update preview with remaining rows
          setPreviewData({
            ...previewData,
            preview: remainingPreview,
            totalRows: remainingPreview.length,
            created: remainingPreview.filter((r: any) => r.action === 'create').length,
            updated: remainingPreview.filter((r: any) => r.action === 'update').length,
            skipped: remainingPreview.filter((r: any) => r.action === 'skip').length,
          });

          // Clear selected rows for next batch
          setSelectedRows(new Set());

          // Reset to first page
          setCurrentPage(1);
        }
      }
    } catch (error: any) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setImporting(false);
    }
  };

  // Calculate pagination
  const totalPages = previewData?.preview ? Math.ceil(previewData.preview.length / rowsPerPage) : 0;
  const paginatedPreview = previewData?.preview ? previewData.preview.slice(
    (currentPage - 1) * rowsPerPage,
    currentPage * rowsPerPage
  ) : [];

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <button onClick={() => router.back()} className={styles.backButton}>
          ← Înapoi
        </button>
        <h1 className={styles.title}>Import / Export Membri</h1>
        <p className={styles.subtitle}>
          Descarcă template, exportă membri sau importă membri din CSV
        </p>
      </div>

      {/* Tabs */}
      <div className={styles.tabs}>
        <button
          className={`${styles.tab} ${activeTab === 'template' ? styles.tabActive : ''}`}
          onClick={() => setActiveTab('template')}
        >
          <Download className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Descarcă Template
        </button>
        {canExport && <button
          className={`${styles.tab} ${activeTab === 'export' ? styles.tabActive : ''}`}
          onClick={() => setActiveTab('export')}
        >
          <Upload className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Export Membri
        </button>}
        <button
          className={`${styles.tab} ${activeTab === 'import' ? styles.tabActive : ''}`}
          onClick={() => setActiveTab('import')}
        >
          <FolderOpen className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Import Membri
        </button>
      </div>

      {/* Message */}
      {message && (
        <div className={`${styles.message} ${styles[message.type]}`}>
          {message.text}
        </div>
      )}

      {/* Template Tab */}
      {activeTab === 'template' && (
        <div className={styles.tabContent}>
          <div className={styles.card}>
            <h2 className={styles.cardTitle}>Descarcă Template Import</h2>
            <p className={styles.cardDescription}>
              Descarcă un template gol cu toate coloanele necesare pentru import.
              Template-ul este sincronizat automat cu structura de export.
            </p>
            <div className={styles.infoBox}>
              <h3 className={styles.infoBoxTitle}>ℹ️ Informații Template:</h3>
              <ul className={styles.infoBoxList}>
                <li><strong>Câmpuri obligatorii:</strong> Prenume, Nume, Data Nașterii, Gen</li>
                <li><strong>Câmpuri opționale:</strong> Toate celelalte (email, telefon, adresă, familie, etc.)</li>
                <li><strong>Format date:</strong> YYYY-MM-DD (ex: 1990-05-15)</li>
                <li><strong>Gen:</strong> M sau F (acceptă și Masculin/Feminin/Bărbat/Femeie)</li>
                <li><strong>Stare civilă:</strong> S/M/W/D sau text (Necăsătorit/Căsătorit/Văduv/Divorțat)</li>
              </ul>
            </div>
            <div className={styles.actions}>
              <button
                onClick={() => handleDownloadTemplate('csv')}
                className={styles.primaryButton}
                disabled={loading}
              >
                {loading ? 'Se descarcă...' : 'Descarcă CSV'}
              </button>
              <button
                onClick={() => handleDownloadTemplate('excel')}
                className={styles.secondaryButton}
                disabled={loading}
              >
                {loading ? 'Se descarcă...' : 'Descarcă Excel'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Export Tab */}
      {activeTab === 'export' && (
        <div className={styles.tabContent}>
          <div className={styles.card}>
            <h2 className={styles.cardTitle}>Export Complet Membri</h2>
            <p className={styles.cardDescription}>
              Exportă toți membrii cu toate detaliile și relațiile de familie.
              Fișierul exportat poate fi reimportat direct.
            </p>
            <div className={styles.infoBox}>
              <h3 className={styles.infoBoxTitle}>ℹ️ Ce se exportă:</h3>
              <ul className={styles.infoBoxList}>
                <li>Toate informațiile despre membri (nume, date personale, contact, adresă)</li>
                <li>Detalii membru (status, membru din, metoda, botez)</li>
                <li>Relații de familie (soți, părinți, copii) - cu nume și date nașterii</li>
              </ul>
            </div>

            {/* Filters */}
            <div className={styles.filtersSection}>
              <h3 className={styles.filtersTitle}><Search className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Filtre Export</h3>

              <div className={styles.filterGrid}>
                <div className={styles.filterItem}>
                  <label className={styles.filterLabel}>Căutare</label>
                  <input
                    type="text"
                    value={filters.search}
                    onChange={(e) => setFilters({ ...filters, search: e.target.value })}
                    placeholder="Nume membru..."
                    className={styles.filterInput}
                  />
                </div>

                <div className={styles.filterItem}>
                  <label className={styles.filterLabel}>Status Membralitate</label>
                  <select
                    value={filters.memberStatus}
                    onChange={(e) => setFilters({ ...filters, memberStatus: e.target.value })}
                    className={styles.filterSelect}
                  >
                    <option value="all">Toți</option>
                    <option value="active">Activi</option>
                    <option value="transfer">Transferați</option>
                    <option value="excluded">Excluși</option>
                    <option value="deceased">Decedați</option>
                    <option value="manual">Manual</option>
                  </select>
                </div>

                <div className={styles.filterItem}>
                  <label className={styles.filterLabel}>Gen</label>
                  <select
                    value={filters.gender}
                    onChange={(e) => setFilters({ ...filters, gender: e.target.value })}
                    className={styles.filterSelect}
                  >
                    <option value="">Toate</option>
                    <option value="M">Masculin</option>
                    <option value="F">Feminin</option>
                  </select>
                </div>

                <div className={styles.filterItem}>
                  <label className={styles.filterLabel}>Status Membru</label>
                  <select
                    value={filters.isRegistered}
                    onChange={(e) => setFilters({ ...filters, isRegistered: e.target.value })}
                    className={styles.filterSelect}
                  >
                    <option value="">Toți</option>
                    <option value="true">Membri înregistrați</option>
                    <option value="false">Aparținători</option>
                  </select>
                </div>

                <div className={styles.filterItem}>
                  <label className={styles.filterLabel}>Stare Civilă</label>
                  <select
                    value={filters.maritalStatus}
                    onChange={(e) => setFilters({ ...filters, maritalStatus: e.target.value })}
                    className={styles.filterSelect}
                  >
                    <option value="">Toate</option>
                    <option value="S">Necăsătorit/ă</option>
                    <option value="M">Căsătorit/ă</option>
                    <option value="W">Văduv/ă</option>
                    <option value="D">Divorțat/ă</option>
                  </select>
                </div>

                <div className={styles.filterItem}>
                  <label className={styles.filterLabel}>Metoda de Intrare</label>
                  <select
                    value={filters.memberMethod}
                    onChange={(e) => setFilters({ ...filters, memberMethod: e.target.value })}
                    className={styles.filterSelect}
                  >
                    <option value="">Toate</option>
                    <option value="B">Botez</option>
                    <option value="T">Transfer</option>
                  </select>
                </div>

                <div className={styles.filterItem}>
                  <label className={styles.filterLabel}>Vârstă Minimă</label>
                  <input
                    type="number"
                    value={filters.minAge}
                    onChange={(e) => setFilters({ ...filters, minAge: e.target.value })}
                    placeholder="Ex: 18"
                    min="0"
                    max="120"
                    className={styles.filterInput}
                  />
                </div>

                <div className={styles.filterItem}>
                  <label className={styles.filterLabel}>Vârstă Maximă</label>
                  <input
                    type="number"
                    value={filters.maxAge}
                    onChange={(e) => setFilters({ ...filters, maxAge: e.target.value })}
                    placeholder="Ex: 65"
                    min="0"
                    max="120"
                    className={styles.filterInput}
                  />
                </div>

                <div className={styles.filterItem}>
                  <TagFilter id="export-filterTags" value={filters.tagIds} onChange={(tagIds) => setFilters({ ...filters, tagIds })} />
                </div>
              </div>
            </div>

            <div className={styles.actions}>
              <button
                onClick={() => handleExport('csv')}
                className={styles.primaryButton}
                disabled={loading}
              >
                {loading ? 'Se exportă...' : 'Exportă CSV'}
              </button>
              <button
                onClick={() => handleExport('excel')}
                className={styles.secondaryButton}
                disabled={loading}
              >
                {loading ? 'Se exportă...' : 'Exportă Excel'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Import Tab */}
      {activeTab === 'import' && (
        <div className={styles.tabContent}>
          <div className={styles.card}>
            <h2 className={styles.cardTitle}>Import Membri din CSV</h2>
            <p className={styles.cardDescription}>
              Încarcă un fișier CSV pentru a importa sau actualiza membri.
              Folosește template-ul pentru a vedea structura necesară.
            </p>

            <div className={styles.infoBox}>
              <h3 className={styles.infoBoxTitle}>ℹ️ Cum funcționează importul:</h3>
              <ul className={styles.infoBoxList}>
                <li><strong>Detectare duplicate:</strong> Membri existenți sunt identificați după nume + data nașterii + email</li>
                <li><strong>Auto-creare familii:</strong> Familiile noi sunt create automat pe baza numelui familiei</li>
                <li><strong>Relații smart:</strong> Soți și părinți sunt identificați după nume și data nașterii</li>
                <li><strong>Idempotent:</strong> Poți rula același import de mai multe ori fără duplicate</li>
              </ul>
            </div>

            {/* File Upload */}
            <div className={styles.fileUpload}>
              <label htmlFor="csvFile" className={styles.fileLabel}>
                {selectedFile ? selectedFile.name : 'Selectează fișier CSV...'}
              </label>
              <input
                id="csvFile"
                type="file"
                accept=".csv"
                onChange={handleFileChange}
                className={styles.fileInput}
              />
            </div>

            {selectedFile && (
              <div className={styles.actions}>
                <button
                  onClick={handlePreview}
                  className={styles.secondaryButton}
                  disabled={loading}
                >
                  {loading ? 'Se procesează...' : 'Preview Import'}
                </button>
                <button
                  onClick={handleExecuteImport}
                  className={styles.primaryButton}
                  disabled={loading || importing || !previewData || selectedRows.size === 0}
                >
                  {importing ? 'Se importă...' : `Execută Import (${selectedRows.size} rânduri)`}
                </button>
              </div>
            )}

            {/* Preview Results */}
            {previewData && (
              <div className={styles.previewResults}>
                <h3 className={styles.previewTitle}>Rezultate Preview</h3>
                <div className={styles.previewStats}>
                  <div className={styles.stat}>
                    <span className={styles.statLabel}>Total rânduri:</span>
                    <span className={styles.statValue}>{previewData.totalRows}</span>
                  </div>
                  <div className={styles.stat}>
                    <span className={styles.statLabel}>Vor fi creați:</span>
                    <span className={`${styles.statValue} ${styles.success}`}>{previewData.created}</span>
                  </div>
                  <div className={styles.stat}>
                    <span className={styles.statLabel}>Vor fi actualizați:</span>
                    <span className={`${styles.statValue} ${styles.warning}`}>{previewData.updated}</span>
                  </div>
                  <div className={styles.stat}>
                    <span className={styles.statLabel}>Săriți (erori):</span>
                    <span className={`${styles.statValue} ${styles.error}`}>{previewData.skipped}</span>
                  </div>
                </div>

                {/* Errors */}
                {previewData.errors && previewData.errors.length > 0 && (
                  <div className={styles.errorsList}>
                    <h4 className={styles.errorsTitle}>Erori de validare:</h4>
                    <div className={styles.errorsContent}>
                      {previewData.errors.slice(0, 10).map((error: any, index: number) => (
                        <div key={index} className={styles.errorItem}>
                          <strong>Rând {error.row}:</strong> {error.field} - {error.message}
                          {error.value && <span className={styles.errorValue}> (valoare: {error.value})</span>}
                        </div>
                      ))}
                      {previewData.errors.length > 10 && (
                        <div className={styles.errorItem}>
                          <em>... și încă {previewData.errors.length - 10} erori</em>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Preview Data Sample */}
                {previewData.preview && previewData.preview.length > 0 && (
                  <div className={styles.previewSample}>
                    <h4 className={styles.previewSampleTitle}>
                      {previewData.preview.length} rânduri ({selectedRows.size} selectate)
                      {totalPages > 1 && ` - Pagina ${currentPage} din ${totalPages}`}
                    </h4>
                    <div className={styles.table}>
                      <table>
                        <thead>
                          <tr>
                            <th>
                              <input
                                type="checkbox"
                                checked={
                                  selectedRows.size > 0 &&
                                  previewData.preview
                                    .filter((row: any) => !row.errors || row.errors.length === 0)
                                    .every((row: any) => selectedRows.has(row.rowNumber))
                                }
                                onChange={(e) => handleSelectAll(e.target.checked)}
                                title="Selectează/Deselectează toate rândurile valide"
                              />
                            </th>
                            <th>Rând</th>
                            <th>Nume</th>
                            <th>Data Nașterii</th>
                            <th>Telefon</th>
                            <th>Email</th>
                            <th>Familie</th>
                            <th>Acțiune</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {paginatedPreview.map((row: any) => {
                            const hasErrors = row.errors && row.errors.length > 0;

                            // Calculate age from birth_date
                            let ageDisplay = '-';
                            if (row.data.data_nasterii) {
                              const birthDate = new Date(row.data.data_nasterii);
                              const today = new Date();
                              let age = today.getFullYear() - birthDate.getFullYear();
                              const monthDiff = today.getMonth() - birthDate.getMonth();
                              if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
                                age--;
                              }
                              ageDisplay = `${age} ani`;
                            }

                            return (
                              <tr key={row.rowNumber}>
                                <td>
                                  <input
                                    type="checkbox"
                                    checked={selectedRows.has(row.rowNumber)}
                                    onChange={(e) => handleSelectRow(row.rowNumber, e.target.checked)}
                                    disabled={hasErrors}
                                    title={hasErrors ? 'Rând cu erori - nu poate fi selectat' : 'Selectează pentru import'}
                                  />
                                </td>
                                <td>{row.rowNumber}</td>
                                <td>{row.data.nume_complet}</td>
                                <td>
                                  {row.data.data_nasterii || '-'}
                                  {row.data.data_nasterii && (
                                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                                      {ageDisplay}
                                    </div>
                                  )}
                                </td>
                                <td>{row.data.telefon || '-'}</td>
                                <td>{row.data.email || '-'}</td>
                                <td>{row.familyName || '-'}</td>
                                <td>
                                  <span className={`${styles.badge} ${styles[row.action]}`}>
                                    {row.action === 'create' ? 'Creare' : 'Actualizare'}
                                  </span>
                                </td>
                                <td>
                                  {hasErrors ? (
                                    <span
                                      className={`${styles.badge} ${styles.error}`}
                                      style={{ cursor: 'pointer' }}
                                      onClick={() => {
                                        setSelectedRowErrors(row.errors);
                                        setShowErrorModal(true);
                                      }}
                                      title="Click pentru detalii"
                                    >
                                      {row.errors.length} {row.errors.length === 1 ? 'eroare' : 'erori'}
                                    </span>
                                  ) : row.isDuplicate ? (
                                    <span className={`${styles.badge} ${styles.duplicate}`}>
                                      Duplicat: {row.duplicateOf}
                                    </span>
                                  ) : row.warnings.length > 0 ? (
                                    <span
                                      className={`${styles.badge} ${styles.warning}`}
                                      style={{ cursor: 'pointer' }}
                                      onClick={() => {
                                        setSelectedRowWarnings(row.warnings);
                                        setShowWarningsModal(true);
                                      }}
                                      title="Click pentru detalii"
                                    >
                                      {row.warnings.length} atenționări
                                    </span>
                                  ) : (
                                    <span className={`${styles.badge} ${styles.create}`}>
                                      OK
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Pagination Controls */}
                    {totalPages > 1 && (
                      <div className={styles.pagination}>
                        <button
                          className={styles.paginationButton}
                          onClick={() => setCurrentPage(1)}
                          disabled={currentPage === 1}
                        >
                          « Prima
                        </button>
                        <button
                          className={styles.paginationButton}
                          onClick={() => setCurrentPage(currentPage - 1)}
                          disabled={currentPage === 1}
                        >
                          ‹ Precedenta
                        </button>
                        <span className={styles.paginationInfo}>
                          Pagina {currentPage} din {totalPages}
                        </span>
                        <button
                          className={styles.paginationButton}
                          onClick={() => setCurrentPage(currentPage + 1)}
                          disabled={currentPage === totalPages}
                        >
                          Următoarea ›
                        </button>
                        <button
                          className={styles.paginationButton}
                          onClick={() => setCurrentPage(totalPages)}
                          disabled={currentPage === totalPages}
                        >
                          Ultima »
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Error Modal */}
      {showErrorModal && (
        <div className={styles.modalOverlay} onClick={() => setShowErrorModal(false)}>
          <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3 className={styles.modalTitle}>Detalii Erori de Validare</h3>
              <button
                className={styles.modalCloseButton}
                onClick={() => setShowErrorModal(false)}
                aria-label="Închide"
              >
                ×
              </button>
            </div>
            <div className={styles.modalBody}>
              {selectedRowErrors.length === 0 ? (
                <p>Nu există erori de afișat.</p>
              ) : (
                <ul className={styles.errorDetailsList}>
                  {selectedRowErrors.map((error: any, index: number) => (
                    <li key={index} className={styles.errorDetailItem}>
                      <div className={styles.errorDetailField}>
                        <strong>Câmp:</strong> {error.field}
                      </div>
                      <div className={styles.errorDetailMessage}>
                        <strong>Eroare:</strong> {error.message}
                      </div>
                      {error.value && (
                        <div className={styles.errorDetailValue}>
                          <strong>Valoare:</strong> <code>{error.value}</code>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className={styles.modalFooter}>
              <button
                className={styles.secondaryButton}
                onClick={() => setShowErrorModal(false)}
              >
                Închide
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Warnings Modal */}
      {showWarningsModal && (
        <div className={styles.modalOverlay} onClick={() => setShowWarningsModal(false)}>
          <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3 className={styles.modalTitle}>Detalii Atenționări</h3>
              <button
                className={styles.modalCloseButton}
                onClick={() => setShowWarningsModal(false)}
                aria-label="Închide"
              >
                ×
              </button>
            </div>
            <div className={styles.modalBody}>
              {selectedRowWarnings.length === 0 ? (
                <p>Nu există atenționări de afișat.</p>
              ) : (
                <ul className={styles.warningDetailsList}>
                  {selectedRowWarnings.map((warning: string, index: number) => (
                    <li key={index} className={styles.warningDetailItem}>
                      {warning}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className={styles.modalFooter}>
              <button
                className={styles.secondaryButton}
                onClick={() => setShowWarningsModal(false)}
              >
                Închide
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
