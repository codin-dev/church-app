'use client';

import { useState, useEffect, useRef } from 'react';
import styles from './SectionTextModal.module.css';

interface SectionTextModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (text: string) => void;
  sectionType: string;
}

export default function SectionTextModal({ isOpen, onClose, onSave, sectionType }: SectionTextModalProps) {
  const [text, setText] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Focus textarea when modal opens
  useEffect(() => {
    if (isOpen && textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [isOpen]);

  // Reset text when modal closes
  useEffect(() => {
    if (!isOpen) {
      setText('');
    }
  }, [isOpen]);

  const handleSave = () => {
    if (text.trim()) {
      onSave(text);
      onClose();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    // Ctrl/Cmd + Enter to save
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      handleSave();
    }
    // Escape to close
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  if (!isOpen) return null;

  // Map section types to readable names
  const sectionTypeNames: { [key: string]: string } = {
    verse: 'Strofă',
    chorus: 'Refren',
    bridge: 'Bridge',
    prechorus: 'Pre-refren',
    tab: 'Tablatura',
    comment: 'Comentariu',
  };

  const sectionName = sectionTypeNames[sectionType] || sectionType;

  return (
    <div className={styles.modalOverlay} onClick={onClose}>
      <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
        <div className={styles.modalHeader}>
          <h2>Adaugă text pentru {sectionName}</h2>
          <button className={styles.closeButton} onClick={onClose} title="Închide">
            ×
          </button>
        </div>

        <div className={styles.modalBody}>
          <textarea
            ref={textareaRef}
            className={styles.textarea}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Scrie sau lipește textul aici...&#10;&#10;Poți adăuga mai multe linii deodată.&#10;După salvare, vei putea adăuga acorduri în visual editor."
            rows={15}
          />
          <div className={styles.hint}>
            <strong>Sfat:</strong> Scrie sau lipește textul complet aici (mai multe linii).
            După ce dai Save, vei putea adăuga acordurile pe fiecare linie în visual editor.
          </div>
        </div>

        <div className={styles.modalFooter}>
          <button className={styles.cancelButton} onClick={onClose}>
            Anulează
          </button>
          <button
            className={styles.saveButton}
            onClick={handleSave}
            disabled={!text.trim()}
          >
            Save (Ctrl+Enter)
          </button>
        </div>
      </div>
    </div>
  );
}
