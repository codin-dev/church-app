'use client';

import { notify } from '@/components/feedback/feedback';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  inventoryApi,
  CreateInventoryItemData,
  InventoryCategory,
  InventoryStatus,
  InventoryCondition,
} from '@/lib/api/inventory';
import styles from './form.module.css';

export default function NewInventoryItemPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<CreateInventoryItemData>({
    name: '',
    category: 'other',
    condition: 'good',
    status: 'active',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const item = await inventoryApi.create(formData);
      router.push(`/dashboard/inventory/${item.id}`);
    } catch (err: any) {
      notify.error(err.response?.data?.error || 'Eroare la crearea articolului');
      setLoading(false);
    }
  };

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value ? parseFloat(value) : undefined,
    }));
  };

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div>
          <Link href="/dashboard/inventory" className={styles.backLink}>
            ← Înapoi la inventar
          </Link>
          <h1 className={styles.title}>Adaugă Articol Nou</h1>
        </div>
      </div>

      <form onSubmit={handleSubmit} className={styles.form}>
        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>Informații de Bază</h2>

          <div className={styles.formGroup}>
            <label className={styles.label}>
              Număr Inventar (opțional)
              <input
                type="text"
                name="inventory_number"
                value={formData.inventory_number || ''}
                onChange={handleChange}
                className={styles.input}
                placeholder="Se generează automat dacă nu este completat"
              />
            </label>
            <p className={styles.hint}>
              Dacă lași gol, se va genera automat (ex: INV-2025-0001)
            </p>
          </div>

          <div className={styles.formGroup}>
            <label className={styles.label}>
              Nume Articol *
              <input
                type="text"
                name="name"
                value={formData.name}
                onChange={handleChange}
                className={styles.input}
                required
                placeholder="ex: Pian Yamaha U1"
              />
            </label>
          </div>

          <div className={styles.formRow}>
            <div className={styles.formGroup}>
              <label className={styles.label}>
                Categorie *
                <select
                  name="category"
                  value={formData.category}
                  onChange={handleChange}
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
                  onChange={handleChange}
                  className={styles.input}
                  placeholder="ex: Sala principală, Depozit"
                />
              </label>
            </div>
          </div>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>Informații Financiare</h2>

          <div className={styles.formRow}>
            <div className={styles.formGroup}>
              <label className={styles.label}>
                Preț Achiziție (RON)
                <input
                  type="number"
                  name="purchase_price"
                  value={formData.purchase_price || ''}
                  onChange={handleNumberChange}
                  className={styles.input}
                  step="0.01"
                  min="0"
                  placeholder="0.00"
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
                  onChange={handleNumberChange}
                  className={styles.input}
                  step="0.01"
                  min="0"
                  placeholder="0.00"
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
                  onChange={handleChange}
                  className={styles.input}
                />
              </label>
            </div>
          </div>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>Status și Condiție</h2>

          <div className={styles.formRow}>
            <div className={styles.formGroup}>
              <label className={styles.label}>
                Status *
                <select
                  name="status"
                  value={formData.status}
                  onChange={handleChange}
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
                  value={formData.condition}
                  onChange={handleChange}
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
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>Descriere</h2>

          <div className={styles.formGroup}>
            <label className={styles.label}>
              Descriere
              <textarea
                name="description"
                value={formData.description || ''}
                onChange={handleChange}
                className={styles.textarea}
                rows={4}
                placeholder="Descriere detaliată a articolului..."
              />
            </label>
          </div>

          <div className={styles.formGroup}>
            <label className={styles.label}>
              Note
              <textarea
                name="notes"
                value={formData.notes || ''}
                onChange={handleChange}
                className={styles.textarea}
                rows={3}
                placeholder="Note suplimentare..."
              />
            </label>
          </div>
        </div>

        <div className={styles.actions}>
          <Link href="/dashboard/inventory" className={styles.cancelButton}>
            Anulează
          </Link>
          <button type="submit" disabled={loading} className={styles.submitButton}>
            {loading ? 'Se salvează...' : 'Salvează Articol'}
          </button>
        </div>
      </form>
    </div>
  );
}
