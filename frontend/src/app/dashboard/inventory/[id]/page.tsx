'use client';

import { confirmAction, notify } from '@/components/feedback/feedback';
import { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import {
  inventoryApi,
  InventoryItem,
  UpdateInventoryItemData,
  InventoryStatusHistory,
  getCategoryLabel,
  getStatusLabel,
  getConditionLabel,
  getStatusColor,
  getConditionColor,
} from '@/lib/api/inventory';
import styles from './detail.module.css';
import { Pencil, Trash2 } from 'lucide-react';

export default function InventoryItemDetailPage() {
  const router = useRouter();
  const params = useParams();
  const id = parseInt(params.id as string);

  const [loading, setLoading] = useState(true);
  const [item, setItem] = useState<InventoryItem | null>(null);
  const [history, setHistory] = useState<InventoryStatusHistory[]>([]);
  const [isEditing, setIsEditing] = useState(false);
  const [formData, setFormData] = useState<UpdateInventoryItemData>({});

  useEffect(() => {
    loadItem();
    loadHistory();
  }, [id]);

  const loadItem = async () => {
    setLoading(true);
    try {
      const data = await inventoryApi.getById(id);
      setItem(data);
      setFormData({
        name: data.name,
        category: data.category,
        purchase_price: data.purchase_price || undefined,
        estimated_value: data.estimated_value || undefined,
        purchase_date: data.purchase_date || undefined,
        condition: data.condition,
        status: data.status,
        location: data.location || undefined,
        description: data.description || undefined,
        notes: data.notes || undefined,
      });
    } catch (err: any) {
      notify.error(err.response?.data?.error || 'Eroare la încărcarea articolului');
      router.push('/dashboard/inventory');
    } finally {
      setLoading(false);
    }
  };

  const loadHistory = async () => {
    try {
      const data = await inventoryApi.getStatusHistory(id);
      setHistory(data);
    } catch (err) {
      console.error('Error loading history:', err);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await inventoryApi.update(id, formData);
      await loadItem();
      await loadHistory(); // Reload history after update
      setIsEditing(false);
    } catch (err: any) {
      notify.error(err.response?.data?.error || 'Eroare la actualizarea articolului');
    }
  };

  const handleDelete = async () => {
    if (!item) return;
    if (!await confirmAction(`Ștergi „${item.name}” din inventar?`, '', 'Șterge din inventar', true)) return;

    try {
      await inventoryApi.delete(id);
      router.push('/dashboard/inventory');
    } catch (err: any) {
      notify.error(err.response?.data?.error || 'Eroare la ștergerea articolului');
    }
  };

  const formatCurrency = (value: number | null | undefined) => {
    if (!value) return '-';
    return new Intl.NumberFormat('ro-RO', { style: 'currency', currency: 'RON' }).format(value);
  };

  const formatDate = (date: string | null | undefined) => {
    if (!date) return '-';
    return new Date(date).toLocaleDateString('ro-RO');
  };

  const formatDateTime = (date: string) => {
    return new Date(date).toLocaleString('ro-RO');
  };

  if (loading || !item) {
    return <div className={styles.loading}>Se încarcă...</div>;
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div>
          <Link href="/dashboard/inventory" className={styles.backLink}>
            ← Înapoi la inventar
          </Link>
          <h1 className={styles.title}>{item.name}</h1>
          <p className={styles.inventoryNumber}>{item.inventory_number}</p>
        </div>
        <div className={styles.headerActions}>
          {!isEditing && (
            <>
              <button onClick={() => setIsEditing(true)} className={styles.editButton}>
                <Pencil className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Editează
              </button>
              <button onClick={handleDelete} className={styles.deleteButton}>
                <Trash2 className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Șterge
              </button>
            </>
          )}
        </div>
      </div>

      {isEditing ? (
        <form onSubmit={handleSubmit} className={styles.form}>
          <div className={styles.card}>
            <h2 className={styles.cardTitle}>Editare Articol</h2>

            <div className={styles.formGroup}>
              <label className={styles.label}>
                Nume Articol *
                <input
                  type="text"
                  name="name"
                  value={formData.name || ''}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className={styles.input}
                  required
                />
              </label>
            </div>

            <div className={styles.formRow}>
              <div className={styles.formGroup}>
                <label className={styles.label}>
                  Categorie *
                  <select
                    name="category"
                    value={formData.category || ''}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value as any })}
                    className={styles.select}
                    required
                  >
                    <option value="furniture">Mobilier</option>
                    <option value="electronics">Electronică</option>
                    <option value="musical_instruments">Instrumente muzicale</option>
                    <option value="kitchen">Bucătărie</option>
                    <option value="office">Birou</option>
                    <option value="sound_light">Sonorizare/Lumini</option>
                    <option value="decoration">Decorațiuni</option>
                    <option value="books">Cărți</option>
                    <option value="other">Altele</option>
                  </select>
                </label>
              </div>

              <div className={styles.formGroup}>
                <label className={styles.label}>
                  Locație
                  <input
                    type="text"
                    name="location"
                    value={formData.location || ''}
                    onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                    className={styles.input}
                  />
                </label>
              </div>
            </div>

            <div className={styles.formRow}>
              <div className={styles.formGroup}>
                <label className={styles.label}>
                  Preț Achiziție (RON)
                  <input
                    type="number"
                    name="purchase_price"
                    value={formData.purchase_price || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        purchase_price: e.target.value ? parseFloat(e.target.value) : undefined,
                      })
                    }
                    className={styles.input}
                    step="0.01"
                  />
                </label>
              </div>

              <div className={styles.formGroup}>
                <label className={styles.label}>
                  Valoare Estimată (RON)
                  <input
                    type="number"
                    name="estimated_value"
                    value={formData.estimated_value || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        estimated_value: e.target.value ? parseFloat(e.target.value) : undefined,
                      })
                    }
                    className={styles.input}
                    step="0.01"
                  />
                </label>
              </div>

              <div className={styles.formGroup}>
                <label className={styles.label}>
                  Data Achiziție
                  <input
                    type="date"
                    name="purchase_date"
                    value={formData.purchase_date || ''}
                    onChange={(e) => setFormData({ ...formData, purchase_date: e.target.value })}
                    className={styles.input}
                  />
                </label>
              </div>
            </div>

            <div className={styles.formRow}>
              <div className={styles.formGroup}>
                <label className={styles.label}>
                  Status *
                  <select
                    name="status"
                    value={formData.status || ''}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value as any })}
                    className={styles.select}
                    required
                  >
                    <option value="active">În uz / Activ</option>
                    <option value="stored">Depozitat</option>
                    <option value="defective">Defect / Necesită reparație</option>
                    <option value="sold">Vândut</option>
                    <option value="donated">Donat</option>
                    <option value="lost">Pierdut/Furat</option>
                    <option value="written_off">Radiat din inventar</option>
                  </select>
                </label>
              </div>

              <div className={styles.formGroup}>
                <label className={styles.label}>
                  Condiție *
                  <select
                    name="condition"
                    value={formData.condition || ''}
                    onChange={(e) => setFormData({ ...formData, condition: e.target.value as any })}
                    className={styles.select}
                    required
                  >
                    <option value="new">Nou</option>
                    <option value="good">Bun</option>
                    <option value="fair">Uzat</option>
                    <option value="poor">Slab</option>
                    <option value="broken">Stricat</option>
                  </select>
                </label>
              </div>
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label}>
                Descriere
                <textarea
                  name="description"
                  value={formData.description || ''}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className={styles.textarea}
                  rows={4}
                />
              </label>
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label}>
                Note
                <textarea
                  name="notes"
                  value={formData.notes || ''}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  className={styles.textarea}
                  rows={3}
                />
              </label>
            </div>

            <div className={styles.formActions}>
              <button
                type="button"
                onClick={() => {
                  setIsEditing(false);
                  loadItem(); // Reset form data
                }}
                className={styles.cancelButton}
              >
                Anulează
              </button>
              <button type="submit" className={styles.saveButton}>
                Salvează Modificările
              </button>
            </div>
          </div>
        </form>
      ) : (
        <>
          <div className={styles.card}>
            <h2 className={styles.cardTitle}>Detalii Articol</h2>

            <div className={styles.infoGrid}>
              <div className={styles.infoItem}>
                <span className={styles.infoLabel}>Categorie</span>
                <span className={styles.infoValue}>{getCategoryLabel(item.category)}</span>
              </div>

              <div className={styles.infoItem}>
                <span className={styles.infoLabel}>Locație</span>
                <span className={styles.infoValue}>{item.location || '-'}</span>
              </div>

              <div className={styles.infoItem}>
                <span className={styles.infoLabel}>Status</span>
                <span
                  className={styles.badge}
                  style={{ backgroundColor: getStatusColor(item.status) }}
                >
                  {getStatusLabel(item.status)}
                </span>
              </div>

              <div className={styles.infoItem}>
                <span className={styles.infoLabel}>Condiție</span>
                <span
                  className={styles.badge}
                  style={{ backgroundColor: getConditionColor(item.condition) }}
                >
                  {getConditionLabel(item.condition)}
                </span>
              </div>

              <div className={styles.infoItem}>
                <span className={styles.infoLabel}>Preț Achiziție</span>
                <span className={styles.infoValue}>{formatCurrency(item.purchase_price)}</span>
              </div>

              <div className={styles.infoItem}>
                <span className={styles.infoLabel}>Valoare Estimată</span>
                <span className={styles.infoValue}>{formatCurrency(item.estimated_value)}</span>
              </div>

              <div className={styles.infoItem}>
                <span className={styles.infoLabel}>Data Achiziție</span>
                <span className={styles.infoValue}>{formatDate(item.purchase_date)}</span>
              </div>
            </div>

            {item.description && (
              <div className={styles.descriptionSection}>
                <h3 className={styles.sectionTitle}>Descriere</h3>
                <p className={styles.description}>{item.description}</p>
              </div>
            )}

            {item.notes && (
              <div className={styles.descriptionSection}>
                <h3 className={styles.sectionTitle}>Note</h3>
                <p className={styles.description}>{item.notes}</p>
              </div>
            )}
          </div>

          {history.length > 0 && (
            <div className={styles.card}>
              <h2 className={styles.cardTitle}>Istoric Modificări Status</h2>
              <div className={styles.history}>
                {history.map((h) => (
                  <div key={h.id} className={styles.historyItem}>
                    <div className={styles.historyDate}>{formatDateTime(h.changed_at)}</div>
                    <div className={styles.historyChange}>
                      {h.old_status ? (
                        <>
                          <span className={styles.oldStatus}>{getStatusLabel(h.old_status)}</span>
                          <span className={styles.arrow}>→</span>
                        </>
                      ) : (
                        <span className={styles.oldStatus}>Status inițial: </span>
                      )}
                      <span className={styles.newStatus}>{getStatusLabel(h.new_status)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
