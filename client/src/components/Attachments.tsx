import { useRef, useState } from 'react';
import { FileText, Image, Trash2, Upload, Eye } from 'lucide-react';
import { api, openProtected } from '../lib/api';
import { Attachment } from '../lib/types';
import { ATTACHMENT_CATEGORIES } from '../lib/constants';
import { fdate, fsize } from '../lib/format';
import { useToast } from '../lib/toast';

interface Props {
  type: 'memos' | 'bcs' | 'dps';
  docId: number;
  items: Attachment[];
  canEdit: boolean;
  categories?: string[];
  defaultCategory?: string;
  onChange: () => void;
  compact?: boolean;
}

export const ACCEPT = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png';

export default function Attachments({ type, docId, items, canEdit, categories = Object.keys(ATTACHMENT_CATEGORIES), defaultCategory, onChange, compact }: Props) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [category, setCategory] = useState(defaultCategory ?? categories[0]);
  const [busy, setBusy] = useState(false);

  const send = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      for (const f of Array.from(files)) {
        if (!/\.(pdf|jpe?g|png)$/i.test(f.name)) throw new Error(`${f.name} : seuls les fichiers PDF, JPG, JPEG et PNG sont autorisés.`);
        const fd = new FormData();
        fd.append('category', category);
        fd.append('file', f);
        await api.upload(`/attachments/${type}/${docId}`, fd);
      }
      toast.success('Fichier(s) ajouté(s).');
      onChange();
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };
  const remove = async (a: Attachment) => {
    if (!window.confirm(`Supprimer « ${a.original_name} » ?`)) return;
    try {
      await api.del(`/attachments/file/${a.id}`);
      onChange();
    } catch (e) { toast.error(e); }
  };

  return (
    <div className="attachments">
      {canEdit && (
        <div className="upload-row">
          {categories.length > 1 && (
            <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Catégorie">
              {categories.map((c) => <option key={c} value={c}>{ATTACHMENT_CATEGORIES[c] ?? c}</option>)}
            </select>
          )}
          <button type="button" className="btn btn-outline" disabled={busy} onClick={() => input.current?.click()}>
            <Upload size={16} /> {busy ? 'Envoi…' : 'Joindre un fichier'}
          </button>
          <span className="muted small">PDF, JPG, JPEG, PNG</span>
          <input ref={input} type="file" accept={ACCEPT} multiple hidden onChange={(e) => send(e.target.files)} />
        </div>
      )}
      {items.length === 0 ? (
        <p className="muted small">Aucune pièce jointe.</p>
      ) : (
        <ul className={`att-list ${compact ? 'compact' : ''}`}>
          {items.map((a) => (
            <li key={a.id}>
              {a.mime_type === 'application/pdf' ? <FileText size={18} /> : <Image size={18} />}
              <div className="att-info">
                <button type="button" className="link-btn" onClick={() => openProtected(`/attachments/file/${a.id}`).catch(toast.error)}>{a.original_name}</button>
                <span className="muted small">{ATTACHMENT_CATEGORIES[a.category] ?? a.category} · {fsize(a.size_bytes)} · {fdate(a.created_at)}</span>
              </div>
              <button type="button" className="icon-btn" title="Consulter" onClick={() => openProtected(`/attachments/file/${a.id}`).catch(toast.error)}><Eye size={16} /></button>
              {canEdit && <button type="button" className="icon-btn danger" title="Supprimer" onClick={() => remove(a)}><Trash2 size={16} /></button>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
