"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { LockKeyhole, X } from "lucide-react";
import { Spinner } from "./ui";

export function AdminCodeModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  if (!open) return null;

  function handleClose() {
    setCode("");
    setError("");
    onClose();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim() }),
      });
      const data = await response.json();
      if (!response.ok || !data.unlocked) {
        setError("Accès impossible");
        setCode("");
        return;
      }
      setCode("");
      setError("");
      onClose();
      router.push("/admin");
    } catch {
      setError("Accès impossible");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && handleClose()}
    >
      <section
        className="admin-secret-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Accès administrateur"
      >
        <button className="icon-button modal-close" onClick={handleClose} aria-label="Fermer">
          <X size={20} />
        </button>

        <div className="auth-symbol">
          <LockKeyhole size={22} />
        </div>

        <h2>Accès administrateur</h2>
        <p>Entrez le code administrateur pour ouvrir l&apos;espace d&apos;administration.</p>

        <form onSubmit={submit}>
          <label className="field-label" htmlFor="admin-code-input">
            Code administrateur
          </label>
          <input
            id="admin-code-input"
            className="input"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              if (error) setError("");
            }}
            placeholder="••••••"
            required
            autoFocus
          />

          {error && (
            <p className="admin-secret-error" role="alert">
              {error}
            </p>
          )}

          <div className="modal-actions">
            <button type="button" className="button button-outline" onClick={handleClose}>
              Annuler
            </button>
            <button type="submit" className="button button-primary" disabled={loading || !code.trim()}>
              {loading ? <Spinner size={16} /> : "Valider"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
