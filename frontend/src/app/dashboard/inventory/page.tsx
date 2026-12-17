'use client';

import { confirmAction, notify } from '@/components/feedback/feedback';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  inventoryApi,
  InventoryItem,
  InventoryCategory,
  InventoryStatus,
  InventoryCondition,
  getCategoryLabel,
  getStatusLabel,
  getConditionLabel,
  getStatusColor,
  getConditionColor,
} from '@/lib/api/inventory';
import styles from './inventory.module.css';
import Pagination from '@/components/ui/Pagination';
import { useNewRecordCheck } from '@/hooks/useNewRecordCheck';
import { NewRecordBadge } from '@/components/ui/NewRecordBadge';
import { ChartColumn } from 'lucide-react';

export default function InventoryPage() {
  const router = useRouter();
  const { isNew: isNewItem } = useNewRecordCheck('inventory');
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const limit = 20;

  // Filters
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState<InventoryCategory | ''>('');
  const [filterStatus, setFilterStatus] = useState<InventoryStatus | ''>('active');
  const [filterCondition, setFilterCondition] = useState<InventoryCondition | ''>('');
  const [sortField, setSortField] = useState('created_at');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
    }, 300);

    return () => clearTimeout(timer);
  }, [search]);

  // Load items
  useEffect(() => {
    loadItems();
  }, [page, debouncedSearch, filterCategory, filterStatus, filterCondition, sortField, sortDirection]);

  const loadItems = async () => {
    setLoading(true);
    try {
      const response = await inventoryApi.getAll({
        page,
        limit,
        search: debouncedSearch,
        category: filterCategory || undefined,
        status: filterStatus || undefined,
        condition: filterCondition || undefined,
        sortField,
        sortDirection,
      });
      setItems(response.items);
      setTotal(response.total);
    } catch (err: any) {
      notify.error(err.response?.data?.error || 'Eroare la încărcarea inventarului');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: number, name: string) => {
    if (!await confirmAction(`Ștergi „${name}” din inventar?`, '', 'Șterge din inventar', true)) return;

    try {
      await inventoryApi.delete(id);
      loadItems();
    } catch (err: any) {
      notify.error(err.response?.data?.error || 'Eroare la ștergerea articolului');
    }
  };

  const handleExport = async () => {
    try {
      await inventoryApi.exportCSV();
    } catch (err: any) {
      notify.error(err.response?.data?.error || 'Eroare la exportul datelor');
    }
  };

  const formatCurrency = (value: number | null) => {
    if (!value) return '-';
    return new Intl.NumberFormat('ro-RO', { style: 'currency', currency: 'RON' }).format(value);
  };

  const formatDate = (date: string | null) => {
    if (!date) return '-';
    return new Date(date).toLocaleDateString('ro-RO');
  };

  const totalPages = Math.ceil(total / limit);

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Inventar</h1>
          <p className={styles.subtitle}>
            {total} {total === 1 ? 'articol' : 'articole'} în inventar
          </p>
        </div>
        <div className={styles.headerActions}>
          <button onClick={handleExport} className={styles.exportButton}>
            <ChartColumn className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Export CSV
          </button>
          <Link href="/dashboard/inventory/new" className={styles.addButton}>
            + Adaugă Articol
          </Link>
        </div>
      </div>

      {/* Filters */}
      <div className={styles.filters}>
        <input
          type="text"
          placeholder="Caută după nume, număr inventar sau descriere..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className={styles.searchInput}
        />

        <select
          value={filterCategory}
          onChange={(e) => {
            setFilterCategory(e.target.value as InventoryCategory | '');
            setPage(1);
          }}
          className={styles.filterSelect}
        >
          <option value="">Toate categoriile</option>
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

        <select
          value={filterStatus}
          onChange={(e) => {
            setFilterStatus(e.target.value as InventoryStatus | '');
            setPage(1);
          }}
          className={styles.filterSelect}
        >
          <option value="">Toate statusurile</option>
          <option value="active">În uz / Activ</option>
          <option value="stored">Depozitat</option>
          <option value="defective">Defect / Necesită reparație</option>
          <option value="sold">Vândut</option>
          <option value="donated">Donat</option>
          <option value="lost">Pierdut/Furat</option>
          <option value="written_off">Radiat din inventar</option>
        </select>

        <select
          value={filterCondition}
          onChange={(e) => {
            setFilterCondition(e.target.value as InventoryCondition | '');
            setPage(1);
          }}
          className={styles.filterSelect}
        >
          <option value="">Toate condițiile</option>
          <option value="new">Nou</option>
          <option value="good">Bun</option>
          <option value="fair">Uzat</option>
          <option value="poor">Slab</option>
          <option value="broken">Stricat</option>
        </select>
      </div>

      {loading ? (
        <div className={styles.loading}>Se încarcă...</div>
      ) : items.length === 0 ? (
        <div className={styles.empty}>
          <p>Nu există articole în inventar</p>
          <Link href="/dashboard/inventory/new" className={styles.addButton}>
            Adaugă primul articol
          </Link>
        </div>
      ) : (
        <>
          <div className={styles.tableContainer}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Nr. Inventar</th>
                  <th>Nume</th>
                  <th>Categorie</th>
                  <th>Valoare Estimată</th>
                  <th>Status</th>
                  <th>Condiție</th>
                  <th>Locație</th>
                  <th>Acțiuni</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const isNew = isNewItem(item.created_at);
                  return (
                    <tr key={item.id} className={isNew ? 'bg-cyan-50/30' : ''}>
                      <td className={styles.inventoryNumber}>{item.inventory_number}</td>
                      <td>
                        <Link href={`/dashboard/inventory/${item.id}`} className={styles.itemLink}>
                          <div className="flex items-center gap-2">
                            {item.name}
                            <NewRecordBadge isNew={isNew} />
                          </div>
                        </Link>
                      </td>
                    <td>{getCategoryLabel(item.category)}</td>
                    <td>{formatCurrency(item.estimated_value)}</td>
                    <td>
                      <span
                        className={styles.statusBadge}
                        style={{ backgroundColor: getStatusColor(item.status) }}
                      >
                        {getStatusLabel(item.status)}
                      </span>
                    </td>
                    <td>
                      <span
                        className={styles.conditionBadge}
                        style={{ backgroundColor: getConditionColor(item.condition) }}
                      >
                        {getConditionLabel(item.condition)}
                      </span>
                    </td>
                    <td>{item.location || '-'}</td>
                    <td>
                      <div className={styles.actions}>
                        <Link
                          href={`/dashboard/inventory/${item.id}`}
                          className={styles.iconButton}
                          title="Vizualizează"
                        >
                          <svg className={styles.icon} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                          </svg>
                        </Link>
                        <button
                          onClick={() => handleDelete(item.id, item.name)}
                          className={styles.iconButtonDelete}
                          title="Șterge"
                        >
                          <svg className={styles.icon} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <Pagination
              currentPage={page}
              totalPages={totalPages}
              onPageChange={setPage}
            />
          )}
        </>
      )}
    </div>
  );
}
