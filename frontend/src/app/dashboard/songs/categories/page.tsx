'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { songsApi, SongCategory } from '@/lib/api/songs';
import { useAuth } from '@/contexts/AuthContext';
import styles from './categories.module.css';

export default function CategoriesPage() {
  const router = useRouter();
  const { hasPermission } = useAuth();
  const [categories, setCategories] = useState<SongCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [isAdding, setIsAdding] = useState(false);

  const canManage = hasPermission('manage_song_categories');

  useEffect(() => {
    loadCategories();
  }, []);

  const loadCategories = async () => {
    setLoading(true);
    try {
      const data = await songsApi.getAllCategories();
      setCategories(data);
    } catch (err: any) {
      alert(err.response?.data?.error || 'Eroare la încărcarea categoriilor');
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async () => {
    if (!newCategoryName.trim()) {
      alert('Numele categoriei nu poate fi gol');
      return;
    }

    try {
      await songsApi.createCategory(newCategoryName.trim());
      setNewCategoryName('');
      setIsAdding(false);
      await loadCategories();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Eroare la crearea categoriei');
    }
  };

  const handleStartEdit = (category: SongCategory) => {
    setEditingId(category.id);
    setEditName(category.name);
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditName('');
  };

  const handleSaveEdit = async (id: number) => {
    if (!editName.trim()) {
      alert('Numele categoriei nu poate fi gol');
      return;
    }

    try {
      await songsApi.updateCategory(id, editName.trim());
      setEditingId(null);
      setEditName('');
      await loadCategories();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Eroare la actualizarea categoriei');
    }
  };

  const handleDelete = async (category: SongCategory) => {
    if (category.is_predefined) {
      alert('Categoriile predefinite nu pot fi șterse');
      return;
    }

    if (!confirm(`Sigur doriți să ștergeți categoria "${category.name}"?`)) {
      return;
    }

    try {
      await songsApi.deleteCategory(category.id);
      await loadCategories();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Eroare la ștergerea categoriei');
    }
  };

  if (loading) {
    return (
      <div className={styles.container}>
        <div className={styles.loading}>Se încarcă...</div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.titleSection}>
          <Link href="/dashboard/songs" className={styles.backLink}>
            ← Înapoi la cântări
          </Link>
          <h1 className={styles.title}>Categorii de cântări</h1>
        </div>
        {canManage && !isAdding && (
          <button
            onClick={() => setIsAdding(true)}
            className={styles.addButton}
          >
            + Categorie nouă
          </button>
        )}
      </div>

      {isAdding && (
        <div className={styles.addForm}>
          <input
            type="text"
            value={newCategoryName}
            onChange={(e) => setNewCategoryName(e.target.value)}
            placeholder="Nume categorie nouă"
            className={styles.input}
            autoFocus
            onKeyPress={(e) => {
              if (e.key === 'Enter') handleCreate();
              if (e.key === 'Escape') {
                setIsAdding(false);
                setNewCategoryName('');
              }
            }}
          />
          <div className={styles.formActions}>
            <button onClick={handleCreate} className={styles.saveButton}>
              Salvează
            </button>
            <button
              onClick={() => {
                setIsAdding(false);
                setNewCategoryName('');
              }}
              className={styles.cancelButton}
            >
              Anulează
            </button>
          </div>
        </div>
      )}

      <div className={styles.categoriesList}>
        {categories.length === 0 ? (
          <div className={styles.empty}>
            Nu există categorii definite.
          </div>
        ) : (
          <div className={styles.table}>
            <div className={styles.tableHeader}>
              <div className={styles.columnName}>Nume</div>
              <div className={styles.columnType}>Tip</div>
              <div className={styles.columnDate}>Creat la</div>
              {canManage && <div className={styles.columnActions}>Acțiuni</div>}
            </div>

            {categories.map((category) => (
              <div key={category.id} className={styles.tableRow}>
                <div className={styles.columnName}>
                  {editingId === category.id ? (
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className={styles.input}
                      autoFocus
                      onKeyPress={(e) => {
                        if (e.key === 'Enter') handleSaveEdit(category.id);
                        if (e.key === 'Escape') handleCancelEdit();
                      }}
                    />
                  ) : (
                    <span className={styles.categoryName}>{category.name}</span>
                  )}
                </div>
                <div className={styles.columnType}>
                  {category.is_predefined ? (
                    <span className={styles.badgePredefined}>Predefinită</span>
                  ) : (
                    <span className={styles.badgeCustom}>Personalizată</span>
                  )}
                </div>
                <div className={styles.columnDate}>
                  {new Date(category.created_at).toLocaleDateString('ro-RO')}
                </div>
                {canManage && (
                  <div className={styles.columnActions}>
                    {editingId === category.id ? (
                      <>
                        <button
                          onClick={() => handleSaveEdit(category.id)}
                          className={styles.saveButton}
                        >
                          Salvează
                        </button>
                        <button
                          onClick={handleCancelEdit}
                          className={styles.cancelButton}
                        >
                          Anulează
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() => handleStartEdit(category)}
                          className={styles.editButton}
                        >
                          Editează
                        </button>
                        {!category.is_predefined && (
                          <button
                            onClick={() => handleDelete(category)}
                            className={styles.deleteButton}
                          >
                            Șterge
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
